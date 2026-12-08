"use client";

import { ADAPT_TEXT_LIMIT, type PageLanguage } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export default function PasteTextPanel({
  text,
  language,
  disabled,
  onTextChange,
  onLanguageChange,
}: {
  text: string;
  language: PageLanguage;
  disabled?: boolean;
  onTextChange: (next: string) => void;
  onLanguageChange: (next: PageLanguage) => void;
}) {
  const { t } = useLang();
  const remaining = ADAPT_TEXT_LIMIT - text.length;

  return (
    <div className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-clay-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="paste-lesson-text" className="body-4 text-ink">
          {t("workspace.paste.label")}
        </label>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label={t("review.language")}>
          {(["ru", "kk"] as const).map((code) => {
            const active = language === code;
            return (
              <button
                key={code}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onLanguageChange(code)}
                className={`button-xsm min-h-8 rounded-lg px-2.5 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  active ? "bg-brand-500 text-white" : "text-ink/70 hover:bg-white"
                }`}
              >
                {t(`workspace.history.lang.${code}`)}
              </button>
            );
          })}
        </div>
      </div>

      <textarea
        id="paste-lesson-text"
        value={text}
        disabled={disabled}
        maxLength={ADAPT_TEXT_LIMIT}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder={t("workspace.paste.placeholder")}
        rows={6}
        className="w-full resize-y rounded-2xl border border-slate-200 bg-paper px-3 py-2.5 body-3 text-ink placeholder-ink/40 focus:border-brand-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60"
      />

      <div className="flex items-center justify-between gap-2 caption-5 text-ink/60">
        <span>{t("workspace.paste.hint")}</span>
        <span className="tabular-nums">{remaining}</span>
      </div>
    </div>
  );
}
