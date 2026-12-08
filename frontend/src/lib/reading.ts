/**
 * Reading-mode settings + TTS client for the karaoke ReadingMode overlay.
 *
 * Synchronous, SSR-safe, mirrors the auth.ts/profile.ts read/write pattern.
 * Deliberately independent of profile.ts (which must stay untouched/sync,
 * 9 importers) — settings live under their own localStorage key.
 */
import {
  API_URL,
  ApiError,
  type KeyTerm,
  type WordTiming,
  timingsUrlFromAudio,
} from "./api";
import { getToken } from "./auth";
import { getNetworkErrorMessage, getServerErrorMessage } from "./i18n";
import { saveReadingSession } from "./sync";

export type { WordTiming };
export { timingsUrlFromAudio };

export interface ReadingSettings {
  fontSize: 1 | 2 | 3; // 1 = large, 2 = larger, 3 = largest (all big)
  letterSpacing: number; // em
  lineHeight: number;
  rate: 0.75 | 1 | 1.25; // audio.playbackRate
  theme: "white" | "warm" | "dark";
  wordSpacing: number;
  readingWindow: boolean;
  syllables: boolean;
  level: "easy" | "very_easy";
}

const KEY = "umai.reading";

export const DEFAULT_READING: ReadingSettings = {
  fontSize: 2,
  letterSpacing: 0.03,
  lineHeight: 1.9,
  rate: 1,
  theme: "warm",
  wordSpacing: 0,
  readingWindow: false,
  syllables: false,
  level: "easy",
};

export function getReadingSettings(): ReadingSettings {
  if (typeof window === "undefined") return DEFAULT_READING;
  const appDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("theme-dark");
  const fallback: ReadingSettings = appDark
    ? { ...DEFAULT_READING, theme: "dark" }
    : DEFAULT_READING;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ReadingSettings>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function saveReadingSettings(settings: ReadingSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings are best-effort, never break the app
  }
}

// ---------- word-timing helpers ----------

/** Positional word model built once per `text` (see spec §3.3). */
export interface Word {
  text: string;
  isSpace: boolean;
  start: number; // ms
  end: number; // ms
}

/**
 * Tokenize text by whitespace runs (kept, non-highlightable) and assign the
 * k-th non-space word `timings[k]` positionally. Words beyond the last
 * timing get the last timing's end as both start/end (never light up
 * individually — acceptable tail per spec §3.3).
 */
export function buildWords(text: string, timings: WordTiming[]): Word[] {
  const tokens = text.split(/(\s+)/);
  const words: Word[] = [];
  let wordIndex = 0;
  const lastEnd = timings.length > 0 ? timings[timings.length - 1].end_ms : 0;

  for (const token of tokens) {
    if (token === "") continue;
    const isSpace = /^\s+$/.test(token);
    if (isSpace) {
      words.push({ text: token, isSpace: true, start: -1, end: -1 });
      continue;
    }
    const timing = timings[wordIndex];
    words.push({
      text: token,
      isSpace: false,
      start: timing ? timing.start_ms : lastEnd,
      end: timing ? timing.end_ms : lastEnd,
    });
    wordIndex += 1;
  }
  return words;
}

/** Sentence-level fallback unit (spec §5) — a run of words sharing one timing. */
export interface SentenceTiming {
  start_ms: number;
  end_ms: number;
  wordIndices: number[];
}

/**
 * Equal/weighted-duration shares across sentences, for history items with
 * audio but no per-word timings. Weighted by word count so long sentences
 * get proportionally more time (spec §5.3).
 */
export function buildSentenceFallback(
  words: Word[],
  durationSeconds: number,
): SentenceTiming[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return [];

  // Group word indices into sentences by splitting on sentence-ending
  // punctuation tokens (kept attached to the preceding word).
  const sentences: number[][] = [];
  let current: number[] = [];
  words.forEach((w, i) => {
    if (w.isSpace) return;
    current.push(i);
    if (/[.!?…]$/.test(w.text)) {
      sentences.push(current);
      current = [];
    }
  });
  if (current.length > 0) sentences.push(current);
  if (sentences.length === 0) return [];

  const lengths = sentences.map((s) => Math.max(1, s.length));
  const total = lengths.reduce((a, b) => a + b, 0);

  const result: SentenceTiming[] = [];
  let cumulative = 0;
  for (let i = 0; i < sentences.length; i++) {
    const startFrac = cumulative / total;
    cumulative += lengths[i];
    const endFrac = cumulative / total;
    result.push({
      start_ms: Math.round(durationSeconds * startFrac * 1000),
      end_ms: Math.round(durationSeconds * endFrac * 1000),
      wordIndices: sentences[i],
    });
  }
  return result;
}

