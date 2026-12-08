"use client";

/**
 * TileSelectGrid — a responsive grid of selectable option tiles. Each tile
 * renders a PictureCard (SVG picture or word-card fallback). Supports single
 * and multi select; the selected state is visually explicit (brand border and checkmark). Tiles are child-sized touch targets (>= 56px).
 */

import { Check, Volume2 } from "@/components/icons";
import { useLang } from "@/lib/i18n";
import PictureCard from "./PictureCard";

export interface TileItem {
  id: string;
  word: string;
}

export interface TileSelectGridProps<T extends TileItem> {
  items: T[];
  /** Currently-selected ids. */
  selected: string[];
  mode?: "single" | "multi";
  onChange: (selectedIds: string[]) => void;
  /** Optional speaker callback forwarded to each PictureCard. */
  onSpeak?: (word: string) => void;
  size?: "sm" | "md" | "lg";
  /** Group aria-label for the tile list. */
  ariaLabel?: string;
}

export default function TileSelectGrid<T extends TileItem>({
  items,
  selected,
  mode = "single",
  onChange,
  onSpeak,
  size = "md",
  ariaLabel,
}: TileSelectGridProps<T>) {
  const { t } = useLang();

  function toggle(id: string) {
    if (mode === "single") {
      onChange(selected[0] === id ? [] : [id]);
      return;
    }
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : [...selected, id],
    );
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="grid grid-cols-2 gap-3 sm:grid-cols-3"
    >
      {items.map((item) => {
        const isSelected = selected.includes(item.id);
        return (
          <div key={item.id} className="flex min-w-0 flex-col items-center gap-2">
            <button
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggle(item.id)}
              className={`relative flex min-h-12 w-full flex-1 items-center justify-center rounded-2xl border p-2 motion-safe:transition-transform motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                isSelected
                  ? "border-brand-500 bg-brand-50 hover:bg-brand-100"
                  : "border-brand-200 bg-white hover:bg-brand-50"
              }`}
            >
              <PictureCard word={item.word} size={size} showLabel />
              {isSelected && (
                <span
                  className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-white"
                  aria-hidden="true"
                >
                  <Check className="h-4 w-4" />
                </span>
              )}
            </button>
            {onSpeak && (
              <button
                type="button"
                onClick={() => onSpeak(item.word)}
                aria-label={`${t("voice.listen")} «${item.word}»`}
                className="grid h-12 w-12 place-items-center rounded-xl bg-sky-50 text-ink motion-safe:transition-transform hover:bg-sky-100 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Volume2 className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
