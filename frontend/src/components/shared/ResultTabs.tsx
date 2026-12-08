"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  Headphones,
  Lightbulb,
  RotateCcw,
  Star,
} from "@/components/icons";
import type { AdaptationResponse, Question, QuestionType } from "@/lib/api";
import { recordActivity } from "@/lib/activity";
import { isAuthed } from "@/lib/auth";
import { postLessonCompletion } from "@/lib/authApi";
import { useLang } from "@/lib/i18n";
import {
  getLessonProgress,
  saveLessonProgress,
  type LessonProgress,
} from "@/lib/lessonProgress";
import Celebration from "@/components/shared/Celebration";
import FlipCard from "@/components/shared/FlipCard";
import ReadingMode from "@/components/shared/ReadingMode";
import WordDrill from "@/components/shared/WordDrill";

type PrimaryStep = "read" | "drill" | "questions";
type LessonStep = PrimaryStep | "done";

const QUESTION_TYPE_STYLES: Record<QuestionType, string> = {
  fact: "bg-sky-100 text-sky-500",
  sequence: "bg-brand-100 text-brand-500",
  cause: "bg-coral-100 text-coral-500",
  vocab: "bg-sunny-100 text-sunny-500",
  inference: "bg-mint-100 text-mint-500",
  find_evidence: "bg-slate-100 text-slate-600",
};

