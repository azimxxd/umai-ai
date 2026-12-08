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

// ---------- text normalization & word-timing helpers ----------

/**
 * Convert double-escaped JSON newlines (`\\n`, `\\r\\n`) and tabs (`\\t`) into
 * real whitespace so both fresh and previously saved lessons render cleanly.
 */
export function normalizeDisplayText(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\\r\\n|\\n|\\r/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Split normalized text into reader-friendly paragraphs.
 * If an older lesson placed every single sentence on its own `\n` line (6+
 * short sentence lines with no blank-line breaks), groups them into airy
 * 3-sentence paragraphs so reading cards and printed A4 sheets stay readable.
 */
export function splitReadableParagraphs(raw: string, sentencesPerGroup = 3): string[] {
  const normalized = normalizeDisplayText(raw);
  if (!normalized) return [];

  if (normalized.includes("\n\n")) {
    return normalized
      .split(/\n{2,}/)
      .map((block) => block.replace(/\s*\n+\s*/g, " ").trim())
      .filter(Boolean);
  }

  const lines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const looksLikeOneSentencePerLine =
    lines.length >= 6 &&
    lines.every((line) => line.length <= 160) &&
    lines.filter((line) => /[.!?…»"]$/.test(line)).length >= Math.ceil(lines.length * 0.8);

  if (!looksLikeOneSentencePerLine) {
    return lines;
  }

  const grouped: string[] = [];
  for (let i = 0; i < lines.length; i += sentencesPerGroup) {
    grouped.push(lines.slice(i, i + sentencesPerGroup).join(" "));
  }
  return grouped;
}

/** Word model built once per `text` for karaoke highlighting. */
export interface Word {
  text: string;
  isSpace: boolean;
  start: number; // ms (-1 when non-highlightable or unaligned)
  end: number; // ms (-1 when non-highlightable or unaligned)
}

const WORD_PART_RE = /[\p{L}\p{N}]+/gu;

function extractWordParts(token: string): string[] {
  return token.toLowerCase().replace(/ё/g, "е").match(WORD_PART_RE) ?? [];
}

function timingMatchesPart(timingNorm: string, part: string): boolean {
  if (!timingNorm || !part) return false;
  if (timingNorm === part) return true;
  const minLen = Math.min(timingNorm.length, part.length);
  return minLen >= 3 && (timingNorm.startsWith(part) || part.startsWith(timingNorm));
}

interface PreparedTiming {
  start: number;
  end: number;
  joined: string;
  parts: string[];
}

function findTimingMatch(
  prepared: PreparedTiming[],
  from: number,
  parts: string[],
  nextParts: string[] | null,
  maxWindow = 12,
): { startIdx: number; endIdx: number } | null {
  if (parts.length === 0 || from >= prepared.length) return null;
  const joined = parts.join("");
  const limit = Math.min(prepared.length, from + maxWindow);
  let nonEmptySeen = 0;

  for (let j = from; j < limit; j++) {
    const t = prepared[j];
    if (!t.joined) continue;

    const wholeMatch = timingMatchesPart(t.joined, joined);
    const firstMatch = wholeMatch || timingMatchesPart(t.joined, parts[0]);
    if (firstMatch) {
      let endIdx = j;
      if (!wholeMatch && parts.length > 1) {
        let search = j + 1;
        for (let p = 1; p < parts.length; p++) {
          let found = -1;
          for (let k = search; k < Math.min(prepared.length, search + 3); k++) {
            if (!prepared[k].joined) continue;
            if (timingMatchesPart(prepared[k].joined, parts[p])) {
              found = k;
              break;
            }
            break;
          }
          if (found !== -1) {
            endIdx = found;
            search = found + 1;
          }
        }
      }

      // Guard against jumping far ahead on short 1-3 char words ("и", "в", "ол")
      // unless confirmed by the immediately following display word.
      if (nonEmptySeen > 3 && joined.length < 4) {
        const confirmed =
          nextParts !== null &&
          nextParts.length > 0 &&
          findTimingMatch(prepared, endIdx + 1, nextParts, null, 3) !== null;
        if (!confirmed) {
          nonEmptySeen += 1;
          continue;
        }
      }

      return { startIdx: j, endIdx };
    }

    nonEmptySeen += 1;
  }

  return null;
}

/**
 * Tokenize normalized text by whitespace runs (kept, non-highlightable) and
 * align display tokens against edge-tts WordBoundary timings using monotone
 * bounded lookahead. Handles standalone punctuation (em-dashes), quotes,
 * hyphenated compounds (e.g. `ер-тұрман`), spoken numbers, and phantom tokens
 * (such as stray `"n"` events from legacy saved lessons with literal `\\n`).
 */
export function buildWords(text: string, timings: WordTiming[]): Word[] {
  const normalized = normalizeDisplayText(text);
  const tokens = normalized.split(/(\s+)/).filter((token) => token !== "");

  if (timings.length === 0) {
    return tokens.map((token) => ({
      text: token,
      isSpace: /^\s+$/.test(token),
      start: -1,
      end: -1,
    }));
  }

  const prepared: PreparedTiming[] = timings.map((t) => {
    const parts = extractWordParts(t.word);
    return {
      start: t.start_ms,
      end: Math.max(t.start_ms, t.end_ms),
      parts,
      joined: parts.join(""),
    };
  });

  const tokenMeta = tokens.map((token) => {
    const isSpace = /^\s+$/.test(token);
    return {
      token,
      isSpace,
      parts: isSpace ? [] : extractWordParts(token),
    };
  });

  const nextWordPartsAt = (index: number): string[] | null => {
    for (let k = index + 1; k < tokenMeta.length; k++) {
      if (!tokenMeta[k].isSpace && tokenMeta[k].parts.length > 0) {
        return tokenMeta[k].parts;
      }
    }
    return null;
  };

  const words: Word[] = [];
  let cursor = 0;
  let prevStart = 0;

  for (let i = 0; i < tokenMeta.length; i++) {
    const { token, isSpace, parts } = tokenMeta[i];
    if (isSpace) {
      words.push({ text: token, isSpace: true, start: -1, end: -1 });
      continue;
    }

    // Standalone punctuation (e.g. "—", "–", "•") never consumes a WordBoundary.
    if (parts.length === 0) {
      words.push({ text: token, isSpace: false, start: -1, end: -1 });
      continue;
    }

    // Advance past pure-punctuation timing events emitted by some TTS voices.
    while (cursor < prepared.length && prepared[cursor].joined === "") {
      cursor += 1;
    }

    if (cursor >= prepared.length) {
      words.push({ text: token, isSpace: false, start: -1, end: -1 });
      continue;
    }

    const nextParts = nextWordPartsAt(i);
    const match = findTimingMatch(prepared, cursor, parts, nextParts);
    if (match) {
      const start = Math.max(prevStart, prepared[match.startIdx].start);
      const end = Math.max(start, prepared[match.endIdx].end);
      prevStart = start;
      cursor = match.endIdx + 1;
      words.push({ text: token, isSpace: false, start, end });
      continue;
    }

    // No textual match (e.g. number "1991" spoken as words, or silent symbol).
    // Check where the next display word lands so we preserve alignment.
    const nextMatch = nextParts
      ? findTimingMatch(prepared, cursor, nextParts, null, 10)
      : null;

    if (nextMatch) {
      if (nextMatch.startIdx === cursor) {
        // TTS skipped speaking this token completely — don't advance cursor.
        words.push({ text: token, isSpace: false, start: -1, end: -1 });
      } else {
        const start = Math.max(prevStart, prepared[cursor].start);
        const end = Math.max(start, prepared[nextMatch.startIdx - 1].end);
        prevStart = start;
        cursor = nextMatch.startIdx;
        words.push({ text: token, isSpace: false, start, end });
      }
      continue;
    }

    // Final fallback (e.g. synthetic mock timings or last spoken number).
    const fallback = prepared[cursor];
    const start = Math.max(prevStart, fallback.start);
    const end = Math.max(start, fallback.end);
    prevStart = start;
    cursor += 1;
    words.push({ text: token, isSpace: false, start, end });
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

const wordTtsCache = new Map<string, string>();
const wordTtsInflight = new Map<string, Promise<string>>();

/**
 * Fetch cached neural audio URL for a single short word/phrase (max 80 chars).
 * Works in guest mode as well as signed-in sessions; memoized per session.
 */
export async function postWordTTS(
  word: string,
  language: string,
): Promise<string> {
  const cleaned = word.trim().slice(0, 80);
  if (!cleaned) return "";

  const lang = language === "kk" ? "kk" : "ru";
  const cacheKey = `${lang}:${cleaned.toLowerCase()}`;
  const cached = wordTtsCache.get(cacheKey);
  if (cached) return cached;

  const inflight = wordTtsInflight.get(cacheKey);
  if (inflight) return inflight;

  const req = (async () => {
    let response: Response;
    try {
      response = await fetch(`${API_URL}/api/tts/word`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleaned, language: lang }),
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
        // non-JSON error body
      }
      throw new ApiError(detail, response.status);
    }

    const data = (await response.json()) as TTSResult;
    if (data.audio_url) {
      wordTtsCache.set(cacheKey, data.audio_url);
    }
    return data.audio_url;
  })();

  wordTtsInflight.set(cacheKey, req);
  try {
    return await req;
  } finally {
    wordTtsInflight.delete(cacheKey);
  }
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

const QUIZ_OPT_TRIM_RE = /^[\s.,;:!?«»"'()]+|[\s.,;:!?«»"'()]+$/g;

/**
 * Normalize MCQ option/answer text to match backend validation `_norm_option`:
 * trims outer punctuation/quotes, folds ё->е, lowercases, collapses spaces.
 */
export function normalizeQuizOption(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(QUIZ_OPT_TRIM_RE, "")
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е");
}
