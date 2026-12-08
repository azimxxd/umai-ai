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

/** Local queue partition only; authentication is always checked by the API. */
export function getAccountId(): string | null {
  const token = getToken();
  if (!token) return null;
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(encoded));
    return typeof payload.sub === "string" && /^\d+$/.test(payload.sub) ? payload.sub : null;
  } catch {
    return null;
  }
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

const KEPT_AFTER_DELETE = new Set(["umai.lang", "umai.settings", "umai.reading", "umai.tutorialSeen"]);

/** Forget everything this device stored about a deleted account; keep only display preferences. */
export function wipeLocalAccount(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith("umai.") && !KEPT_AFTER_DELETE.has(key)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
    sessionStorage.clear();
  } catch {
    // storage unavailable — nothing to wipe
  }
}
