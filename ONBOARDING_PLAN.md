# Mandatory encryption onboarding — feature plan

Status: **draft, not yet implemented.** This is a planning document only; no
code changes ship with it. It covers task tracked informally as "mandatory
encryption by default + forced onboarding" (see `NEXT.md` section 3.1, item 1,
and `BUSINESS_RULES.md` section 12).

Not a target for this plan: the Autofill personal-details `DataStore`
(separate, still-unencrypted store) is a different, already-tracked item
(`NEXT.md`, I-14). It has never shipped to production users, so there is no
real unencrypted user data riding on it yet and no migration concern there —
it'll get its own small PR independently of this plan.

## 1. Goal

Today, field-level encryption (`username`/`password`/`notes`) is **off by
default** and opt-in, from Settings → Encryption. This plan makes it
mandatory: every user — brand new install or existing install updating to
this version — sets a master password once, as part of onboarding, before
they can use the rest of the app. After that one-time step, encryption is
simply always on; there is no more "turn it off" setting.

The three steps you described, restated precisely:

1. **New install:** first launch shows an onboarding screen. The user sets a
   master password; encryption is turned on using it. They're now onboarded.
2. **Existing install, after updating to this version:** first launch after
   the update shows the same onboarding screen (not a different one). The
   user sets a master password the same way. Any passwords they already
   have, saved unencrypted, get migrated (re-encrypted) as part of this —
   reusing `PasswordRepository.reencryptAll`, which already exists and is
   already exercised by today's opt-in Settings flow.
3. **Once onboarding is completed, it is never shown again** on that
   install (barring the restore edge cases in section 4).

## 2. Design decision: detect state, don't just trust a flag

The naive version of this is a single boolean, `onboarding_completed`,
checked at startup. **That's not quite enough on its own**, for a concrete
reason: Android can restore an install's data (MMKV settings, the SQLite
database) from backup before the user ever interacts with the fresh install —
either a same-device reinstall with "keep my data"-style restore, or a
move to a new phone (see section 4, edge cases 1–2). In both cases the
restored data may already show encryption fully configured (a descriptor and
checksum already persisted, from the old install) while a naive
`onboarding_completed` flag could be stale, missing, or — worse — present but
no longer true for *this* process (e.g. interrupted exactly between
migrating data and recording completion; see section 6).

So the actual rule for "do we need to show the onboarding encryption step"
is a **check of real state**, not a trust of one flag:

```
needsEncryptionOnboarding =
     NOT isEncryptionConfigured()        // feat_enc_descriptor + feat_enc_checksum already present?
  && NOT onboarding.isStepCompleted("encryption-setup")
```

And, symmetrically, if `isEncryptionConfigured()` is ever found `true` while
`onboarding.isStepCompleted("encryption-setup")` is `false` (the self-healing
case — restored data, or a process-death race, see section 6), the step is
marked completed automatically, with no re-prompt and no new password asked.
Encryption being configured *is* the step's success condition; the flag is
just a cache of that so we don't have to re-derive it from scratch forever
once there's more than one onboarding step.

This also means "new install" vs. "existing install updating" **do not need
different code paths.** Both land on the same screen. The only difference is
how much work `reencryptAll` has to do underneath it — zero rows for a new
install, N rows for an existing one — and that's already handled generically
by the existing migration code.

## 3. A step registry, not a single-purpose flag

You flagged that onboarding will likely grow beyond just encryption (e.g.
"what's new" panels after a future feature ships) and that it should be
possible to show only the *new* step to a user who already completed
onboarding previously, not the whole flow again. Design for that now, even
though only one step exists today:

- A small, ordered list of onboarding **steps**, each with: a stable string
  `id` (e.g. `"encryption-setup"`), whether it's `mandatory` (blocks the rest
  of the app, like encryption setup) or `skippable` (a dismissible "what's
  new" card, for later), and a `isSatisfied()` check (the state-detection
  rule from section 2 — not every step needs one; steps with no natural
  "already true" state just rely on the completed-flag).
