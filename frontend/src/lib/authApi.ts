/** Typed API client for auth + remote profile/stats/history sync. */
import { API_URL, ApiError } from "./api";
import { getToken } from "./auth";
import { getNetworkErrorMessage, getServerErrorMessage } from "./i18n";
import type { HistoryEntry, Stats, UserProfile } from "./profile";
import type { ReadingSession, ReadingSessionPayload } from "./reading";

export interface AuthUser {
  name: string;
  avatar: string;
  nick: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface RegisterPayload {
  nick: string;
  pin: string;
  parent_code?: string;
  name?: string;
  avatar?: string;
  consent: boolean;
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
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers, signal: controller.signal });
  } catch {
    throw new ApiError(getNetworkErrorMessage(), 0);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(detail, response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

// ---------- auth ----------

export function register(payload: RegisterPayload): Promise<AuthResponse> {
  return request<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function login(nick: string, pin: string): Promise<AuthResponse> {
  return request<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ nick, pin }),
  });
}

export function recover(
  nick: string,
  parentCode: string,
  newPin: string,
): Promise<AuthResponse> {
  return request<AuthResponse>("/api/auth/recover", {
    method: "POST",
    body: JSON.stringify({
      nick,
      parent_code: parentCode,
      new_pin: newPin,
    }),
  });
}

// ---------- profile ----------

export function getMe(): Promise<UserProfile> {
  return request<UserProfile>("/api/me", {}, true);
}

export function putMe(profile: Partial<UserProfile>): Promise<UserProfile> {
  return request<UserProfile>(
    "/api/me",
    { method: "PUT", body: JSON.stringify(profile) },
    true,
  );
}

export function deleteMe(pin: string): Promise<void> {
  return request<void>(
    "/api/me/delete",
    { method: "POST", body: JSON.stringify({ pin }) },
    true,
  );
}

// ---------- stats ----------

export function getStats(): Promise<Stats> {
  return request<Stats>("/api/stats", {}, true);
}

export function putStats(stats: Stats): Promise<Stats> {
  return request<Stats>(
    "/api/stats",
    { method: "PUT", body: JSON.stringify(stats) },
    true,
  );
}

// ---------- history ----------

export function getHistoryRemote(): Promise<HistoryEntry[]> {
  return request<HistoryEntry[]>("/api/history", {}, true);
}

export function postHistory(entry: HistoryEntry): Promise<HistoryEntry[]> {
  return request<HistoryEntry[]>(
    "/api/history",
    { method: "POST", body: JSON.stringify(entry) },
    true,
  );
}

export interface LessonCompletionPayload {
  adaptation_id: string;
  title: string;
  language: string;
  correct_count: number;
  total_count: number;
}

export interface LessonCompletionOut extends LessonCompletionPayload {
  completed_at: string;
}

export function postLessonCompletion(
  payload: LessonCompletionPayload,
): Promise<LessonCompletionOut> {
  return request<LessonCompletionOut>(
    "/api/lesson-completions",
    { method: "POST", body: JSON.stringify(payload) },
    true,
  );
}

export function postReadingSessionRemote(payload: ReadingSessionPayload): Promise<ReadingSession> {
  return request<ReadingSession>("/api/reading-sessions", {
    method: "POST", body: JSON.stringify(payload),
  }, true);
}
