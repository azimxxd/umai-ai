/** Local activity log: day streaks and game results, stored in localStorage.
 *
 * The server stats schema stays untouched (plan §D) — on a new device the
 * streak base comes from history dates after syncFromServer; pass those into
 * getStreak(extraDates). Documented compromise.
 */

export type ActivityKind = "adapt" | "practice" | "quiz" | "reading" | "speech";

export interface ActivityData {
  /** Local calendar days ("YYYY-MM-DD") that had any learning activity. */
  dates: string[];
  practiceSessions: number;
  quizBestStars: number;
  readingSessions: number;
  speechSessions: number;
  speechBestStars: number;
  /** Last local day ("YYYY-MM-DD") each activity kind was done — lets the
   * home screen suggest "what's next" without any new backend tracking. */
  lastKindDay: Partial<Record<ActivityKind, string>>;
}

const KEY = "umai.activity";
const MAX_DAYS = 60;

const DEFAULT: ActivityData = {
  dates: [],
  practiceSessions: 0,
  quizBestStars: 0,
  readingSessions: 0,
  speechSessions: 0,
  speechBestStars: 0,
  lastKindDay: {},
};

/** Local-timezone calendar day, "YYYY-MM-DD". Accepts Date or ISO string. */
export function localDay(input: Date | string = new Date()): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getActivity(): ActivityData {
  if (typeof window === "undefined") return { ...DEFAULT, dates: [] };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT, dates: [] };
    const parsed = JSON.parse(raw) as Partial<ActivityData>;
    return {
      dates: Array.isArray(parsed.dates) ? parsed.dates : [],
      practiceSessions: parsed.practiceSessions ?? 0,
      quizBestStars: parsed.quizBestStars ?? 0,
      readingSessions: parsed.readingSessions ?? 0,
      speechSessions: parsed.speechSessions ?? 0,
      speechBestStars: parsed.speechBestStars ?? 0,
      lastKindDay:
        parsed.lastKindDay && typeof parsed.lastKindDay === "object"
          ? parsed.lastKindDay
          : {},
    };
  } catch {
    return { ...DEFAULT, dates: [] };
  }
}

function save(data: ActivityData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
    window.dispatchEvent(new Event("umai:profile-updated"));
  } catch {
    // storage full/blocked — activity is best-effort, never break the app
  }
}

/** Note today's activity of the given kind. For quizzes pass {stars} (best kept). */
export function recordActivity(
  kind: ActivityKind,
  opts: { stars?: number } = {},
): ActivityData {
  const data = getActivity();
  const today = localDay();
  if (!data.dates.includes(today)) {
    data.dates = [...data.dates, today].slice(-MAX_DAYS);
  }
  data.lastKindDay = { ...data.lastKindDay, [kind]: today };
  if (kind === "practice") data.practiceSessions += 1;
  if (kind === "reading") data.readingSessions += 1;
  if (kind === "speech") {
    data.speechSessions += 1;
    if (typeof opts.stars === "number") {
      data.speechBestStars = Math.max(data.speechBestStars, Math.min(3, Math.max(0, opts.stars)));
    }
  }
  if (kind === "quiz" && typeof opts.stars === "number") {
    data.quizBestStars = Math.max(data.quizBestStars, Math.min(3, Math.max(0, opts.stars)));
  }
  save(data);
  return data;
}

/** Consecutive-day streak ending today or yesterday.
 *
 * extraDates: ISO strings (e.g. history entry dates) merged in so a fresh
 * device shows a sensible streak right after server sync.
 */
export function getStreak(extraDates: string[] = []): number {
  const days = new Set(getActivity().dates);
  for (const iso of extraDates) {
    const day = localDay(iso);
    if (day) days.add(day);
  }
  if (days.size === 0) return 0;

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const startOfDay = (day: string) => new Date(`${day}T00:00:00`);

  // Streak may end today (active) or yesterday (not yet active today).
  let cursor = startOfDay(localDay());
  if (!days.has(localDay(cursor))) cursor = new Date(cursor.getTime() - MS_PER_DAY);
  if (!days.has(localDay(cursor))) return 0;

  let streak = 0;
  while (days.has(localDay(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - MS_PER_DAY);
  }
  return streak;
}
