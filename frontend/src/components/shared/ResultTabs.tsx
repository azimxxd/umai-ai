"use client";

import { useEffect, useState } from "react";
import { BookOpen, Headphones, Layers, Sparkles } from "lucide-react";
import type { AdaptationResponse } from "@/lib/api";
import FlipCard from "@/components/shared/FlipCard";
import ReadingMode from "@/components/shared/ReadingMode";

type TabId = "text" | "dictionary" | "cards";

const TABS: {
  id: TabId;
  label: string;
  icon: typeof BookOpen;
  activeClass: string;
}[] = [
  {
    id: "text",
    label: "Упрощенный текст",
    icon: BookOpen,
    activeClass: "bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay",
  },
  {
    id: "dictionary",
    label: "Словарь",
    icon: Sparkles,
    activeClass: "bg-gradient-to-r from-sunny-300 to-sunny-500 text-ink shadow-clay-sunny",
  },
  {
    id: "cards",
    label: "Карточки",
    icon: Layers,
    activeClass: "bg-gradient-to-r from-mint-400 to-sky-500 text-white shadow-clay-soft",
  },
];

// Pastel gradients cycled across dictionary cards (KidZo categories vibe)
const TERM_CARD_STYLES = [
  "from-brand-100 to-brand-200 text-brand-700",
  "from-sunny-100 to-sunny-300 text-ink",
  "from-mint-100 to-mint-400/40 text-ink",
  "from-sky-100 to-sky-400/40 text-ink",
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
  const [activeTab, setActiveTab] = useState<TabId>("text");
  const [readingOpen, setReadingOpen] = useState(false);

  useEffect(() => {
    setActiveTab("text");
    setReadingOpen(false);
  }, [result.id]);

  return (
    <div className="flex flex-1 flex-col animate-fade-in">
      <div
        role="tablist"
        aria-label="Разделы результата"
        className="flex flex-wrap gap-2 p-4"
      >
        {TABS.map(({ id, label, icon: Icon, activeClass }) => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={activeTab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
              activeTab === id
                ? activeClass
                : "bg-slate-100 text-ink/50 hover:bg-slate-200 hover:text-ink/80"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-6">
        {activeTab === "text" && (
          <div
            role="tabpanel"
            id="panel-text"
            aria-labelledby="tab-text"
            className="mx-auto max-w-prose"
          >
            <button
              type="button"
              onClick={() => setReadingOpen(true)}
              className="mb-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 py-4 text-lg font-extrabold text-white shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <Headphones className="h-5 w-5" aria-hidden="true" />
              Читать вслух
            </button>
            {result.simplified_text.split(/\n+/).map((para, i) => (
              <p
                key={i}
                className="mb-5 text-read-base font-semibold text-ink/90"
              >
                {para}
              </p>
            ))}
          </div>
        )}

        {activeTab === "dictionary" && (
          <div
            role="tabpanel"
            id="panel-dictionary"
            aria-labelledby="tab-dictionary"
            className={dictionaryGridClass}
          >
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
        )}

        {activeTab === "cards" && (
          <div
            role="tabpanel"
            id="panel-cards"
            aria-labelledby="tab-cards"
            className={cardsGridClass}
          >
            {result.flashcards.map((card, i) => (
              <FlipCard key={i} card={card} index={i} />
            ))}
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
      />
    </div>
  );
}