- Persisted state: a single string setting in the same settings-store MMKV
  instance already used for encryption settings (`feat_onboarding_completed_steps`,
  JSON array of completed step ids) — not a single boolean. Reuses the exact
  same `createStringSetting` primitive `features/settings-store` already has.
- On launch: walk the registry in order, find the first step that is neither
  completed nor self-satisfied; if it's mandatory, render it full-screen
  instead of the app (same gating pattern `VaultUnlockScreen`/`LockScreen`
  already use in `src/app/_layout.tsx`); if none are pending, render the app
  normally. This check sits **above** the existing `locked`/`needsUnlock`
  checks in `AppContent` — decided in edge case 8 below: onboarding takes
  priority over everything, including the older, unrelated app-lock screen.
- Completing a step appends its id to the persisted list (and, for
  `encryption-setup` specifically, that's a side effect of the master
  password having been set — see section 2).

This is a small amount of extra structure today for one step, but it directly
answers "how do we add a second onboarding screen later without re-showing
the first one" without having to revisit the gating mechanism at that point.

## 4. Edge cases you raised

**Edge case 1 — reinstall / "keep my data".** Covered by the
state-detection design in section 2: if the restored MMKV settings already
show encryption configured, onboarding auto-completes with no new prompt,
and the existing `VaultUnlockScreen` (unchanged, already built) takes over
for unlocking with the password the data was already encrypted under. One
thing this depends on that doesn't exist yet: **Android backup needs to
actually include the settings-store MMKV file and the password database**,
which is still blocked on `NEXT.md`/I-14 (`allowBackup` is forced off today —
see `app.config.ts`, `// TODO: we make it to allow backup when we have
encryption`). This plan doesn't re-litigate that decision, just flags that
edge cases 1 and 2 **only work once that ships**, and that whoever writes
the Android backup rules (`data_extraction_rules.xml`/`full_backup_content.xml`)
needs to explicitly include the settings-store file and the SQLite DB, and
exclude the Autofill personal-details `DataStore` (still unencrypted) and
anything Keystore-related (see edge case 3, below — it wouldn't survive
restore anyway).

**Edge case 2 — moving to a new phone (same mechanism as edge case 1).**
Android's data restore on a fresh device uses the same backup content as a
same-device reinstall, so this is handled by the same logic, with the same
dependency on Android backup being enabled. No separate code path needed —
flagging as its own edge case was reasonable since it's a different real-world
scenario, but the implementation is identical.

**Edge case 3 (new, found while reading the code) — the Keystore-wrapped
key and biometric opt-in do not survive either of the above.** Android
Keystore keys are tied to a specific device and typically don't survive an
uninstall even on the *same* device, and never survive a device-to-device
move. So after a restore, "Unlock with biometrics" will show as still
"on" (it's a regular setting, and it will have been backed up/restored
like any other setting) but the actual wrapped key will be gone. This is
already handled gracefully by existing code — `VaultKeyManager.isStored()`
will correctly report `false`, `needsUnlockToDecrypt`/the main app's own
biometric attempt will just fail over to asking for the master password —
but it's worth the user understanding, during restore, that biometric
unlock needs to be turned back on (one tap) after a device move. Possibly
worth a one-time "biometric unlock needs to be re-enabled after moving
devices" notice, but that's a nice-to-have, not a blocker.

**Edge case 4 (new) — a user who already opted in to encryption before
this ships.** Some number of people may have already turned encryption on
voluntarily from the current Settings screen before mandatory onboarding
exists. Covered by the same state-detection rule in section 2 — on their
next launch, `isEncryptionConfigured()` is already true, so onboarding
silently marks itself complete and they see nothing new at all. Worth
confirming deliberately in testing, since it's the one group who will
*not* see the new screen even though the feature just shipped — correct
behavior, but a good specific case to check by hand.

**Edge case 5 (new) — interrupted migration.** What happens if the app is
killed mid-way through the user completing the onboarding step on an
existing install with real passwords to migrate? See section 6 — this is
the single highest-risk case in the whole plan and gets its own section
rather than being buried here.