function QuestionCard({
  question,
  choice,
  onChoose,
  onReveal,
}: {
  question: Question;
  choice: string | null;
  onChoose: (option: string) => void;
  onReveal?: () => void;
}) {
  const { t } = useLang();
  const [hintOpen, setHintOpen] = useState(false);
  const [answerOpen, setAnswerOpen] = useState(false);

  const isCorrectChoice = choice !== null && choice === question.answer;

  return (
    <div className="rounded-2xl bg-white p-6 shadow-clay-soft">
      <span
        className={`inline-block rounded-full px-3 py-1 text-xs font-bold tracking-wide ${QUESTION_TYPE_STYLES[question.type]}`}
      >
        {t(`result.q.type.${question.type}`)}
      </span>
      <p className="mt-3 text-lg font-bold text-ink">{question.question}</p>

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
                onClick={() => onChoose(option)}
                className={`rounded-2xl px-4 py-3 text-left text-base font-bold shadow-clay-soft transition focus:outline-none ${stateClass}`}
              >
                {option}
              </button>
            );
          })}
          {choice !== null && (
            <p
              className={`text-sm font-bold ${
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
            className="inline-flex items-center gap-2 rounded-xl bg-sunny-100 px-3 py-2 text-xs font-bold text-ink/70 transition hover:bg-sunny-300/60 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            {t("result.q.showHint")}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            const next = !answerOpen;
            setAnswerOpen(next);
            if (next) onReveal?.();
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-xs font-bold text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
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
          <p className="text-sm font-bold text-ink">{question.answer}</p>
          {question.evidence && (
            <p className="mt-2 text-sm text-ink/60">
              <span className="font-bold not-italic">{t("result.q.evidence")}:</span>{" "}
              «{question.evidence}»
            </p>
          )}
        </div>
      )}

      <style jsx>{`
        .qcard-shake {
          animation: qcard-shake-kf 420ms;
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
          animation: qcard-pulse-kf 420ms;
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
  cardsGridClass = "grid gap-4 sm:grid-cols-2",
  onRetry,
}: {
  result: AdaptationResponse;
  cardsGridClass?: string;
  /** Rebuild the lesson from the same text when the AI was unavailable. */
  onRetry?: () => void;
}) {
  const { t } = useLang();
  const [activeStep, setActiveStep] = useState<LessonStep>("read");
  const [readingOpen, setReadingOpen] = useState(false);
  const [readingStartInSpeak, setReadingStartInSpeak] = useState(false);
  const [progress, setProgress] = useState<LessonProgress | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [revealedOpen, setRevealedOpen] = useState<Record<number, boolean>>({});
  const [drillFinished, setDrillFinished] = useState(false);
  const levels = result.levels;

  const hasDrill = result.quality_status !== "source_only";
  const hasQuestions =
    (result.questions?.length ?? 0) > 0 || result.flashcards.length > 0;

  const steps = useMemo<PrimaryStep[]>(() => {
    const list: PrimaryStep[] = ["read"];
    if (hasDrill) list.push("drill");
    if (hasQuestions) list.push("questions");
    return list;
  }, [hasDrill, hasQuestions]);

  useEffect(() => {
    setActiveStep("read");
    setReadingOpen(false);
    setReadingStartInSpeak(false);
    setDrillFinished(false);
    setRevealedOpen({});
    const saved = getLessonProgress(result.id);
    setProgress(saved);
    setAnswers(saved?.answers ?? {});
  }, [result.id]);

  const mcqIndices = useMemo(() => {
    if (!result.questions?.length) return [] as number[];
    return result.questions.reduce<number[]>((acc, q, idx) => {
      if (q.options && q.options.length > 0) acc.push(idx);
      return acc;
    }, []);
  }, [result.questions]);

  const answeredMcqCount = mcqIndices.filter(
    (idx) => typeof answers[idx] === "string",
  ).length;
  const correctMcqCount = mcqIndices.filter(
    (idx) => answers[idx] === result.questions?.[idx]?.answer,
  ).length;

  const totalQuestionCount = result.questions?.length ?? 0;
  const completedQuestionCount = useMemo(() => {
    if (!result.questions?.length) return 0;
    return result.questions.reduce((acc, q, idx) => {
      const isMcq = Boolean(q.options && q.options.length > 0);
      if (isMcq ? typeof answers[idx] === "string" : Boolean(revealedOpen[idx])) {
        return acc + 1;
      }
      return acc;
    }, 0);
  }, [answers, result.questions, revealedOpen]);
  const doneStars = useMemo(() => {
    const total = progress?.totalCount ?? mcqIndices.length;
    const correct = progress?.correctCount ?? correctMcqCount;
    if (total <= 0) return 3;
    const ratio = correct / total;
    if (ratio >= 0.85) return 3;
    if (ratio >= 0.5) return 2;
    return 1;
  }, [progress?.totalCount, progress?.correctCount, mcqIndices.length, correctMcqCount]);

  function openReading(startInSpeak = false) {
    setReadingStartInSpeak(startInSpeak);
    setReadingOpen(true);
  }

  function handleCloseReading() {
    setReadingOpen(false);
    const next = saveLessonProgress(result.id, { readDone: true });
    setProgress(next);
  }

  function markDrillDone() {
    const next = saveLessonProgress(result.id, { drillDone: true });
    setProgress(next);
  }

  function finishLesson() {
    const totalCount = mcqIndices.length;
    const correctCount = correctMcqCount;
    const next = saveLessonProgress(result.id, {
      readDone: true,
      answers,
      correctCount,
      totalCount,
      completedAt: new Date().toISOString(),
    });
    setProgress(next);

    if (totalCount > 0) {
      const ratio = correctCount / totalCount;
      const stars = ratio >= 0.85 ? 3 : ratio >= 0.5 ? 2 : 1;
      recordActivity("quiz", { stars });
    } else {
      recordActivity("practice");
    }

    if (isAuthed()) {
      const firstLine =
        result.simplified_text
          .split(/\n+/)
          .map((line) => line.trim())
          .find(Boolean) ?? t("workspace.result.title");
      void postLessonCompletion({
        adaptation_id: result.id,
        title: firstLine.slice(0, 120),
        language: result.language === "kk" ? "kk" : "ru",
        correct_count: correctCount,
        total_count: totalCount,
      }).catch(() => {});
    }

    setActiveStep("done");
  }

  function goNextFrom(step: PrimaryStep) {
    if (step === "read") {
      const next = saveLessonProgress(result.id, { readDone: true });
      setProgress(next);
    } else if (step === "drill") {
      markDrillDone();
    }
    const idx = steps.indexOf(step);
    if (idx >= 0 && idx + 1 < steps.length) {
      setActiveStep(steps[idx + 1]);
    } else {
      finishLesson();
    }
  }

  function handleChooseOption(qIdx: number, option: string) {
    const nextAnswers = { ...answers, [qIdx]: option };
    setAnswers(nextAnswers);
    const next = saveLessonProgress(result.id, { answers: nextAnswers });
    setProgress(next);
  }

  function isStepDone(step: PrimaryStep): boolean {
    if (step === "read") return Boolean(progress?.readDone || progress?.completedAt);
    if (step === "drill") return Boolean(progress?.drillDone || progress?.completedAt);
    if (step === "questions") return Boolean(progress?.completedAt);
    return false;
  }

  function stepLabel(step: PrimaryStep): string {
    if (step === "read") return t("result.step.read");
    if (step === "drill") return t("result.step.drill");
    return t("result.step.questions");
  }

  const nextFromRead = steps[1] ?? null;

  return (
    <div className="flex flex-1 flex-col animate-fade-in">
      <div className="flex-1 overflow-y-auto px-6 py-6 print:hidden">
        {result.quality_status && result.quality_status !== "ready" && (
          <div
            role="status"
            className="mb-6 flex flex-col gap-3 rounded-2xl bg-sunny-100 p-4 text-sm font-semibold text-ink"
          >
            <p>
              {t(
                result.quality_status === "source_only"
                  ? "quality.sourceOnly"
                  : "quality.review",
              )}
            </p>
            {onRetry && result.fallback_reason === "provider_unavailable" && (
              <button
                type="button"
                onClick={onRetry}
                className="button-sm min-h-11 w-fit rounded-2xl bg-white px-4 text-brand-700 transition hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                {t("quality.retry")}
              </button>
            )}
          </div>
        )}

        {/* Linear step bar */}
        <nav aria-label={t("result.step.aria")} className="mx-auto mb-6 max-w-prose">
          <ol className="flex flex-wrap gap-2">
            {steps.map((step, idx) => {
              const active = activeStep === step;
              const done = isStepDone(step);
              const chipClass = active
                ? "bg-brand-500 text-white"
                : done
                  ? "bg-mint-100 text-mint-700 hover:bg-mint-100/80"
                  : "border border-slate-200 bg-white text-ink/70 hover:bg-brand-50";

              return (
                <li key={step} className="flex-1 basis-[7.5rem]">
                  <button
                    type="button"
                    aria-current={active ? "step" : undefined}
                    onClick={() => setActiveStep(step)}
                    className={`button-sm flex min-h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl px-3 py-2 transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${chipClass}`}
                  >
                    {done && !active ? (
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <span className="shrink-0">{idx + 1}.</span>
                    )}
                    <span>{stepLabel(step)}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          {progress?.completedAt && activeStep !== "done" && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-mint-50 px-4 py-2 text-mint-700">
              <span className="inline-flex items-center gap-2 body-4">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("result.lesson.doneBadge")}
              </span>
              {(progress.totalCount ?? 0) > 0 && (
                <span className="caption-3">
                  {t("result.lesson.score", {
                    correct: progress.correctCount ?? 0,
                    total: progress.totalCount ?? 0,
                  })}
                </span>
              )}
            </div>
          )}
        </nav>

        {/* Step 1: Read & Listen */}
        {activeStep === "read" && (
          <div className="mx-auto max-w-prose">
            <button
              type="button"
              onClick={() => openReading(false)}
              className="button-lg mb-2 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <Headphones className="h-5 w-5" aria-hidden="true" />
              {t("result.textListen")}
            </button>
            <p className="caption-2 mb-6 text-center text-ink/60">
              {t("result.step.tapWordHint")}
            </p>

            {result.simplified_text.split(/\n+/).map((para, i) => (
              <p key={i} className="mb-6 text-read-base font-medium text-ink">
                {para}
              </p>
            ))}

            {result.corrected_source && result.corrected_source.trim() !== "" && (
              <details className="group mt-6 rounded-2xl bg-paper p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-ink/60 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 [&::-webkit-details-marker]:hidden">
                  <span>{t("result.source.title")}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2 text-xs font-semibold text-ink/50">
                  {t("result.source.hint")}
                </p>
                <div className="mt-3 rounded-lg bg-white p-3">
                  {result.corrected_source.split(/\n+/).map((para, i) => (
                    <p
                      key={i}
                      className="mb-3 text-sm font-medium text-ink/60 last:mb-0"
                    >
                      {para}
                    </p>
                  ))}
                </div>
              </details>
            )}

            <div className="mt-8 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => goNextFrom("read")}
                className="button-lg flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                {nextFromRead === "drill"
                  ? t("result.step.nextDrill")
                  : nextFromRead === "questions"
                    ? t("result.step.nextQuestions")
                    : t("result.step.finish")}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="button-sm flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-ink/75 transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t("result.print")}
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Word Drill */}
        {activeStep === "drill" && (
          <div className="mx-auto flex max-w-prose flex-col gap-5">
            <WordDrill
              adaptationId={result.id}
              text={result.simplified_text}
              language={result.language}
              keyTerms={result.key_terms}
              onStartReading={() => openReading(true)}
              onComplete={() => {
                setDrillFinished(true);
                goNextFrom("drill");
              }}
              completeLabel={
                hasQuestions ? t("result.step.nextQuestions") : t("result.step.finish")
              }
            />
            {!drillFinished && (
              <button
                type="button"
                onClick={() => goNextFrom("drill")}
                className="button-sm mx-auto inline-flex min-h-11 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-2 text-ink/70 transition hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                {hasQuestions ? t("result.step.skipToQuestions") : t("result.step.finish")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Step 3: Comprehension Questions / Flashcards */}
        {activeStep === "questions" && (
          <div className="mx-auto flex max-w-prose flex-col gap-4">
            {result.questions && result.questions.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="body-4 text-ink/60">{t("result.q.title")}</p>
                  {totalQuestionCount > 0 && (
                    <p className="caption-1 text-ink/60">
                      {t("result.q.progress", {
                        answered: completedQuestionCount,
                        total: totalQuestionCount,
                      })}
                    </p>
                  )}
                </div>
                {result.questions.map((q, i) => (
                  <QuestionCard
                    key={`${result.id}-${i}`}
                    question={q}
                    choice={answers[i] ?? null}
                    onChoose={(option) => handleChooseOption(i, option)}
                    onReveal={() =>
                      setRevealedOpen((prev) => (prev[i] ? prev : { ...prev, [i]: true }))
                    }
                  />
                ))}
              </>
            ) : (
              <div className={cardsGridClass}>
                {result.flashcards.map((card, i) => (
                  <FlipCard key={`${result.id}-${i}`} card={card} index={i} />
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={finishLesson}
              className={`button-lg mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-6 py-3 transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                mcqIndices.length === 0 || answeredMcqCount >= mcqIndices.length
                  ? "bg-brand-500 text-white hover:bg-brand-600"
                  : "border border-slate-200 bg-white text-ink hover:bg-brand-50"
              }`}
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              {t("result.step.finish")}
            </button>
          </div>
        )}

        {/* Step 4: Lesson Complete */}
        {activeStep === "done" && (
          <div className="relative mx-auto max-w-prose overflow-hidden rounded-3xl bg-white p-6 text-center shadow-clay-soft sm:p-8">
            <Celebration active />
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-mint-100 text-mint-700">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>

            <div
              className="mt-4 flex justify-center gap-1.5 text-sunny-500"
              role="img"
              aria-label={t("result.stars.aria", { stars: doneStars })}
            >
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  weight={n <= doneStars ? "fill" : "regular"}
                  className={`h-7 w-7 ${n <= doneStars ? "text-sunny-500" : "text-slate-200"}`}
                  aria-hidden="true"
                />
              ))}
            </div>

            <h2 className="heading-5 mt-3 text-ink">{t("result.lesson.doneTitle")}</h2>
            <p className="body-2 mt-2 text-ink/70">
              {(progress?.totalCount ?? 0) > 0
                ? t("result.lesson.score", {
                    correct: progress?.correctCount ?? 0,
                    total: progress?.totalCount ?? 0,
                  })
                : t("result.lesson.doneSimple")}
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => openReading(false)}
                className="button-md flex min-h-12 min-w-[11rem] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-500 px-4 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Headphones className="h-5 w-5 shrink-0" aria-hidden="true" />
                {t("result.lesson.readAgain")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnswers({});
                  setRevealedOpen({});
                  setDrillFinished(false);
                  const next = saveLessonProgress(result.id, { answers: {} });
                  setProgress(next);
                  setActiveStep("read");
                }}
                className="button-md flex min-h-12 min-w-[11rem] flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-ink transition hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <RotateCcw className="h-5 w-5 shrink-0" aria-hidden="true" />
                {t("result.lesson.repeat")}
              </button>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="button-sm mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-ink/75 transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t("result.print")}
            </button>
          </div>
        )}
      </div>

      {/* Print-only A4 dyslexia-friendly worksheet */}
      <section className="umai-print-sheet hidden print:block">
        <header className="mb-6 flex items-baseline justify-between border-b border-slate-300 pb-3">
          <h1 className="text-2xl font-semibold">Umai.AI</h1>
          <span className="text-sm">
            {t(result.language === "kk" ? "workspace.language.kk" : "workspace.language.ru")}
          </span>
        </header>

        <div className="space-y-4 text-lg leading-loose">
          {result.simplified_text.split(/\n+/).map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </div>

        {result.key_terms.length > 0 && (
          <div className="mt-8 border-t border-slate-300 pt-4">
            <h2 className="mb-3 text-lg font-semibold">{t("result.print.terms")}</h2>
            <ul className="space-y-2 text-base">
              {result.key_terms.map((kt) => (
                <li key={kt.term}>
                  <strong>{kt.term}:</strong> {kt.explanation}
                </li>
              ))}
            </ul>
          </div>
        )}

        {(result.questions?.length ?? 0) > 0 && (
          <div className="mt-8 border-t border-slate-300 pt-4">
            <h2 className="mb-4 text-lg font-semibold">{t("result.print.questions")}</h2>
            <ol className="space-y-5 text-base">
              {result.questions!.map((q, i) => (
                <li key={i} className="umai-print-block">
                  <p className="font-semibold">
                    {i + 1}. {q.question}
                  </p>
                  {q.options && q.options.length > 0 ? (
                    <ul className="mt-2 space-y-1 pl-4">
                      {q.options.map((opt) => (
                        <li key={opt}>[ ] {opt}</li>
                      ))}
                    </ul>
                  ) : (
                    <div className="mt-3 space-y-3">
                      <p className="text-xs text-slate-600">{t("result.print.answerLine")}</p>
                      <div className="h-5 border-b border-slate-400" />
                      <div className="h-5 border-b border-slate-400" />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>

      <ReadingMode
        open={readingOpen}
        onClose={handleCloseReading}
        text={result.simplified_text}
        language={result.language}
        audioUrl={result.audio_url || undefined}
        timings={result.timings}
        adaptationId={result.id}
        startInSpeak={readingStartInSpeak}
        levels={levels}
        keyTerms={result.key_terms}
      />
    </div>
  );
}
