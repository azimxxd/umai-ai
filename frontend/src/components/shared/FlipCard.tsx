"use client";

import { useRef, useState } from "react";
import type { Flashcard } from "@/lib/api";
import { recordFlip } from "@/lib/profile";

export default function FlipCard({
  card,
  index,
}: {
  card: Flashcard;
  index: number;
}) {
  const [flipped, setFlipped] = useState(false);
  const countedRef = useRef(false);
  return (
    <button
      type="button"
      aria-pressed={flipped}
      aria-label={`Карточка ${index + 1}: ${flipped ? "ответ" : "вопрос"}. Нажмите, чтобы перевернуть.`}
      onClick={() => {
        if (!countedRef.current) {
          countedRef.current = true;
          recordFlip();
        }
        setFlipped((f) => !f);
      }}
      className={`flip-card h-48 w-full text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
        flipped ? "flipped" : ""
      }`}
    >
      <div className="flip-card-inner relative h-full w-full">
        <div className="flip-card-face absolute inset-0 flex flex-col justify-between rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-5 shadow-clay">
          <p className="text-xs font-extrabold uppercase tracking-widest text-white/90">
            Вопрос
          </p>
          <p className="text-lg font-extrabold leading-snug text-white">
            {card.question}
          </p>
          <p className="text-xs font-bold text-white/90">
            Нажми, чтобы увидеть ответ
          </p>
        </div>
        <div className="flip-card-face flip-card-back absolute inset-0 flex flex-col justify-between rounded-blob bg-gradient-to-br from-sunny-400 to-sunny-500 p-5 shadow-clay-sunny">
          <p className="text-xs font-extrabold uppercase tracking-widest text-ink-fixed/60">
            Ответ
          </p>
          <p className="text-lg font-extrabold leading-snug text-ink-fixed">
            {card.answer}
          </p>
          <p className="text-xs font-bold text-ink-fixed/60">Нажми, чтобы вернуться</p>
        </div>
      </div>
    </button>
  );
}