**Edge case 6 (new) — platform.** The native crypto module (and this whole
feature) is Android-only; the app doesn't ship on iOS yet per `AGENT.md`.
The onboarding step's `isSatisfied()`/availability check needs to also be
`false` (meaning "nothing to do here, skip entirely") on any platform where
`PasscodesNativeCryptoModule.isAvailable()` is false, so an iOS build (if one
is ever run, e.g. in a simulator) doesn't get stuck on a mandatory step it
can never satisfy.

**Edge case 7 (new) — backgrounding/force-quit mid-onboarding, before
completion.** The master password the user is actively typing must never be
written to disk in a partially-entered state (matches `AGENT.md`'s existing
rule against persisting secrets). If the app is killed before the user
finishes the step, the next launch just shows onboarding again from a blank
slate — no attempt to resume or remember a draft.

**Edge case 8 (new) — the old app-lock feature (`useAppLock`/`LockScreen`,
unrelated to the vault, biometric app-lock that already exists today)
interacting with the new onboarding gate.** `src/app/_layout.tsx` today
checks `locked` (old app-lock) before `needsUnlock` (vault). **Decided:**
onboarding goes above everything, including the old app-lock screen — so
the chain becomes `needsOnboarding` → `locked` → `needsUnlock` → app, in
that order. A user with the old app-lock already on sees onboarding first,
then (if still applicable) the app-lock prompt, then the app.

**Edge case 9 (new) — Android system back button/gesture during the
mandatory step.** Since this step is mandatory (no skip), the back gesture
must not be able to dismiss it back to a half-rendered app shell. This is
already solved structurally by the existing gating pattern (the gated
screen *is* what's rendered in place of `<Slot />`, there's no screen
"behind" it to navigate back to within this gate), consistent with how
`VaultUnlockScreen`/`LockScreen` already behave — just confirming the new
step reuses that same approach rather than, say, a modal that could be
swiped away.

## 5. What the screen actually does

Reuses the existing vault logic (`features/vault`, specifically whatever
`encryption-settings.tsx` already calls to turn encryption on — the
"apply settings" path that calls `PasswordRepository.reencryptAll` then
only flips the persisted encryption flag after that transaction succeeds).
No new crypto, no new migration logic — this is a new *entry point and UI*
around code that already exists and is already device-tested from the
opt-in feature.

New, specific to onboarding:

- **No opt-out.** Unlike the current Settings screen, there's no toggle —
  this screen only ever asks for a password and confirmation, then
  continues.
- **An explicit, required checkbox: "I understand this can't be
  recovered."** Decided — not just body text. It needs to read as a real
  statement of trust/dependency the user is placing in the app, not a
  routine "got it" dismissal, and should be styled with real visual
  weight (a strong warning color, not a muted caption) rather than
  blending into the rest of the form. "Continue" stays disabled until it's
  checked.
- **A progress/busy state while `reencryptAll` runs**, reusing whatever
  loading affordance `encryption-settings.tsx`'s "Apply settings" button
  already has — for an install with many saved passwords this isn't
  instant, and the screen must not look frozen.
- **Biometric unlock is explicitly NOT part of this flow.** Decided — it
  stays exactly where it is today (Settings, after onboarding), and isn't
  touched by the PRs below at all. This isn't just a scope cut: wiring
  biometrics into the new onboarding step is being left for the maintainer
  to build personally, as a deliberate way to get hands-on with both the
  new onboarding framework and the existing encryption/biometric code
  rather than taking it fully pre-built. The framework (section 3) should
  stay straightforward enough that adding a second, optional step to it
  later is an easy, well-exposed extension point — not a design that only
  one mandatory step was ever meant to fit into.

## 6. Interrupted migration — the one real risk in this plan

`PasswordRepository.reencryptAll` already wraps the actual row rewrite in
one SQLite transaction, so a crash *during* that transaction is already
safe (it rolls back; nothing partial persists). The remaining risk is the
**gap between that transaction committing and the settings-store flags
being written** (`feat_enc_isEncryptionEnabled`/`descriptor`/`checksum` —
MMKV writes, not part of the same SQLite transaction). If the process dies
in that exact gap: the database is already fully ciphertext, but the
settings say encryption is still off.

