/** Accessibility settings stored in localStorage, applied globally via DOM classes.
 *
 * Synchronous, SSR-safe — mirrors the profile.ts/reading.ts read/write pattern.
 */

export interface AppSettings {
  reduceMotion: boolean;
  appFontSize: 1 | 2 | 3; // 1 = A (15px), 2 = AA (16px), 3 = AAA (17.5px)
  darkTheme: boolean;
}

const KEY = "umai.settings";

export const DEFAULT_SETTINGS: AppSettings = {
  reduceMotion: false,
  appFontSize: 2,
  darkTheme: false,
};

const FONT_SIZE_PX: Record<AppSettings["appFontSize"], string> = {
  1: "15px",
  2: "16px",
  3: "17.5px",
};

export function getSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings are best-effort, never break the app
  }
}

/** Applies the current (or given) settings to <html>: reduce-motion class,
 * font-size, and dark theme (class + color-scheme so native form controls /
 * scrollbars follow too). */
export function applySettings(settings: AppSettings = getSettings()): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("reduce-motion", settings.reduceMotion);
  root.style.fontSize = FONT_SIZE_PX[settings.appFontSize];
  root.classList.toggle("theme-dark", settings.darkTheme);
  root.style.colorScheme = settings.darkTheme ? "dark" : "light";
}
