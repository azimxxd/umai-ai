"use client";

import type { AdaptMode } from "@/lib/api";

/** "Понять урок" / "Научиться читать" segment shown above the Adapt button.
 * Pill-radiogroup styled like LangSwitch; persists via setAdaptMode in the
 * caller (useAdaptation.ts). Small hint caption clarifies what each mode
 * does — understand = max-simplified text, learn = real textbook text
 * with support. */
export default function AdaptModeSwitch({
  mode,
  onChange,
  t,
  className = "",
}: {
  mode: AdaptMode;
  onChange: (mode: AdaptMode) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  className?: string;
}) {
  const options: { value: AdaptMode; labelKey: string; hintKey: string }[] = [
    {
      value: "understand",
      labelKey: "workspace.mode.understand",
      hintKey: "workspace.mode.understandHint",
    },
    {
      value: "learn_to_read",
      labelKey: "workspace.mode.learn",
      hintKey: "workspace.mode.learnHint",
    },
  ];

  return (
    <div className={className}>
      <div
        role="radiogroup"
        aria-label={t("workspace.mode.understand")}
        className="inline-flex w-full items-center gap-0.5 rounded-full bg-brand-50 p-1 shadow-clay-soft"
      >
        {options.map(({ value, labelKey }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            title={t(value === "understand" ? "workspace.mode.understandHint" : "workspace.mode.learnHint")}
            onClick={() => onChange(value)}
            className={`flex-1 rounded-full px-3 py-1.5 text-sm font-black tracking-wide transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
              mode === value
                ? "bg-brand-500 text-white shadow-clay-soft"
                : "text-ink/60 hover:bg-brand-100"
            }`}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>
      <p className="mt-1.5 px-1 text-xs font-semibold text-ink/50">
        {t(mode === "understand" ? "workspace.mode.understandHint" : "workspace.mode.learnHint")}
      </p>
    </div>
  );
}
