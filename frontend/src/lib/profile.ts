/** Client-side profile, stats and adaptation history stored in localStorage. */
import type { AdaptationResponse } from "./api";
import { syncPushHistory, syncPushProfile, syncPushStats } from "./sync";
import { getStreak, recordActivity, type ActivityData } from "./activity";

export interface UserProfile {
  name: string;
  avatar: string;
}

export interface Stats {
  adapted: number;
  flipped: number;
  listened: number;
}

export interface HistoryEntry {
  id: string;
  date: string; // ISO
  language: string;
  preview: string;
  result: AdaptationResponse;
}

export const AVATARS = ["🦊", "🐻", "🐰", "🦁", "🐼", "🦄"];

const KEYS = {
  profile: "umai.profile",
  stats: "umai.stats",
  history: "umai.history",
} as const;

const HISTORY_LIMIT = 20;

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

function readArray<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as T[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full/blocked — stats are best-effort, never break the app
  }
}

// ---------- profile ----------

export function getProfile(): UserProfile {
  return read<UserProfile>(KEYS.profile, { name: "Ученик", avatar: AVATARS[0] });
}

export function saveProfile(profile: UserProfile): void {
  write(KEYS.profile, profile);
  syncPushProfile(profile);
}

// ---------- stats / level / badges ----------

export function getStats(): Stats {
  return read<Stats>(KEYS.stats, { adapted: 0, flipped: 0, listened: 0 });
}

function bumpStat(field: keyof Stats, by = 1): Stats {
  const stats = getStats();
  stats[field] += by;
  write(KEYS.stats, stats);
  return stats;
}

export const PAGES_PER_LEVEL = 3;

export function getLevel(stats: Stats): { level: number; progressPct: number } {
  const level = Math.floor(stats.adapted / PAGES_PER_LEVEL) + 1;
  const progressPct = Math.round(
    ((stats.adapted % PAGES_PER_LEVEL) / PAGES_PER_LEVEL) * 100,
  );
  return { level, progressPct };
}

export interface Badge {
  id: string;
  label: string;
  earned: (s: Stats, a: ActivityData) => boolean;
}

export const BADGES: Badge[] = [
  { id: "first-page", label: "Первый шаг", earned: (s) => s.adapted >= 1 },
  { id: "five-pages", label: "5 страниц", earned: (s) => s.adapted >= 5 },
  { id: "ten-flips", label: "10 карточек", earned: (s) => s.flipped >= 10 },
  { id: "listener", label: "Слушатель", earned: (s) => s.listened >= 3 },
  {
    id: "streak-3",
    label: "Стрик 3 дня",
    earned: (_s, a) => getStreak(a.dates) >= 3,
  },
  {
    id: "streak-7",
    label: "Стрик недели",
    earned: (_s, a) => getStreak(a.dates) >= 7,
  },
  {
    id: "quiz-master",
    label: "Знаток",
    earned: (_s, a) => a.quizBestStars === 3,
  },
  {
    id: "reader",
    label: "Читатель",
    earned: (_s, a) => a.readingSessions >= 5,
  },
  {
    id: "speech-5",
    label: "Звонкий голос",
    earned: (_s, a) => a.speechSessions >= 5,
  },
  {
    id: "speech-master",
    label: "Скороговорщик",
    earned: (_s, a) => a.speechBestStars === 3,
  },
];

// ---------- history ----------

export function getHistory(): HistoryEntry[] {
  return readArray<HistoryEntry>(KEYS.history);
}

export function recordAdaptation(result: AdaptationResponse): void {
  bumpStat("adapted");
  const entry: HistoryEntry = {
    id: result.id,
    date: new Date().toISOString(),
    language: result.language,
    preview: result.simplified_text.slice(0, 80),
    result,
  };
  const history = [entry, ...getHistory().filter((h) => h.id !== entry.id)];
  write(KEYS.history, history.slice(0, HISTORY_LIMIT));
  syncPushHistory(entry);
  syncPushStats(getStats());
  recordActivity("adapt");
}

export function recordFlip(): void {
  bumpStat("flipped");
  syncPushStats(getStats());
}

export function recordListen(): void {
  bumpStat("listened");
  syncPushStats(getStats());
}
