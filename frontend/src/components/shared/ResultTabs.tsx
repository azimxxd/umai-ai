"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  Dumbbell,
  Eye,
  Headphones,
  Layers,
  Lightbulb,
  Sparkles,
} from "lucide-react";
import type { AdaptationResponse, Question, QuestionType } from "@/lib/api";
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

// Badge color per v2 question type (result.q.type.*), same bg-*-100/text-*-500
// chip convention as DesktopWorkspace's langChip.
const QUESTION_TYPE_STYLES: Record<QuestionType, string> = {
  fact: "bg-sky-100 text-sky-500",
  sequence: "bg-brand-100 text-brand-500",
  cause: "bg-coral-100 text-coral-500",
  vocab: "bg-sunny-100 text-sunny-500",
  inference: "bg-mint-100 text-mint-500",
  find_evidence: "bg-slate-100 text-slate-600",
};

/** One v2 comprehension question in the "cards" tab (result.questions).
 * Local reveal/answer state only — nothing persisted. Caller falls back to
 * legacy FlipCard flashcards when result.questions is absent/empty. */
function QuestionCard({ question }: { question: Question }) {
  const { t } = useLang();
  const [choice, setChoice] = useState<string | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [answerOpen, setAnswerOpen] = useState(false);

  const isCorrectChoice = choice !== null && choice === question.answer;

  return (
    <div className="rounded-2xl bg-white p-5 shadow-clay-soft">
      <span
        className={`inline-block rounded-full px-3 py-1 text-xs font-black tracking-wide ${QUESTION_TYPE_STYLES[question.type]}`}
      >
        {t(`result.q.type.${question.type}`)}
      </span>
      <p className="mt-3 text-lg font-extrabold leading-snug text-ink">
        {question.question}
      </p>

      {question.options && question.options.length > 0 && (
        <div className="mt-4 flex flex-col gap-2">
          {question.options.map((option) => {
            const isChosen = choice === option;
            let stateClass =
              "bg-slate-50 text-ink/80 hover:bg-brand-50 focus-visible:ring-4 focus-visible:ring-brand-300";
            if (isChosen) {
              stateClass =
                option === question.answer
                  ? "qcard-pulse-correct bg-mint-100 text-ink ring-2 ring-mint-500"
                  : "qcard-shake bg-coral-50 text-ink ring-2 ring-coral-400";
            }
            return (
              <button
                key={option}
                type="button"
                onClick={() => setChoice(option)}
                className={`rounded-2xl px-4 py-3 text-left text-base font-bold leading-snug shadow-clay-soft transition focus:outline-none ${stateClass}`}
              >
                {option}
              </button>
            );
          })}
          {choice !== null && (
            <p
              className={`text-sm font-extrabold ${
                isCorrectChoice ? "text-mint-600" : "text-coral-500"
              }`}
            >
              {isCorrectChoice ? t("result.q.correct") : t("result.q.tryAgain")}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {question.hint && (
          <button
            type="button"
            onClick={() => setHintOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sunny-100 px-3 py-2 text-xs font-extrabold text-ink/70 transition hover:bg-sunny-300/60 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            {t("result.q.showHint")}
          </button>
        )}
        <button
          type="button"
          onClick={() => setAnswerOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-xs font-extrabold text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          {t("result.q.showAnswer")}
        </button>
      </div>

      {hintOpen && question.hint && (
        <p className="mt-3 rounded-xl bg-sunny-100 p-3 text-sm font-semibold text-ink/70">
          {question.hint}
        </p>
      )}

      {answerOpen && (
        <div className="mt-3 rounded-xl bg-mint-50 p-3">
          <p className="text-sm font-extrabold text-ink">{question.answer}</p>
          {question.evidence && (
            <p className="mt-2 text-sm italic leading-relaxed text-ink/60">
              <span className="font-bold not-italic">{t("result.q.evidence")}:</span>{" "}
              «{question.evidence}»
            </p>
          )}
        </div>
      )}

      <style jsx>{`
        .qcard-shake {
          animation: qcard-shake-kf 420ms ease-in-out;
        }
        @keyframes qcard-shake-kf {
          0%,
          100% {
            transform: translateX(0);
          }
          20% {
            transform: translateX(-8px);
          }
          40% {
            transform: translateX(8px);
          }
          60% {
            transform: translateX(-6px);
          }
          80% {
            transform: translateX(6px);
          }
        }
        .qcard-pulse-correct {
          animation: qcard-pulse-kf 420ms ease-in-out;
        }
        @keyframes qcard-pulse-kf {
          0% {
            transform: scale(1);
          }
          40% {
            transform: scale(1.04);
          }
          100% {
            transform: scale(1);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .qcard-shake,
          .qcard-pulse-correct {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}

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
  // v2 (additive): easy/very_easy simplification tiers, absent on pre-v2
  // history entries — passed through to ReadingMode for its level switcher.
  const levels = result.levels;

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
        {result.quality_status && result.quality_status !== "ready" && (
          <p role="status" className="mb-5 rounded-2xl bg-sunny-100 p-4 text-sm font-semibold text-ink">
            {t(result.quality_status === "source_only" ? "quality.sourceOnly" : "quality.review")}
          </p>
        )}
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

            {result.corrected_source && result.corrected_source.trim() !== "" && (
              <details className="group mt-6 rounded-2xl bg-slate-50 p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-extrabold text-ink/60 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 [&::-webkit-details-marker]:hidden">
                  <span>{t("result.source.title")}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2 text-xs font-semibold text-ink/50">
                  {t("result.source.hint")}
                </p>
                <div className="mt-3 border-t border-ink/10 pt-3">
                  {result.corrected_source.split(/\n+/).map((para, i) => (
                    <p
                      key={i}
                      className="mb-3 text-sm font-medium leading-relaxed text-ink/60 last:mb-0"
                    >
                      {para}
                    </p>
                  ))}
                </div>
              </details>
            )}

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
              keyTerms={result.key_terms}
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
                  {kt.context_sentence && (
                    <p className="mt-2 text-sm italic leading-relaxed text-ink/60">
                      «{kt.context_sentence}»
                    </p>
                  )}
                  {kt.example && (
                    <p className="mt-2 text-sm font-semibold text-ink/70">
                      <span className="font-extrabold">{t("result.term.example")}:</span>{" "}
                      {kt.example}
                    </p>
                  )}
                  {kt.base_form && (
                    <p className="mt-2 text-xs font-bold text-ink/50">
                      {t("result.term.base")}: {kt.base_form}
                    </p>
                  )}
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
            {result.questions && result.questions.length > 0 ? (
              <div className="flex flex-col gap-4">
                <p className="text-sm font-black uppercase tracking-wide text-ink/60">
                  {t("result.q.title")}
                </p>
                {result.questions.map((q, i) => (
                  <QuestionCard key={i} question={q} />
                ))}
              </div>
            ) : (
              <div className={cardsGridClass}>
                {result.flashcards.map((card, i) => (
                  <FlipCard key={i} card={card} index={i} />
                ))}
              </div>
            )}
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
        levels={levels}
      />
    </div>
  );
}
