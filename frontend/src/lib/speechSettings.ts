/** Speech-hub onboarding settings ("which sounds are we training") +
 * cache for server-generated bonus twisters.
 *
 * Sync-safe pattern mirrors lib/reading.ts (own localStorage key, SSR-safe
 * read/write, best-effort try/catch). Deliberately independent of
 * profile.ts/settings.ts.
 */

export interface SpeechSettings {
  sounds: string[];
}

export interface ExtraTwister {
  text: string;
  sound: string;
}

const KEY = "umai.speech";
const EXTRA_KEY = "umai.speech.extra";
const MAX_EXTRA = 60;

const DEFAULT_SETTINGS: SpeechSettings = { sounds: [] };

export function getSpeechSettings(): SpeechSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SpeechSettings>;
    return {
      sounds: Array.isArray(parsed.sounds) ? parsed.sounds : [],
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSpeechSettings(settings: SpeechSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — best-effort, never break the app
  }
}

/** True the first time a child opens the speech section (no onboarding answer yet). */
export function hasCompletedSpeechOnboarding(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

export function getExtraTwisters(): ExtraTwister[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(EXTRA_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ExtraTwister[]) : [];
  } catch {
    return [];
  }
}

export function appendExtraTwisters(items: ExtraTwister[]): void {
  if (typeof window === "undefined" || items.length === 0) return;
  try {
    const merged = [...getExtraTwisters(), ...items].slice(-MAX_EXTRA);
    window.localStorage.setItem(EXTRA_KEY, JSON.stringify(merged));
  } catch {
    // best-effort
  }
}