/** Largest i such that arr[i].start_ms <= tMs (binary search, spec §3.4). */
export function findActive<T extends { start_ms: number }>(
  arr: T[],
  tMs: number,
): number {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].start_ms <= tMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

// ---------- syllable heuristic ----------

const RU_VOWELS = new Set("аеёиоуыэюя");
const KK_VOWELS = new Set("аәеёиіоөұүуыэюя");
const SIGNS = new Set("ьъЬЪ");

function vowelsFor(language: string): Set<string> {
  return language === "kk" ? KK_VOWELS : RU_VOWELS;
}

/**
 * Vowel-based syllable split. Direct port of
 * backend/services/word_drill.py::split_word_heuristic — keep in sync.
 * Pure, synchronous, no network/deps.
 *
 * Invariant: syllables.join("") === word. Words with 0-1 vowels (or too
 * short to split) come back as a single-element array [word].
 */
export function splitSyllables(
  word: string,
  language: "ru" | "kk" | string,
): string[] {
  const vowels = vowelsFor(language);
  const vowelPositions: number[] = [];
  for (let i = 0; i < word.length; i++) {
    if (vowels.has(word[i].toLowerCase())) vowelPositions.push(i);
  }
  if (vowelPositions.length <= 1) return [word];

  const syllables: string[] = [];
  let start = 0;
  for (let i = 0; i < vowelPositions.length - 1; i++) {
    const currentVowel = vowelPositions[i];
    const nextVowel = vowelPositions[i + 1];
    const consonantsBetween = nextVowel - currentVowel - 1;
    let cut: number;
    if (consonantsBetween <= 1) {
      cut = currentVowel + 1;
    } else {
      cut = currentVowel + 2;
      while (cut < nextVowel && SIGNS.has(word[cut])) {
        cut += 1;
      }
    }
    cut = Math.max(start + 1, Math.min(cut, nextVowel));
    syllables.push(word.slice(start, cut));
    start = cut;
  }
  syllables.push(word.slice(start));
  return syllables.filter((part) => part.length > 0);
}

/** Strip leading/trailing non-letter characters for word-tap lookup. */
export function cleanWordToken(raw: string): string {
  return raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
}

function commonPrefixLength(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let i = 0;
  while (i < len && a[i] === b[i]) i += 1;
  return i;
}

const KZ_DEVOICE: Record<string, string> = {
  "б": "п",
  "ғ": "қ",
  "г": "к",
};

function normalizeStem(w: string): string {
  const folded = w.replace(/ё/g, "е");
  if (folded.length >= 3) {
    const last = folded[folded.length - 1];
    if (last in KZ_DEVOICE) {
      return folded.slice(0, -1) + KZ_DEVOICE[last];
    }
  }
  return folded;
}

/**
 * Match a tapped word token against `key_terms` (including inflected forms
 * such as "осадки"/"осадков", "звёзды"/"звезды", or Kazakh voicing suffixes).
 */
