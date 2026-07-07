"use client";

import { useEffect, useState } from "react";
import { Sparkles, Type, Wind } from "lucide-react";
import { applySettings, getSettings, saveSettings, type AppSettings } from "@/lib/settings";
import { useLang } from "@/lib/i18n";

const SEEN_KEY = "umai.a11yOnboarded";

function hasSeen(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // storage full/blocked — onboarding just reappears next visit, harmless
  }
}

/**
 * Unobtrusive first-run card asking "less motion?" / "bigger text?" before
 * the child gets buried in the profile screen. Reuses the SAME settings
 * (umai.settings: reduceMotion, appFontSize) and apply/save functions as
 * MobileProfile's accessibility section — this is just an earlier surface
 * for the identical toggles, not a parallel mechanism.
 */
export default function A11yOnboarding() {
  const [visible, setVisible] = useState(false);
  const [settings, setSettingsState] = useState<AppSettings | null>(null);
  const { t } = useLang();

  useEffect(() => {
    if (hasSeen()) return;
    setSettingsState(getSettings());
    setVisible(true);
  }, []);

  if (!visible || !settings) return null;

  const update = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettingsState(next);
    saveSettings(next);
    applySettings(next);
  };

  const finish = () => {
    markSeen();
    setVisible(false);
  };

  const largerText = settings.appFontSize >= 3;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={t("a11yOnboarding.aria")}
      className="flex flex-col gap-4 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      <div className="flex items-center gap-2">
        <span className="inline-flex rounded-2xl bg-brand-50 p-2 text-brand-600">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="font-black text-ink">{t("a11yOnboarding.title")}</p>
          <p className="text-sm font-semibold text-ink/60">{t("a11yOnboarding.body")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm font-extrabold text-ink/70">
            <Wind className="h-4 w-4" aria-hidden="true" />
            {t("a11yOnboarding.reduceMotion")}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={settings.reduceMotion}
            aria-label={t("a11yOnboarding.reduceMotion")}
            onClick={() => update({ reduceMotion: !settings.reduceMotion })}
            className={`relative h-9 w-16 shrink-0 rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
              settings.reduceMotion ? "bg-brand-500" : "bg-brand-100"
            }`}
          >
            <span
              className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow-clay-soft transition-transform ${
                settings.reduceMotion ? "translate-x-8" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm font-extrabold text-ink/70">
            <Type className="h-4 w-4" aria-hidden="true" />
            {t("a11yOnboarding.largerText")}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={largerText}
            aria-label={t("a11yOnboarding.largerText")}
            onClick={() => update({ appFontSize: largerText ? 2 : 3 })}
            className={`relative h-9 w-16 shrink-0 rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
              largerText ? "bg-brand-500" : "bg-brand-100"
            }`}
          >
            <span
              className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow-clay-soft transition-transform ${
                largerText ? "translate-x-8" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={finish}
          className="min-h-11 rounded-2xl px-4 py-2 text-sm font-extrabold text-ink/60 transition hover:bg-ink/5 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          {t("a11yOnboarding.skip")}
        </button>
        <button
          type="button"
          onClick={finish}
          className="min-h-11 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-5 py-2 text-sm font-extrabold text-white shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          {t("a11yOnboarding.done")}
        </button>
      </div>
    </div>
  );
}
