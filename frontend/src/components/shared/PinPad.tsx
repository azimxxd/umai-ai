"use client";

import { Delete } from "lucide-react";

const PIN_LENGTH = 4;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

export default function PinPad({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const press = (key: string) => {
    if (disabled) return;
    if (key === "back") {
      onChange(value.slice(0, -1));
      return;
    }
    if (value.length >= PIN_LENGTH) return;
    onChange(value + key);
  };

  return (
    <div className="flex flex-col items-center gap-6">
      {/* 4 dots */}
      <div
        role="status"
        aria-label={`Введено ${value.length} из ${PIN_LENGTH} цифр PIN`}
        className="flex items-center gap-3"
      >
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`h-4 w-4 rounded-full transition ${
              i < value.length
                ? "bg-gradient-to-br from-brand-400 to-brand-600 shadow-clay-soft"
                : "bg-white/40 ring-2 ring-brand-200"
            }`}
          />
        ))}
      </div>

      {/* 3x4 keypad */}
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
                aria-label="Стереть последнюю цифру"
                className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-ink shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-40 disabled:hover:scale-100 sm:h-16 sm:w-16"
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
              aria-label={`Цифра ${key}`}
              className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-xl font-black text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-40 disabled:hover:scale-100 sm:h-16 sm:w-16 sm:text-2xl"
            >
              {key}
            </button>
          );
        })}
      </div>
    </div>
  );
}
