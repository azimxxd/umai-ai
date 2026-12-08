/** Typed API client for the parent cabinet. OWN request() that reads the
 * PARENT token — must NOT call authApi.ts's request(authed=true) (that
 * reads the child token via getToken()). See spec §6 (session poisoning). */
import { API_URL, ApiError } from "./api";
import { getNetworkErrorMessage, getServerErrorMessage } from "./i18n";
import { clearParentToken, getParentToken, setParentToken } from "./parentAuth";

export interface ParentLoginOut {
  token: string;
  nick: string;
  name: string;
  avatar: string;
}

export interface CompletedLesson {
  adaptation_id: string;
  title: string;
  language: string;
  correct_count: number;
  total_count: number;
  completed_at: string;
}

export interface ParentOverview {
  nick: string;
  name: string;
  avatar: string;
  created_at: string;
  stats: { adapted: number; flipped: number; listened: number };
  history_count: number;
  activity_dates: string[];
  completed_lessons?: CompletedLesson[];
}

export interface ScreeningWord {
  word: string;
  sessions: number;
}

export interface ScreeningMetrics {
  sessions_total: number;
  assessed_sessions: number;
  sessions_last_7d: number;
  distinct_days: number;
  days_since_last: number | null;
  wcpm_trend: "up" | "flat" | "down" | null;
  wcpm_first: number | null;
  wcpm_latest: number | null;
  wcpm_best: number | null;
  wcpm_average: number | null;
  cold_reads: number;
  reread_texts: number;
  reread_avg_gain: number | null;
  reread_improved: boolean | null;
  accuracy_avg_pct: number | null;
  difficult_words: ScreeningWord[];
}

export interface Recommendation {
  title: string;
  why: string;
  how: string;
}

export interface Screening {
  status: "ok" | "insufficient_data";
  sessions_total: number;
  generated_at: string;
  source: "ai" | "fallback" | "none";
  metrics: ScreeningMetrics;
  summary: string;
  strengths: string[];
  concerns: string[];
  recommendations: Recommendation[];
}

async function parseErrorDetail(response: Response): Promise<string> {
  let detail = getServerErrorMessage(response.status);
  try {
    const body = (await response.json()) as { detail?: string };
    if (body.detail) detail = body.detail;
  } catch {
    // non-JSON error body — keep the generic message
  }
  return detail;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  authed = false,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (authed) {
    const token = getParentToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(getNetworkErrorMessage(), 0);
  }

  if (!response.ok) {
    if (response.status === 401) {
      // Parent-only cleanup — MUST NOT touch the child token.
      clearParentToken();
    }
    const detail = await parseErrorDetail(response);
    throw new ApiError(detail, response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function parentLogin(
  nick: string,
  parentCode: string,
): Promise<ParentLoginOut> {
  return request<ParentLoginOut>("/api/auth/parent-login", {
    method: "POST",
    body: JSON.stringify({ nick, parent_code: parentCode }),
  });
}

export function getParentOverview(): Promise<ParentOverview> {
  return request<ParentOverview>("/api/parent/overview", {}, true);
}

export function getScreening(lang: "ru" | "kk" = "ru"): Promise<Screening> {
  return request<Screening>(`/api/parent/screening?lang=${lang}`, {}, true);
}

export function changePin(newPin: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    "/api/parent/change-pin",
    { method: "POST", body: JSON.stringify({ new_pin: newPin }) },
    true,
  );
}

export async function changeCode(newCode: string): Promise<{ ok: boolean }> {
  const result = await request<{ ok: boolean; token: string }>(
    "/api/parent/change-code",
    { method: "POST", body: JSON.stringify({ new_code: newCode }) },
    true,
  );
  setParentToken(result.token);
  return result;
}

export function deleteChildAccount(confirmNick: string): Promise<void> {
  return request<void>(
    "/api/parent/delete-account",
    { method: "POST", body: JSON.stringify({ confirm_nick: confirmNick }) },
    true,
  );
}
