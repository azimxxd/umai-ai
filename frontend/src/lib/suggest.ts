/** Picks ONE "what's next" suggestion for the home screen from data that
 * already exists locally (activity.ts + profile.ts history) — no new
 * backend, no per-kind history beyond activity.ts's lastKindDay. A child
 * should see a single clear next step, not a dashboard of options. */
import { localDay, type ActivityData } from "./activity";
import type { HistoryEntry } from "./profile";

export type SuggestionKind = "start" | "read" | "practice" | "quiz" | "done";

/** Order mirrors the natural learning loop: read a page, then practice the
 * cards from it, then quiz yourself. "adapt" (scanning+simplifying a page)
 * counts as today's reading — it's the same trip through the text. */
export function getNextActivitySuggestion(
  history: HistoryEntry[],
  activity: ActivityData,
): SuggestionKind {
  if (history.length === 0) return "start";

  const today = localDay();
  const didToday = (k: "adapt" | "reading" | "practice" | "quiz") =>
    activity.lastKindDay?.[k] === today;

  if (!didToday("adapt") && !didToday("reading")) return "read";
  if (!didToday("practice")) return "practice";
  if (!didToday("quiz")) return "quiz";
  return "done";
}
