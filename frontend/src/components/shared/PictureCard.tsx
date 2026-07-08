"use client";

/**
 * PictureCard — one word rendered as its SVG picture (from the picture
 * registry) or, when no `file` is registered, a large word-card fallback.
 * Optional speaker button plays the word via TTS.
 *
 * Registry contract (data/speech/pictures.ts):
 *   pictureFor(word): PictureEntry | undefined; entry.file may be absent.
 */

import { Volume2 } from "lucide-react";
import { pictureFor } from "@/data/speech/pictures";

export interface PictureCardProps {
  word: string;
  /** When provided, shows a speaker button that calls this with `word`. */
  onSpeak?: (word: string) => void;
  /** Visual scale. Default "md". */
  size?: "sm" | "md" | "lg";
  /** Optional label under the picture (kept off by default to reduce noise). */
  showLabel?: boolean;
}

const BOX_SIZE: Record<NonNullable<PictureCardProps["size"]>, string> = {
  sm: "h-20 w-20",
  md: "h-28 w-28",
  lg: "h-36 w-36",
};

const WORD_SIZE: Record<NonNullable<PictureCardProps["size"]>, string> = {
  sm: "text-xl",
  md: "text-2xl",
  lg: "text-3xl",
};

export default function PictureCard({
  word,
  onSpeak,
  size = "md",
  showLabel = false,
}: PictureCardProps) {
  const entry = pictureFor(word);
  const hasImage = Boolean(entry?.file);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={`relative flex ${BOX_SIZE[size]} items-center justify-center overflow-hidden rounded-blob bg-gradient-to-br from-coral-50 to-white shadow-clay-soft`}
      >
        {hasImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={entry!.file}
            alt={word}
            className="h-full w-full object-contain p-2"
            draggable={false}
          />
        ) : (
          <span className={`px-2 text-center font-black leading-tight text-ink ${WORD_SIZE[size]}`}>
            {word}
          </span>
        )}

        {onSpeak && (
          <button
            type="button"
            onClick={() => onSpeak(word)}
            aria-label={word}
            className="absolute bottom-1 right-1 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-coral-600 shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
          >
            <Volume2 className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {showLabel && hasImage && (
        <span className={`text-center font-extrabold text-ink ${WORD_SIZE[size]}`}>
          {word}
        </span>
      )}
    </div>
  );
}
