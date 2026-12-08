"use client";

/**
 * TileSelectGrid — a responsive grid of selectable option tiles. Each tile
 * renders a PictureCard (SVG picture or word-card fallback). Supports single
 * and multi select; the selected state is visually explicit (coral ring +
 * fill). Tiles are child-sized touch targets (>= 56px).
 */

import { Check, Volume2 } from "@/components/icons";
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
          <div key={item.id} className="relative">
            <button
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggle(item.id)}
              className={`relative flex min-h-[56px] w-full items-center justify-center rounded-blob p-3 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 ${
                isSelected
                  ? "bg-coral-50 ring-4 ring-coral-400"
                  : "bg-white shadow-clay-soft hover:scale-[1.02]"
              }`}
            >
              <PictureCard word={item.word} size={size} showLabel />
              {isSelected && (
                <span
                  className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-coral-500 text-white shadow-clay-coral"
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
                aria-label={item.word}
                className="absolute bottom-1 right-1 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-coral-500 shadow-clay-soft transition hover:bg-coral-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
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
