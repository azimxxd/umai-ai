"use client";

import { useRef, useState } from "react";
import { Repeat } from "@/components/icons";
import type { Flashcard } from "@/lib/api";
import { recordFlip } from "@/lib/profile";
import { useLang } from "@/lib/i18n";

export function FlipCardButton({
  card,
  flipped,
  onFlip,
}: {
  card: Flashcard;
  flipped: boolean;
  onFlip: () => void;
}) {
  const { t } = useLang();
  return (
    <button
      type="button"
      aria-pressed={flipped}
      onClick={onFlip}
      className={`flex min-h-48 w-full flex-col justify-between gap-4 rounded-2xl p-4 text-left motion-safe:transition-transform motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 sm:p-6 ${flipped ? "bg-brand-50 hover:bg-brand-100" : "bg-white hover:bg-brand-50"}`}
    >
      <span className="caption-1 text-brand-700">{flipped ? t("cards.flip.answer") : t("cards.flip.question")}</span>
      <span className="heading-6 block w-full break-words text-ink" aria-live="polite">
        {flipped ? card.answer : card.question}
      </span>
      <span className="flex items-center gap-2 caption-2 text-ink/70">
        <Repeat className="h-4 w-4 shrink-0" />
        {flipped ? t("cards.flip.back") : t("cards.flip.show")}
      </span>
    </button>
  );
}

export default function FlipCard({ card }: { card: Flashcard; index: number }) {
  const [flipped, setFlipped] = useState(false);
  const countedRef = useRef(false);

  function handleFlip() {
    if (!countedRef.current) {
      countedRef.current = true;
      recordFlip();
    }
    setFlipped((value) => !value);
  }

  return <FlipCardButton card={card} flipped={flipped} onFlip={handleFlip} />;
}
