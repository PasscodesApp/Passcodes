# Privacy Policy

**Passcodes**

**Effective date:** Not yet effective. (probably, 2027-01-01)

> **DRAFT.** This privacy policy is a draft. It describes how Passcodes works
> today as best we understand it, but it has not been through a formal review and
> it is not legal advice. We plan to make it more complete and more effective in
> the near future, and making it effective as soon as possible is a priority for
> the project. If something here is unclear or looks wrong, please tell us (see
> Contact).

> **Important.** Passcodes is a beta, open-source project. Your usernames,
> passwords and notes are encrypted with a master password you choose,
> required the first time you open the app (see Security, below); site/app
> names, web addresses, application IDs and folders are never encrypted, so
> search keeps working. Android Autofill can use this encryption too, but
> only if you separately turn on its own "Unlock with biometrics" option;
> your personal Autofill details (name, address, and so on) are a separate,
> still-unencrypted store. Until encryption covers the whole app, please do
> not rely on Passcodes as the only place your important passwords are kept.

## Our approach

Passcodes is a local-first password manager. Your information is stored on your
device. We do not require an account, and we do not run a service that stores
your passwords. We do not sell your data, show ads, or use tracking or
analytics tools.

## Information Passcodes handles

Passcodes handles the information you choose to put into it, such as:

- **Saved logins**: site or app names, usernames, passwords, notes, web
  addresses and the categories you create.
- **Autofill details** (optional): personal details such as your name, email
  addresses, phone numbers, birth date and address, if you add them to use
  with Autofill.
- **App settings and preferences**, such as security options and display choices.

This information stays on your device. The developers do not receive it.

## How your information is used

Your information is used only to provide the features of the app: storing and
showing your passwords, organising them, generating new passwords, importing and
exporting your data, and filling forms and logins on your device when you use
Autofill.

## When information leaves your device

Passcodes only shares information in the following situations:

- **Website icons.** To show a site's icon, the app can request it from an
  icon service. This sends the site's **domain name** (and, as with any
  internet request, your IP address) to the service you select in Settings.
  You can turn this off. Your usernames and passwords are never sent.
- **Exports and backups.** When you export your data, a file is created where
  you choose to save it. The Google CSV and Passcodes JSON files are **not
  encrypted**; anyone who can open them can read them. The encrypted Passcodes
  backup (`.passcodes`) is locked with a password you choose. Passcodes does not
  store or recover that password: if you forget it, the file cannot be opened.
  The JSON and encrypted backups also include items in Recently deleted. You are
  responsible for keeping exported files safe.
- **Autofill.** If you enable Autofill, Passcodes provides your saved
  information to the app or website you are using, through your device's
  Autofill system.
- **Clipboard and links.** Copying a password places it on your device's
  clipboard, which other apps may be able to read. Opening a link takes you to
  another app or website with its own privacy practices.

We do not share your information with advertisers or data brokers.

## Third-party services

The optional icon services are operated by third parties (such as Google,
DuckDuckGo or Favicon.im) and are governed by their own privacy policies. The
app stores and distribution platforms you use to get Passcodes also have their
own policies.

## Security

We take reasonable steps to protect your information, including protection
against screenshots in sensitive screens, turning off device backups of the
app's data, and field-level encryption (Settings -> Encryption) of your saved
usernames, passwords and notes with a master password you choose. Site/app
names, web addresses, application IDs and folders are not encrypted, so
search keeps working. You choose this master password the first time you
open the app, before you can use it, and there is no separate app lock or
screen-lock gate on top of it. The master password is the only lock the app
has:

- The master password is not stored anywhere, and there is no way for us to
  recover it. If you forget it, the encrypted information cannot be read back
  - not by you, and not by us.
- Once set, it cannot be turned off from within the app. You can change it
  at any time (Settings -> Encryption -> Change master password), which asks
  for your current master password first.
- You will need to enter the master password again each time you restart the
  app, and again after a short period you choose (2 to 15 minutes) if the app
  sits in the background that long, unless you have turned on the biometric
  unlock described below.
- Android Autofill does not use this encryption by default. To let Autofill
  fill and save your encrypted logins outside the app, turn on "Unlock with
  biometrics" in the same Encryption settings screen, which requires your
  device's biometrics and stores a biometric-protected copy of your vault
  key. This same setting also lets the main app itself unlock with your
  biometrics instead of the master password. If you don't turn this on,
  Autofill will not offer or save logins while encryption is on, rather than
  risk showing or storing them incorrectly, and the main app will always ask
  for the master password.

No method of storage is completely secure, and this encryption does not
protect information outside the app (such as your personal Autofill details
stored today). The security of your information also depends on your device: keep a
screen lock enabled, keep your system up to date, and keep control of your
phone. If you find a security problem, please report it privately as
described in [`SECURITY.md`](./SECURITY.md).

## Data retention and deletion

Your information is kept on your device until you delete it. Deleting a
password may first move it to a "recently deleted" area, from which you can
restore it or remove it permanently. Uninstalling the app or clearing its
storage removes the data kept inside the app, but not files you exported or
copied elsewhere.

Because we do not hold a copy of your data, we cannot recover it or delete it
on your behalf.

## Your choices

You control your information in the app: you can edit or delete your data,
export it, change security and Autofill settings, turn off website icons, and
disable Autofill in your device settings.

## Children

Passcodes is not directed at children, and we do not knowingly collect personal
information from them.

## Changes to this policy

We may update this policy from time to time. Updates are published in this
repository with a new effective date, and the history of changes is visible
there. If we add features that change how information is handled, such as
accounts, syncing, analytics or encryption, we will update this policy.

## Contact

For questions about this policy, contact **jeeldobariya38@gmail.com** or open a
discussion in the project's [GitHub repository](https://github.com/PasscodesApp/Passcodes).
To report a security vulnerability, see [`SECURITY.md`](./SECURITY.md).
