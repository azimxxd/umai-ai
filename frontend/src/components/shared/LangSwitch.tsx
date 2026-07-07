"use client";

import { useLang } from "@/lib/i18n";

/** Compact RU | ҚАЗ toggle. KidZo-consistent (pill, clay shadow on active
 * segment) but small enough for a login header or a settings row. */
export default function LangSwitch({ className = "" }: { className?: string }) {
  const { lang, setLang, t } = useLang();

  return (
    <div
      role="radiogroup"
      aria-label={t("lang.switch")}
      className={`inline-flex items-center gap-0.5 rounded-full bg-brand-50 p-1 shadow-clay-soft ${className}`}
    >
      {(["ru", "kk"] as const).map((code) => (
        <button
          key={code}
          type="button"
          role="radio"
          aria-checked={lang === code}
          onClick={() => setLang(code)}
          className={`min-h-12 rounded-full px-4 py-1.5 text-sm font-black tracking-wide transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
            lang === code
              ? "bg-brand-500 text-white shadow-clay-soft"
              : "text-ink/60 hover:bg-brand-100"
          }`}
        >
          {t(`lang.${code}`)}
        </button>
      ))}
    </div>
  );
}
