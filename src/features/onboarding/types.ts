import type { ComponentType } from "react";

/**
 * One onboarding step, registered in `registry.ts`. See `ONBOARDING_PLAN.md`
 * (section 3) for the design this implements: a small ordered list of
 * steps, each independently trackable as completed, rather than one
 * "has onboarded" boolean -- so a future second step doesn't re-show a
 * first step the user already finished.
 */
export interface OnboardingStep {
  /**
   * Stable, unique identifier persisted in `feat_onboarding_completedSteps`
   * (see `features/settings-store`). Never reuse an id for a different
   * step, and never change an already-shipped step's id -- either would
   * make an already-completed step look pending again.
   */
  id: string;

  /**
   * `true` for a step that blocks the rest of the app until finished (the
   * encryption setup step is the first of these). `false` is reserved for
   * a future, dismissible kind of step (e.g. a "what's new" card) that
   * doesn't block anything -- `useOnboardingScreen` (this feature's app
   * gate) only ever full-screens a `mandatory` step; a non-mandatory
   * step's own presentation isn't designed yet, since none exist, and
   * will be decided when one is actually built.
   */
  mandatory: boolean;

  /**
   * Optional: lets a step recognize that its goal is already true for
   * reasons other than the user having gone through this exact screen on
   * this install -- e.g. encryption-setup treating "a descriptor is
   * already persisted" (restored backup, or the user opted in before this
   * step existed) as already done. Checked before showing the step;
   * `useOnboardingScreen` never renders a step whose `isSatisfied()`
   * returns `true`, and separately records it as completed so future
   * checks don't need to ask again. Omit for a step with no such
   * "already true" signal -- it's shown until its own `Screen` calls
   * `onComplete`.
   */
  isSatisfied?: () => boolean;

  /**
   * The full-screen UI shown while this step is pending. Must call
   * `onComplete()` once the step's goal has actually been achieved (e.g.
   * after encryption has actually been turned on) -- `useOnboardingScreen`
   * records completion only when this is called, never on its own.
   */
  Screen: ComponentType<{ onComplete: () => void }>;
}
