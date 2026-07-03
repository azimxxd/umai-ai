/** Typed API client for the parent cabinet. OWN request() that reads the
 * PARENT token — must NOT call authApi.ts's request(authed=true) (that
 * reads the child token via getToken()). See spec §6 (session poisoning). */
import { API_URL, ApiError } from "./api";
import { clearParentToken, getParentToken } from "./parentAuth";

export interface ParentLoginOut {
  token: string;
  nick: string;
  name: string;
  avatar: string;
}

export interface ParentOverview {
  nick: string;
  name: string;
  avatar: string;
  created_at: string;
  stats: { adapted: number; flipped: number; listened: number };
  history_count: number;
  activity_dates: string[];
}

async function parseErrorDetail(response: Response): Promise<string> {
  let detail = `Ошибка сервера (${response.status})`;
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
    throw new ApiError(
      "Сервер недоступен. Проверьте, что backend запущен на " + API_URL,
      0,
    );
  }

  if (!response.ok) {
    if (response.status === 401) {
      // Parent-only cleanup — MUST NOT touch the child token.
      clearParentToken();
    }
    const detail = await parseErrorDetail(response);
    throw new ApiError(detail, response.status);
  }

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

export function changePin(newPin: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    "/api/parent/change-pin",
    { method: "POST", body: JSON.stringify({ new_pin: newPin }) },
    true,
  );
}

export function changeCode(newCode: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    "/api/parent/change-code",
    { method: "POST", body: JSON.stringify({ new_code: newCode }) },
    true,
  );
}
