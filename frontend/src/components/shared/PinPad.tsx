"use client";

import { useEffect, useRef } from "react";
import { Delete } from "@/components/icons";
import { useLang } from "@/lib/i18n";

const PIN_LENGTH = 4;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

const keyBase =
  "flex h-14 w-16 items-center justify-center rounded-2xl transition active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-40 sm:h-16 sm:w-20";

export default function PinPad({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const { t } = useLang();

  const press = (key: string) => {
    if (disabled) return;
    if (key === "back") {
      onChange(value.slice(0, -1));
      return;
    }
    if (value.length >= PIN_LENGTH) return;
    onChange(value + key);
  };

  // Physical keyboard: digits and Backspace work when focus is not in a text field.
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    if (disabled) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pressRef.current(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        pressRef.current("back");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [disabled]);

  return (
    <div className="flex flex-col items-center gap-6">
      <div
        role="status"
        aria-label={t("pin.status", { n: value.length, total: PIN_LENGTH })}
        className="flex items-center gap-3"
      >
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`h-3.5 w-3.5 rounded-full transition ${
              i < value.length ? "scale-110 bg-brand-500" : "ring-2 ring-inset ring-slate-300"
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {KEYS.map((key, i) => {
          if (key === "") return <div key={`empty-${i}`} aria-hidden="true" />;
          if (key === "back") {
            return (
              <button
                key={key}
                type="button"
                onClick={() => press(key)}
                disabled={disabled || value.length === 0}
                aria-label={t("pin.back")}
                className={`${keyBase} text-ink/70 hover:bg-slate-100`}
              >
                <Delete className="h-6 w-6" aria-hidden="true" />
              </button>
            );
          }
          return (
            <button
              key={key}
              type="button"
              onClick={() => press(key)}
              disabled={disabled}
              aria-label={t("pin.digit", { d: key })}
              className={`${keyBase} border border-slate-200 bg-white text-2xl font-semibold tabular-nums text-ink hover:border-brand-200 hover:bg-brand-50`}
            >
              {key}
            </button>
          );
        })}
      </div>
    </div>
  );
}