This is not a new risk this plan introduces — it already exists in today's
opt-in flow — but mandatory onboarding makes it something *every* user's
data flows through at least once, rather than only the subset who opted in
today, so it's worth explicitly re-verifying before this ships (not
re-designing — the existing commit order, DB-transaction-first then
settings-second, is the right order; it's the read-side safety net that
needs confirming):

- Does `PasswordRepository`'s normal read path (not just Autofill's
  `AutofillVaultCrypto.looksLikeCiphertext`) have an equivalent
  "this looks like ciphertext even though the flag says we're not
  encrypting" check? If yes, this is just a note that it already covers
  onboarding's new entry point for free. If no, that's a small,
  worth-doing hardening item — likely its own tiny PR — before mandatory
  onboarding ships, since the blast radius goes from "opt-in power users"
  to "everyone."
- If the settings-store write fails/never happens at all after a
  successful DB migration, onboarding's own self-healing detection
  (section 2 — "is the DB actually encrypted" rather than just "does the
  flag say so") needs to be based on the same signal the read path uses,
  so the two can't disagree.

## 7. Scope this plan deliberately leaves out

- **Retiring the Settings → Encryption on/off toggle.** Already tracked as
  its own follow-up in `BUSINESS_RULES.md`/`NEXT.md` ("retiring the old
  opt-in framing... once encryption is mandatory"). Natural to do as a
  separate, later PR once onboarding has shipped and proven itself, not
  bundled into the same change.
- **Encrypting the Autofill personal-details DataStore.** Separate,
  already-tracked item (I-14) — not production data yet, no migration
  concern, independent of this plan.
- **Native Argon2id.** Explicitly parked already (see conversation/task
  history) — unrelated to onboarding.
- **A staged/percentage rollout.** Decided against — see section 8. Shipping
  straight to everyone.
- **Periodic re-entry of the master password while the app is already
  unlocked** (a Telegram-style "re-confirm your passcode every so often,
  even mid-session" feature). Raised as a future idea, explicitly out of
  scope for this plan and not part of onboarding at all — noted here only
  so it isn't lost, to revisit later as its own, separate task.

## 8. Decisions

Settled while writing this plan, so the breakdown in section 9 already
reflects them:

1. **The "can't be recovered" acknowledgment is a required checkbox**, not
   just body text, styled with real warning weight (section 5).
2. **Biometric unlock stays out of onboarding entirely** and is left for the
   maintainer to add personally later, as a hands-on extension of the
   framework rather than something pre-built (section 5).
3. **Onboarding renders above everything**, including the older, separate
   app-lock screen (edge case 8, section 4).
4. **No staged rollout** — ships straight to all users. With a small,
   directly-reachable user base, the effectively-one-way migration (section
   6) is an acceptable risk; a problem can be handled by hand rather than
   needing a percentage-based rollback path.

## 9. Suggested small-PR breakdown

Given the "smaller PRs" direction going forward, I'd split this into:

1. **Onboarding framework (plumbing only, no behavior change).** The step
   registry, the persisted completed-steps setting, and the new gate wired
   into `src/app/_layout.tsx` **above** `locked`/`needsUnlock` (edge case 8)
   — with zero steps actually registered yet, so this PR is low-risk and
   easy to review on its own, with nothing user-visible changing.
2. **The encryption-setup step itself** — the screen, the required
   acknowledgment checkbox, wiring to the existing
   `reencryptAll`/enable-encryption path, the state-detection self-healing
   logic from section 2, and the platform gate from edge case 6. Does
   **not** touch biometrics at all. This is the PR that actually changes
   user-facing behavior and should get the most device testing, shipped
   straight to all users per the rollout decision (section 8).
3. **(Separate, later, maintainer-led) Biometric unlock as a second,
   optional onboarding step**, built on top of the framework from PR 1 —
   intentionally not something I'd pre-build (section 5).
4. **(Separate, later) Retire the opt-in Settings toggle**, once 1–2 have
   shipped and proven out, per section 7.

Ready to start on PR 1 whenever you want me to — it's pure plumbing with no
behavior change, so there's nothing left to decide before writing it.
