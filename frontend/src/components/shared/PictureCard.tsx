"use client";

import { Volume2 } from "@/components/icons";
import { pictureFor } from "@/data/speech/pictures";
import { useLang } from "@/lib/i18n";

export interface PictureCardProps {
  word: string;
  onSpeak?: (word: string) => void;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}

const SIZES = {
  sm: { box: "max-w-20", word: "heading-6" },
  md: { box: "max-w-24", word: "heading-5" },
  lg: { box: "max-w-32", word: "heading-4" },
} as const;

export default function PictureCard({
  word,
  onSpeak,
  size = "md",
  showLabel = false,
}: PictureCardProps) {
  const { t } = useLang();
  const image = pictureFor(word)?.file;
  const scale = SIZES[size];

  return (
    <div className="flex w-full min-w-0 flex-col items-center gap-2">
      <div className={`grid aspect-square w-full place-items-center rounded-xl bg-brand-50 ${scale.box}`}>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt={showLabel ? "" : word} className="h-full w-full object-contain p-2" draggable={false} />
        ) : (
          <span className={`w-full break-words px-2 text-center text-ink ${scale.word}`}>{word}</span>
        )}
      </div>

      {showLabel && image && <span className="w-full break-words text-center title-3 text-ink">{word}</span>}

      {onSpeak && (
        <button
          type="button"
          onClick={() => onSpeak(word)}
          aria-label={`${t("voice.listen")} «${word}»`}
          className="grid h-12 w-12 place-items-center rounded-xl bg-sky-50 text-ink motion-safe:transition-transform hover:bg-sky-100 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <Volume2 className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
