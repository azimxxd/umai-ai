/** API client and types mirroring the FastAPI Pydantic schemas. */
import { getNetworkErrorMessage, getServerErrorMessage } from "./i18n";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface KeyTerm {
  term: string;
  explanation: string;
  context_sentence?: string;
  example?: string;
  base_form?: string;
}

export interface Flashcard {
  question: string;
  answer: string;
}

/** Word-level TTS timing (edge-tts WordBoundary), positional — see lib/reading.ts. */
export interface WordTiming {
  word: string;
  start_ms: number;
  end_ms: number;
}

/** v2 comprehension-question kinds — see result.q.type.* in lib/i18n.ts. */
export type QuestionType =
  | "fact"
  | "sequence"
  | "cause"
  | "vocab"
  | "inference"
  | "find_evidence";

export interface Question {
  type: QuestionType;
  question: string;
  answer: string;
  options?: string[];
  evidence?: string;
  hint?: string;
}

export interface TrueFalseItem {
  statement: string;
  is_true: boolean;
  explanation: string;
}

/** Simplification tiers alongside the default `simplified_text`. */
export interface Levels {
  easy: string;
  very_easy: string;
}

export interface AdaptationResponse {
  id: string;
  simplified_text: string;
  key_terms: KeyTerm[];
  flashcards: Flashcard[];
  language: "kk" | "ru" | string;
  audio_url: string;
  timings?: WordTiming[];
  /** v2, additive: OCR text before simplification. Absent on pre-v2 history. */
  corrected_source?: string;
  /** v2, additive: absent on pre-v2 history entries. */
  levels?: Levels | null;
  /** v3, additive: main-idea summary + retelling outline. */
  summary?: string;
  key_points?: string[];
  /** v2, additive: absent on pre-v2 history entries. */
  questions?: Question[];
  /** v3, additive: quick true/false comprehension checks. */
  true_false?: TrueFalseItem[];
  quality_status?: "ready" | "needs_review" | "source_only";
  fallback_reason?: "provider_unavailable" | "quality_failed" | "legacy_provider" | null;
}

/** `/static/audio/<id>.mp3` -> `/static/audio/<id>.json` (sidecar timings, same path). */
export function timingsUrlFromAudio(audioUrl: string): string {
  return audioUrl.replace(/\.mp3$/, ".json");
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Aggregated reading-fluency profile shown in the parent cabinet card.
 * All fields beyond `sessions_count` are null until enough sessions exist. */
export interface ReadingProfile {
  sessions_count: number;
  assessed_sessions_count: number;
  avg_wcpm: number | null;
  wcpm_trend: "up" | "down" | "flat" | null;
  accuracy: number | null;
  top_missed_words: string[];
  problem_letters: string[];
  level: "beginner" | "growing" | "confident" | null;
}

/** Adaptation mode: "understand" (default, max-simplified) vs
 * "learn_to_read" (closer to the real textbook text, with support). */
export type AdaptMode = "understand" | "learn_to_read";

export async function adaptImage(
  file: File,
  token?: string,
  mode?: AdaptMode,
): Promise<AdaptationResponse> {
  const formData = new FormData();
  formData.append("file", file);
  if (mode && mode !== "understand") formData.append("mode", mode);

  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/adapt`, {
      method: "POST",
      body: formData,
      headers,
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

  return (await response.json()) as AdaptationResponse;
}

export type PageLanguage = "ru" | "kk";
export const ADAPT_TEXT_LIMIT = 6000;

export interface RecognitionResponse {
  text: string;
  language: PageLanguage;
  suspicious_words: string[];
}

export function recognizePage(file: File, token?: string): Promise<RecognitionResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return postPageForm<RecognitionResponse>("/api/recognize", formData, token);
}

export function adaptText(
  text: string,
  language: PageLanguage,
  token?: string,
  mode?: AdaptMode,
): Promise<AdaptationResponse> {
  const formData = new FormData();
  formData.append("text", text);
  formData.append("language", language);
  if (mode && mode !== "understand") formData.append("mode", mode);
  return postPageForm<AdaptationResponse>("/api/adapt", formData, token);
}

async function postPageForm<T>(
  path: string,
  body: FormData,
  token?: string,
): Promise<T> {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { method: "POST", body, headers });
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

  return (await response.json()) as T;
}

/** GET /api/reading-profile — Bearer-authed. Caller supplies the token
 * (child or parent) so this stays usable from either session's storage
 * module without api.ts depending on lib/auth or lib/parentAuth. */
export async function getReadingProfile(token: string): Promise<ReadingProfile> {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/reading-profile`, { headers });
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

  return (await response.json()) as ReadingProfile;
}
