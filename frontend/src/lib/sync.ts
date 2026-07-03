/**
 * Sync layer between localStorage (offline cache) and the backend API.
 * Never awaited by profile.ts callers — pushes are fire-and-forget.
 *
 * NOTE: imports nothing at runtime from ./profile (only `import type`) to
 * avoid a circular import, since profile.ts imports this module to push
 * writes to the server. mergeOnFirstLogin reads localStorage directly with
 * its own tiny readers instead of calling profile.ts's getters.
 */
import { ApiError } from "./api";
import { clearToken, getToken } from "./auth";
import {
  getHistoryRemote,
  getMe,
  getStats as getStatsRemote,
  postHistory,
  putMe,
  putStats,
} from "./authApi";
import type { HistoryEntry, Stats, UserProfile } from "./profile";

const KEYS = {
  profile: "umai.profile",
  stats: "umai.stats",
  history: "umai.history",
  dirty: "umai.dirty",
  synced: "umai.synced",
} as const;

const EVENT_NAME = "umai:profile-updated";

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

function readLocalArray<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as T[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full/blocked — best-effort
  }
}

function markDirty(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEYS.dirty, "1");
  } catch {
    // storage full/blocked — best-effort
  }
}

function isDirty(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEYS.dirty) === "1";
  } catch {
    return false;
  }
}

function handleAuthError(err: unknown): void {
  if (err instanceof ApiError && err.status === 401) {
    clearToken();
  }
}

// ---------- push (fire-and-forget) ----------

export function syncPushProfile(p: UserProfile): void {
  if (!getToken()) {
    markDirty();
    return;
  }
  void putMe(p).catch(handleAuthError);
}

export function syncPushStats(s: Stats): void {
  if (!getToken()) {
    markDirty();
    return;
  }
  void putStats(s).catch(handleAuthError);
}

export function syncPushHistory(entry: HistoryEntry): void {
  if (!getToken()) {
    markDirty();
    return;
  }
  void postHistory(entry).catch(handleAuthError);
}

// ---------- pull ----------

export async function syncFromServer(): Promise<void> {
  const token = getToken();
  if (!token) return;

  let results: [UserProfile, Stats, HistoryEntry[]];
  try {
    results = await Promise.all([getMe(), getStatsRemote(), getHistoryRemote()]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clearToken();
    }
    // network error — keep local cache, fail silently
    return;
  }

  const [profile, stats, history] = results;
  writeLocal(KEYS.profile, profile);
  writeLocal(KEYS.stats, stats);
  writeLocal(KEYS.history, history);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KEYS.synced, new Date().toISOString());
    } catch {
      // storage full/blocked — best-effort
    }
    window.dispatchEvent(new Event(EVENT_NAME));
  }
}

// ---------- first-login merge ----------

export async function mergeOnFirstLogin(): Promise<void> {
  if (isDirty()) {
    try {
      const localProfile = readLocal<UserProfile>(KEYS.profile, {
        name: "Ученик",
        avatar: "🦊",
      });
      const localStats = readLocal<Stats>(KEYS.stats, {
        adapted: 0,
        flipped: 0,
        listened: 0,
      });
      const localHistory = readLocalArray<HistoryEntry>(KEYS.history);

      await putMe(localProfile);
      await putStats(localStats);
      // oldest -> newest so the server trim keeps the same most-recent 20
      const oldestFirst = [...localHistory].reverse();
      for (const entry of oldestFirst) {
        await postHistory(entry);
      }

      if (typeof window !== "undefined") {
        window.localStorage.removeItem(KEYS.dirty);
      }
    } catch {
      // best-effort merge — if it fails, local data stays cached and
      // syncFromServer below will still pull whatever the server has
    }
  }

  await syncFromServer();
}
