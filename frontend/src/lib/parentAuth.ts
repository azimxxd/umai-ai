/** Client-side PARENT token store (separate from the child session) in
 * localStorage. SSR-safe. Mirrors lib/auth.ts but under distinct keys —
 * NEVER reuse umai.token / getToken()/setToken() for the parent session
 * (session poisoning risk: see spec §6). */

const KEYS = {
  token: "umai.parent_token",
  nick: "umai.parent_nick",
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

export function getParentToken(): string | null {
  return readValue(KEYS.token);
}

export function setParentToken(token: string): void {
  writeValue(KEYS.token, token);
}

export function clearParentToken(): void {
  removeValue(KEYS.token);
}

export function getParentNick(): string | null {
  return readValue(KEYS.nick);
}

export function setParentNick(nick: string): void {
  writeValue(KEYS.nick, nick);
}

export function clearParentNick(): void {
  removeValue(KEYS.nick);
}

export function isParentAuthed(): boolean {
  return !!getParentToken();
}