export function findMatchingKeyTerm(
  rawWord: string,
  keyTerms?: KeyTerm[],
): KeyTerm | null {
  const cleaned = cleanWordToken(rawWord).toLowerCase();
  if (cleaned.length < 2 || !keyTerms?.length) return null;
  const normCleaned = normalizeStem(cleaned);

  for (const kt of keyTerms) {
    const sources = [kt.term, kt.base_form].filter(
      (s): s is string => typeof s === "string" && s.trim().length > 0,
    );
    for (const source of sources) {
      const tokens = source
        .split(/\s+/)
        .map((w) => cleanWordToken(w).toLowerCase())
        .filter((w) => w.length >= 2);
      const candidateWords =
        tokens.length > 1 ? tokens.filter((w) => w.length >= 4) : tokens;

      for (const cand of candidateWords) {
        const normCand = normalizeStem(cand);
        if (normCand === normCleaned || cand === cleaned) return kt;
        if (normCleaned.length >= 4 && normCand.length >= 4) {
          const minLen = Math.min(normCleaned.length, normCand.length);
          const maxLen = Math.max(normCleaned.length, normCand.length);
          if (minLen / maxLen < 0.6) continue;
          const needed = Math.max(4, minLen - 2);
          if (commonPrefixLength(normCleaned, normCand) >= needed) {
            return kt;
          }
        }
      }
    }
  }
  return null;
}

// ---------- TTS client ----------

export interface TTSResult {
  audio_url: string;
  timings: WordTiming[];
}

export interface WordDrillWord {
  word: string;
  syllables: string[];
  phrase: string;
  audio_url: string;
  meaning_options?: string[] | null;
  correct_meaning?: string | null;
  difficulty_score?: number | null;
}

export interface WordDrillResult {
  words: WordDrillWord[];
}

export interface ReadingSessionPayload {
  text_id: string;
  trial_number?: number;
  word_count: number;
  correct_words: number;
  missed_words: string[];
  duration_ms: number;
  assessment_source: "speech" | "self_report";
  language: "ru" | "kk";
  text_level: "easy" | "very_easy";
  client_id?: string;
}

export interface ReadingSession {
  id: number;
  user_id: number;
  text_id: string;
  trial_number: number;
  word_count: number;
  correct_words: number | null;
  missed_words: string[];
  duration_ms: number;
  wcpm: number | null;
  created_at: string;
  assessment_source: "legacy" | "speech" | "self_report";
  language: string;
  text_level: string;
}

/**
 * POST /api/tts — authed, mirrors the frozen contract (spec §6.3).
 * Throws ApiError on non-2xx (401/429/502) so callers can branch on
 * `err.status` and fall back to static reading / sentence mode.
 */
export async function postTTS(
  text: string,
  language: string,
): Promise<TTSResult> {
  const token = getToken();
  if (!token) {
    throw new ApiError("Требуется вход, чтобы озвучить текст.", 401);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/tts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ text, language }),
    });
  } catch {
    throw new ApiError(getNetworkErrorMessage(), 0);
  }

  if (!response.ok) {
    let detail = getServerErrorMessage(response.status);
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // non-JSON error body — keep the generic message
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as TTSResult;
}

export async function postWordDrill(
  text: string,
  language: string,
  keyTerms?: KeyTerm[],
): Promise<WordDrillResult> {
  const token = getToken();
  if (!token) {
    throw new ApiError("Требуется вход, чтобы открыть тренировку.", 401);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/word-drill`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ text, language, key_terms: keyTerms }),
    });
  } catch {
    throw new ApiError(getNetworkErrorMessage(), 0);
  }

  if (!response.ok) {
    let detail = getServerErrorMessage(response.status);
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // non-JSON error body — keep the generic message
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as WordDrillResult;
}

export async function postReadingSession(
  payload: ReadingSessionPayload,
): Promise<ReadingSession> {
  return saveReadingSession(payload);
}

export async function fetchReadingSessions(
  textId: string,
): Promise<ReadingSession[]> {
  const token = getToken();
  if (!token) {
    throw new ApiError("Требуется вход, чтобы сравнить попытки.", 401);
  }

  let response: Response;
  try {
    response = await fetch(
      `${API_URL}/api/reading-sessions?text_id=${encodeURIComponent(textId)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );
  } catch {
    throw new ApiError(getNetworkErrorMessage(), 0);
  }

  if (!response.ok) {
    let detail = getServerErrorMessage(response.status);
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // non-JSON error body — keep the generic message
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as ReadingSession[];
}

/** GET sidecar `.json` for an existing audio_url. Returns [] on any failure. */
export async function fetchTimingsSidecar(
  audioUrl: string,
): Promise<WordTiming[]> {
  try {
    const res = await fetch(`${API_URL}${timingsUrlFromAudio(audioUrl)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as WordTiming[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
