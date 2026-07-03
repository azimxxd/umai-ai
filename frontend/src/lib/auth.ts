/** Client-side auth token store (JWT + guest flag) in localStorage. SSR-safe. */

const KEYS = {
  token: "umai.token",
  guest: "umai.guest",
} as const;

function readValue(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeValue(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // storage full/blocked — auth is best-effort, never break the app
  }
}

function removeValue(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getToken(): string | null {
  return readValue(KEYS.token);
}

export function setToken(token: string): void {
  writeValue(KEYS.token, token);
}

export function clearToken(): void {
  removeValue(KEYS.token);
}

export function isAuthed(): boolean {
  return !!getToken();
}

export function isGuest(): boolean {
  return readValue(KEYS.guest) === "1";
}

export function setGuest(): void {
  writeValue(KEYS.guest, "1");
}

export function clearGuest(): void {
  removeValue(KEYS.guest);
}
