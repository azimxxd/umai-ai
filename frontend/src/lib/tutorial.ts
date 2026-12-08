/** First-run story tutorial: seen-flag + open trigger.
 *
 * Mirrors the SSR-safe localStorage pattern of A11yOnboarding.tsx (its own
 * "umai.a11yOnboarded" key) — a separate, uncoupled flag for the tutorial.
 * startTutorial() dispatches a custom event the same way i18n.ts's setLang()
 * notifies same-tab listeners via "umai:lang-changed".
 *
 * TutorialOverlay is only mounted on the Home screens, but the "Как играть?"
 * replay button lives on Profile/DesktopShell (other pages). A same-tab
 * event has no listener there, so startTutorial() also drops a one-shot
 * FORCE_KEY flag; Home's TutorialOverlay consumes it on mount. Replay
 * buttons pair startTutorial() with a navigation to "/" so the overlay is
 * actually there to pick it up.
 */

const SEEN_KEY = "umai.tutorialSeen";
const FORCE_KEY = "umai.tutorialForceOpen";
const OPEN_EVENT = "umai:tutorial-open";
export const TUTORIAL_SEEN_EVENT = "umai:tutorial-seen";

export function hasSeenTutorial(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markTutorialSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // storage full/blocked — tutorial just reappears next visit, harmless
  }
  window.dispatchEvent(new Event(TUTORIAL_SEEN_EVENT));
}

/** Requests the tutorial to (re)open regardless of the seen-flag — used by
 * the "Как играть?" replay buttons in profile/sidebar. Notifies any
 * currently-mounted TutorialOverlay directly, and leaves a one-shot flag
 * for a Home screen that mounts one moments later (after navigation). */
export function startTutorial(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FORCE_KEY, "1");
  } catch {
    // storage full/blocked — falls back to same-page event only
  }
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Reads and clears the one-shot force-open flag. Called once by
 * TutorialOverlay on mount so a stale flag never re-triggers later. */
export function consumeForceOpen(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const forced = window.localStorage.getItem(FORCE_KEY) === "1";
    if (forced) window.localStorage.removeItem(FORCE_KEY);
    return forced;
  } catch {
    return false;
  }
}

export const TUTORIAL_OPEN_EVENT = OPEN_EVENT;
