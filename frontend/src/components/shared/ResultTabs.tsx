"use client";

import { useEffect, useState } from "react";
import { BookOpen, Dumbbell, Headphones, Layers, Sparkles } from "lucide-react";
import type { AdaptationResponse } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import FlipCard from "@/components/shared/FlipCard";
import ReadingMode from "@/components/shared/ReadingMode";
import WordDrill from "@/components/shared/WordDrill";

type ResultView = "text" | "dictionary" | "cards" | "drill";

// Pastel gradients cycled across dictionary cards (KidZo categories vibe)
// text-ink-fixed (not text-ink / text-brand-700): these pastel gradients
// keep their light colors in dark theme, so the label must stay a fixed
// dark ink rather than flipping light with the rest of the app chrome.
const TERM_CARD_STYLES = [
  "from-brand-100 to-brand-200 text-ink-fixed",
  "from-sunny-100 to-sunny-400 text-ink-fixed",
  "from-mint-100 to-mint-400/40 text-ink-fixed",
  "from-sky-100 to-sky-400/40 text-ink-fixed",
];

export default function ResultTabs({
  result,
  dictionaryGridClass = "grid gap-4 sm:grid-cols-2",
  cardsGridClass = "grid gap-4 sm:grid-cols-2",
}: {
  result: AdaptationResponse;
  dictionaryGridClass?: string;
  cardsGridClass?: string;
}) {
  const [activeView, setActiveView] = useState<ResultView>("text");
  const [readingOpen, setReadingOpen] = useState(false);
  const [readingStartInSpeak, setReadingStartInSpeak] = useState(false);
  const { t } = useLang();

  useEffect(() => {
    setActiveView("text");
    setReadingOpen(false);
    setReadingStartInSpeak(false);
  }, [result.id]);

  function openReading(startInSpeak = false) {
    setReadingStartInSpeak(startInSpeak);
    setReadingOpen(true);
  }

  return (
    <div className="flex flex-1 flex-col animate-fade-in">
      <div className="flex-1 overflow-y-auto px-6 py-6">
        {activeView === "text" && (
          <div className="mx-auto max-w-prose">
            <button
              type="button"
              onClick={() => openReading(false)}
              className="mb-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 py-4 text-lg font-extrabold text-white shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <Headphones className="h-5 w-5" aria-hidden="true" />
              {t("result.textListen")}
            </button>

            {result.simplified_text.split(/\n+/).map((para, i) => (
              <p key={i} className="mb-5 text-read-base font-semibold text-ink/90">
                {para}
              </p>
            ))}

            <div
              aria-label={t("result.sections.aria")}
              className="mt-8 grid gap-3 sm:grid-cols-3"
            >
              <button
                type="button"
                onClick={() => setActiveView("drill")}
                className="flex min-h-20 items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-5 py-4 text-lg font-extrabold text-white shadow-clay transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Dumbbell className="h-6 w-6" aria-hidden="true" />
                {t("result.training")}
              </button>
              <button
                type="button"
                onClick={() => setActiveView("dictionary")}
                className="flex min-h-20 items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-sunny-400 to-sunny-500 px-5 py-4 text-lg font-extrabold text-ink-fixed shadow-clay-sunny transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Sparkles className="h-6 w-6" aria-hidden="true" />
                {t("result.dictionary")}
              </button>
              <button
                type="button"
                onClick={() => setActiveView("cards")}
                className="flex min-h-20 items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 py-4 text-lg font-extrabold text-white shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Layers className="h-6 w-6" aria-hidden="true" />
                {t("result.cards")}
              </button>
            </div>
          </div>
        )}

        {activeView === "drill" && (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => setActiveView("text")}
              className="inline-flex w-fit items-center gap-2 rounded-2xl bg-brand-50 px-4 py-2.5 text-sm font-extrabold text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {t("result.backToText")}
            </button>
            <WordDrill
              adaptationId={result.id}
              text={result.simplified_text}
              language={result.language}
              onStartReading={() => openReading(true)}
            />
          </div>
        )}

        {activeView === "dictionary" && (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => setActiveView("text")}
              className="inline-flex w-fit items-center gap-2 rounded-2xl bg-brand-50 px-4 py-2.5 text-sm font-extrabold text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {t("result.backToText")}
            </button>
            <div className={dictionaryGridClass}>
              {result.key_terms.map((kt, i) => (
                <div
                  key={kt.term}
                  className={`rounded-blob bg-gradient-to-br p-5 shadow-clay-soft ${
                    TERM_CARD_STYLES[i % TERM_CARD_STYLES.length]
                  }`}
                >
                  <p className="mb-1 text-lg font-extrabold">{kt.term}</p>
                  <p className="font-semibold leading-relaxed text-ink/70">
                    {kt.explanation}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeView === "cards" && (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => setActiveView("text")}
              className="inline-flex w-fit items-center gap-2 rounded-2xl bg-brand-50 px-4 py-2.5 text-sm font-extrabold text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {t("result.backToText")}
            </button>
            <div className={cardsGridClass}>
              {result.flashcards.map((card, i) => (
                <FlipCard key={i} card={card} index={i} />
              ))}
            </div>
          </div>
        )}
      </div>

      <ReadingMode
        open={readingOpen}
        onClose={() => setReadingOpen(false)}
        text={result.simplified_text}
        language={result.language}
        audioUrl={result.audio_url || undefined}
        timings={result.timings}
        adaptationId={result.id}
        startInSpeak={readingStartInSpeak}
      />
    </div>
  );
}
