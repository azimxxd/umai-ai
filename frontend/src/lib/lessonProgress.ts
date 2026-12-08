/** Local per-lesson progress (reading, word drill, quiz answers, completion).
 *
 * Scoped per child account (`getAccountId() ?? "guest"`) under
 * `umai.lessonProgress:<owner>` and capped to 50 recent lessons.
 * Storage failures are swallowed so offline/incognito never breaks.
 */
import { getAccountId } from "./auth";

export interface LessonProgress {
  completedAt?: string;
  readDone?: boolean;
  drillDone?: boolean;
  answers?: Record<number, string>;
  trueFalseAnswers?: Record<number, boolean>;
  retellChecked?: number[];
  correctCount?: number;
  totalCount?: number;
}

const KEY_PREFIX = "umai.lessonProgress";
const MAX_LESSONS = 50;

function storageKey(): string {
  return `${KEY_PREFIX}:${getAccountId() ?? "guest"}`;
}

function readAll(): Record<string, LessonProgress> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, LessonProgress>)
      : {};
  } catch {
    return {};
  }
}

export function getLessonProgress(adaptationId: string): LessonProgress | null {
  if (!adaptationId) return null;
  const all = readAll();
  return all[adaptationId] ?? null;
}

export function saveLessonProgress(
  adaptationId: string,
  patch: Partial<LessonProgress>,
): LessonProgress {
  if (!adaptationId) return {};
  const all = readAll();
  const prev = all[adaptationId] ?? {};
  const next: LessonProgress = {
    ...prev,
    ...patch,
    answers: patch.answers !== undefined ? patch.answers : prev.answers,
    trueFalseAnswers:
      patch.trueFalseAnswers !== undefined
        ? patch.trueFalseAnswers
        : prev.trueFalseAnswers,
    retellChecked:
      patch.retellChecked !== undefined ? patch.retellChecked : prev.retellChecked,
  };

  if (typeof window !== "undefined") {
    try {
      // Refresh key order so the 50-entry cap keeps the most recently updated lessons.
      delete all[adaptationId];
      all[adaptationId] = next;
      const keys = Object.keys(all);
      if (keys.length > MAX_LESSONS) {
        for (const stale of keys.slice(0, keys.length - MAX_LESSONS)) {
          delete all[stale];
        }
      }
      window.localStorage.setItem(storageKey(), JSON.stringify(all));
      if (patch.completedAt) {
        window.dispatchEvent(new Event("umai:profile-updated"));
      }
    } catch {
      // Storage full/blocked: best-effort, never break the lesson UI.
    }
  }

  return next;
}
