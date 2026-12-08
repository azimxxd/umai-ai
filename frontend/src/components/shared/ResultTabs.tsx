"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Volume2,
  X,
} from "@/components/icons";
import {
  API_URL,
  type AdaptationResponse,
  type KeyTerm,
  type Question,
  type QuestionType,
} from "@/lib/api";
import { recordActivity } from "@/lib/activity";
import { isAuthed } from "@/lib/auth";
import { postLessonCompletion } from "@/lib/authApi";
import { useLang } from "@/lib/i18n";
import {
  getLessonProgress,
  saveLessonProgress,
  type LessonProgress,
} from "@/lib/lessonProgress";
import {
  cleanWordToken,
  findMatchingKeyTerm,
  normalizeDisplayText,
  normalizeQuizOption,
  postWordTTS,
  splitReadableParagraphs,
  splitSyllables,
} from "@/lib/reading";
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

  const normalizedAnswer = normalizeQuizOption(question.answer);
  const isCorrectChoice =
    choice !== null && normalizeQuizOption(choice) === normalizedAnswer;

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
                normalizeQuizOption(option) === normalizedAnswer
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
                isCorrectChoice ? "text-mint-700" : "text-coral-500"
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
  const [tfAnswers, setTfAnswers] = useState<Record<number, boolean>>({});
  const [retellChecked, setRetellChecked] = useState<number[]>([]);
  const [readLevel, setReadLevel] = useState<"easy" | "very_easy">("easy");
  const [selectedTerm, setSelectedTerm] = useState<KeyTerm | null>(null);
  const [playingTerm, setPlayingTerm] = useState<string | null>(null);
  const [drillFinished, setDrillFinished] = useState(false);
  const termAudioRef = useRef<HTMLAudioElement | null>(null);

  const cleanSimplifiedText = useMemo(
    () => normalizeDisplayText(result.simplified_text),
    [result.simplified_text],
  );
  const cleanSourceText = useMemo(
    () => normalizeDisplayText(result.corrected_source ?? ""),
    [result.corrected_source],
  );
  const cleanSummary = useMemo(
    () => normalizeDisplayText(result.summary ?? ""),
    [result.summary],
  );
  const cleanKeyPoints = useMemo(
    () =>
      (result.key_points ?? [])
        .map((pt) => normalizeDisplayText(pt))
        .filter(Boolean),
    [result.key_points],
  );
  const levels = useMemo(() => {
    if (!result.levels) return result.levels;
    return {
      easy: normalizeDisplayText(result.levels.easy),
      very_easy: normalizeDisplayText(result.levels.very_easy),
    };
  }, [result.levels]);
  const hasVeryEasySwitch = Boolean(
    levels?.very_easy && levels.very_easy !== (levels.easy || cleanSimplifiedText),
  );
  const displayedText =
    readLevel === "very_easy" && levels?.very_easy
      ? levels.very_easy
      : levels?.easy || cleanSimplifiedText;
  const readableParagraphs = useMemo(
    () => splitReadableParagraphs(displayedText),
    [displayedText],
  );
  const printParagraphs = useMemo(
    () => splitReadableParagraphs(cleanSimplifiedText),
    [cleanSimplifiedText],
  );
  const sourceParagraphs = useMemo(
    () => splitReadableParagraphs(cleanSourceText),
    [cleanSourceText],
  );
  const trueFalseItems = useMemo(
    () =>
      (result.true_false ?? []).map((item) => ({
        statement: normalizeDisplayText(item.statement),
        is_true: item.is_true,
        explanation: normalizeDisplayText(item.explanation),
      })),
    [result.true_false],
  );
  const printWordCount = useMemo(() => {
    const matches = cleanSimplifiedText.match(/[\p{L}\p{N}]+/gu);
    return matches ? matches.length : 0;
  }, [cleanSimplifiedText]);
  const printReadMinutes = Math.max(1, Math.round(printWordCount / 65));
  const printQuestions = useMemo(() => {
    if (result.questions && result.questions.length > 0) {
      return result.questions.map((q) => ({
        question: normalizeDisplayText(q.question),
        answer: normalizeDisplayText(q.answer),
        type: q.type as QuestionType | null,
        options: q.options?.map((o) => normalizeDisplayText(o)).filter(Boolean) ?? [],
      }));
    }
    return result.flashcards.map((card) => ({
      question: normalizeDisplayText(card.question),
      answer: normalizeDisplayText(card.answer),
      type: null as QuestionType | null,
      options: [] as string[],
    }));
  }, [result.flashcards, result.questions]);

  const hasDrill = result.quality_status !== "source_only";
  const hasQuestions =
    (result.questions?.length ?? 0) > 0 ||
    trueFalseItems.length > 0 ||
    result.flashcards.length > 0;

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
    setReadLevel("easy");
    setSelectedTerm(null);
    const saved = getLessonProgress(result.id);
    setProgress(saved);
    setAnswers(saved?.answers ?? {});
    setTfAnswers(saved?.trueFalseAnswers ?? {});
    setRetellChecked(saved?.retellChecked ?? []);
  }, [result.id]);

  useEffect(() => () => termAudioRef.current?.pause(), []);

  const playTermWord = useCallback(
    async (rawTerm: string) => {
      const cleaned = rawTerm.trim();
      if (!cleaned) return;
      setPlayingTerm(cleaned);
      try {
        const url = await postWordTTS(cleaned, result.language);
        if (url) {
          const audio = termAudioRef.current ?? new Audio();
          termAudioRef.current = audio;
          audio.pause();
          audio.currentTime = 0;
          audio.src = `${API_URL}${url}`;
          audio.onended = () => setPlayingTerm(null);
          audio.onerror = () => setPlayingTerm(null);
          await audio.play();
          return;
        }
      } catch {
        // fallback below
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(cleaned);
          u.lang = result.language === "kk" ? "kk-KZ" : "ru-RU";
          u.rate = 0.8;
          u.onend = () => setPlayingTerm(null);
          u.onerror = () => setPlayingTerm(null);
          window.speechSynthesis.speak(u);
          return;
        } catch {
          // ignore
        }
      }
      setPlayingTerm(null);
    },
    [result.language],
  );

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
  const correctMcqCount = mcqIndices.filter((idx) => {
    const answer = answers[idx];
    const expected = result.questions?.[idx]?.answer ?? "";
    return (
      typeof answer === "string" &&
      normalizeQuizOption(answer) === normalizeQuizOption(expected)
    );
  }).length;
  const answeredTfCount = trueFalseItems.filter(
    (_, idx) => typeof tfAnswers[idx] === "boolean",
  ).length;
  const correctTfCount = trueFalseItems.filter(
    (item, idx) => tfAnswers[idx] === item.is_true,
  ).length;

  const totalInteractiveCount = mcqIndices.length + trueFalseItems.length;
  const answeredInteractiveCount = answeredMcqCount + answeredTfCount;
  const correctInteractiveCount = correctMcqCount + correctTfCount;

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
    const total = progress?.totalCount ?? totalInteractiveCount;
    const correct = progress?.correctCount ?? correctInteractiveCount;
    if (total <= 0) return 3;
    const ratio = correct / total;
    if (ratio >= 0.85) return 3;
    if (ratio >= 0.5) return 2;
    return 1;
  }, [progress?.totalCount, progress?.correctCount, totalInteractiveCount, correctInteractiveCount]);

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
    const totalCount = totalInteractiveCount;
    const correctCount = correctInteractiveCount;
    const next = saveLessonProgress(result.id, {
      readDone: true,
      answers,
      trueFalseAnswers: tfAnswers,
      retellChecked,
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
        cleanSimplifiedText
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

  function handleChooseTrueFalse(tfIdx: number, value: boolean) {
    const nextTf = { ...tfAnswers, [tfIdx]: value };
    setTfAnswers(nextTf);
    const next = saveLessonProgress(result.id, { trueFalseAnswers: nextTf });
    setProgress(next);
  }

  function toggleRetellPoint(pointIdx: number) {
    const nextChecked = retellChecked.includes(pointIdx)
      ? retellChecked.filter((i) => i !== pointIdx)
      : [...retellChecked, pointIdx];
    setRetellChecked(nextChecked);
    const next = saveLessonProgress(result.id, { retellChecked: nextChecked });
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
            <p className="caption-2 mb-5 text-center text-ink/60">
              {t("result.step.tapWordHint")}
            </p>

            {(cleanSummary || cleanKeyPoints.length > 0) && (
              <div className="mb-6 rounded-2xl border border-brand-100 bg-brand-50/70 p-4 sm:p-5">
                {cleanSummary && (
                  <>
                    <p className="caption-3 uppercase tracking-wide text-brand-700">
                      {t("result.summary.title")}
                    </p>
                    <p className="body-2 mt-1.5 text-ink">{cleanSummary}</p>
                  </>
                )}
                {cleanKeyPoints.length > 0 && (
                  <div className={cleanSummary ? "mt-3 border-t border-brand-100 pt-3" : ""}>
                    <p className="caption-3 text-ink/60">{t("result.summary.plan")}</p>
                    <ol className="mt-1.5 space-y-1 text-sm font-medium text-ink/85">
                      {cleanKeyPoints.map((pt, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-brand-700">
                            {i + 1}
                          </span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}

            {hasVeryEasySwitch && (
              <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("result.level.easy")}>
                {(["easy", "very_easy"] as const).map((lvl) => {
                  const active = readLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setReadLevel(lvl);
                        setSelectedTerm(null);
                      }}
                      className={`button-xsm min-h-9 rounded-xl px-3.5 py-1.5 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                        active
                          ? "bg-brand-500 text-white"
                          : "border border-slate-200 bg-white text-ink/70 hover:bg-brand-50"
                      }`}
                    >
                      {t(lvl === "easy" ? "result.level.easy" : "result.level.veryEasy")}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-4">
              {readableParagraphs.map((para, pIdx) => (
                <p key={pIdx} className="text-read-base font-medium leading-relaxed text-ink">
                  {result.key_terms.length === 0
                    ? para
                    : para.split(/(\s+)/).map((token, tIdx) => {
                        if (/^\s+$/.test(token) || token === "") {
                          return <span key={tIdx}>{token}</span>;
                        }
                        const matchedTerm = findMatchingKeyTerm(token, result.key_terms);
                        if (!matchedTerm) return <span key={tIdx}>{token}</span>;
                        const active = selectedTerm?.term === matchedTerm.term;
                        return (
                          <button
                            key={tIdx}
                            type="button"
                            onClick={() =>
                              setSelectedTerm((prev) =>
                                prev?.term === matchedTerm.term ? null : matchedTerm,
                              )
                            }
                            className={`inline rounded-md px-0.5 underline decoration-dotted decoration-2 underline-offset-4 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 ${
                              active
                                ? "bg-brand-100 text-brand-700 decoration-brand-600"
                                : "decoration-brand-400 hover:bg-brand-50"
                            }`}
                          >
                            {token}
                          </button>
                        );
                      })}
                </p>
              ))}
            </div>

            {selectedTerm && (
              <div
                role="region"
                aria-label={selectedTerm.term}
                className="mt-5 rounded-2xl border border-brand-200 bg-white p-4 shadow-clay-soft"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="heading-6 text-ink">{normalizeDisplayText(selectedTerm.term)}</span>
                    {(() => {
                      const clean = cleanWordToken(selectedTerm.term);
                      const syl = clean ? splitSyllables(clean, result.language) : [];
                      return syl.length >= 2 ? (
                        <span className="rounded-lg bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">
                          {syl.join(" · ")}
                        </span>
                      ) : null;
                    })()}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void playTermWord(selectedTerm.term)}
                      aria-label={t("result.drill.listen")}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                    >
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTerm(null)}
                      aria-label={t("result.wordTip.close")}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-ink/60 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <p className="body-2 mt-2 text-ink/85">{normalizeDisplayText(selectedTerm.explanation)}</p>
                {selectedTerm.example && selectedTerm.example !== selectedTerm.explanation && (
                  <p className="caption-1 mt-1.5 text-ink/60">
                    <span className="font-semibold">{t("result.term.example")}:</span>{" "}
                    {normalizeDisplayText(selectedTerm.example)}
                  </p>
                )}
              </div>
            )}

            {sourceParagraphs.length > 0 && (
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
                  {sourceParagraphs.map((para, i) => (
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
            {result.key_terms.length > 0 && (
              <details className="group rounded-2xl border border-slate-200 bg-paper/70 p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 [&::-webkit-details-marker]:hidden">
                  <span>
                    {t("result.glossary.title")} ({result.key_terms.length})
                  </span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-ink/60 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="caption-2 mt-1 text-ink/55">{t("result.glossary.hint")}</p>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {result.key_terms.map((kt) => {
                    const termText = normalizeDisplayText(kt.term);
                    const firstWord = cleanWordToken(termText.split(/\s+/)[0] ?? termText);
                    const syl = firstWord ? splitSyllables(firstWord, result.language) : [];
                    const isPlaying = playingTerm === termText;
                    return (
                      <div key={termText} className="rounded-xl bg-white p-3 shadow-clay-soft">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="body-4 text-ink">{termText}</p>
                            {syl.length >= 2 && (
                              <p className="caption-4 text-brand-700">{syl.join(" · ")}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void playTermWord(termText)}
                            aria-label={t("result.drill.listen")}
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                              isPlaying
                                ? "bg-brand-500 text-white"
                                : "bg-brand-50 text-brand-600 hover:bg-brand-100"
                            }`}
                          >
                            <Volume2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                        <p className="caption-2 mt-1.5 text-ink/75">
                          {normalizeDisplayText(kt.explanation)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </details>
            )}

            <WordDrill
              adaptationId={result.id}
              text={cleanSimplifiedText}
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

        {/* Step 3: Comprehension Questions / True-False / Retell / Flashcards */}
        {activeStep === "questions" && (
          <div className="mx-auto flex max-w-prose flex-col gap-5">
            {trueFalseItems.length > 0 && (
              <section className="space-y-3" aria-label={t("result.tf.title")}>
                <p className="body-4 text-ink/60">{t("result.tf.title")}</p>
                {trueFalseItems.map((item, idx) => {
                  const chosen = tfAnswers[idx];
                  const hasChosen = typeof chosen === "boolean";
                  const isCorrect = hasChosen && chosen === item.is_true;
                  return (
                    <div key={idx} className="rounded-2xl bg-white p-5 shadow-clay-soft">
                      <p className="body-1 text-ink">{item.statement}</p>
                      <div className="mt-3 flex gap-2.5">
                        {([true, false] as const).map((val) => {
                          const selected = hasChosen && chosen === val;
                          let cls =
                            "border border-slate-200 bg-slate-50 text-ink/80 hover:bg-brand-50";
                          if (selected) {
                            cls =
                              val === item.is_true
                                ? "bg-mint-100 text-mint-700 ring-2 ring-mint-500"
                                : "bg-coral-50 text-coral-600 ring-2 ring-coral-400";
                          }
                          return (
                            <button
                              key={String(val)}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => handleChooseTrueFalse(idx, val)}
                              className={`button-sm flex-1 min-h-11 rounded-xl px-4 py-2 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${cls}`}
                            >
                              {t(val ? "result.tf.true" : "result.tf.false")}
                            </button>
                          );
                        })}
                      </div>
                      {hasChosen && (
                        <div
                          className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm ${
                            isCorrect
                              ? "bg-mint-50 text-mint-700"
                              : "bg-sunny-100 text-ink"
                          }`}
                        >
                          <p className="font-bold">
                            {isCorrect ? t("result.tf.right") : t("result.tf.wrong")}
                          </p>
                          <p className="mt-0.5 font-medium text-ink/80">
                            {item.explanation}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            )}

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
            ) : result.flashcards.length > 0 ? (
              <div className={cardsGridClass}>
                {result.flashcards.map((card, i) => (
                  <FlipCard key={`${result.id}-${i}`} card={card} index={i} />
                ))}
              </div>
            ) : null}

            {cleanKeyPoints.length > 0 && (
              <section
                aria-label={t("result.retell.title")}
                className="rounded-2xl border border-brand-100 bg-brand-50/60 p-5"
              >
                <p className="body-4 text-brand-700">{t("result.retell.title")}</p>
                <p className="caption-2 mt-0.5 text-ink/60">{t("result.retell.hint")}</p>
                <ul className="mt-3 space-y-2">
                  {cleanKeyPoints.map((pt, idx) => {
                    const checked = retellChecked.includes(idx);
                    return (
                      <li key={idx}>
                        <button
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleRetellPoint(idx)}
                          className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                            checked
                              ? "bg-mint-100 text-mint-700"
                              : "bg-white text-ink shadow-clay-soft hover:bg-brand-50"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                              checked
                                ? "border-mint-500 bg-mint-500 text-white"
                                : "border-brand-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="h-3.5 w-3.5" />}
                          </span>
                          <span className={checked ? "line-through opacity-80" : ""}>
                            {pt}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <button
              type="button"
              onClick={finishLesson}
              className={`button-lg mt-2 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-6 py-3 transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                totalInteractiveCount === 0 || answeredInteractiveCount >= totalInteractiveCount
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
                  setTfAnswers({});
                  setRetellChecked([]);
                  setRevealedOpen({});
                  setDrillFinished(false);
                  const next = saveLessonProgress(result.id, {
                    answers: {},
                    trueFalseAnswers: {},
                    retellChecked: [],
                  });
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
        {/* Top brand bar & student fill-in row */}
        <header className="umai-print-block mb-6 rounded-xl border border-[#DDD6F3] bg-[#F7F4FC] px-5 py-4">
          <div className="flex items-start justify-between gap-4 border-b border-[#E3DCF5] pb-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="inline-block h-9 w-1.5 rounded-full bg-[#6E56B8]"
              />
              <div>
                <p className="text-[17pt] font-bold leading-tight tracking-tight text-[#1E1B2E]">
                  Umai<span className="text-[#6E56B8]">.AI</span>
                </p>
                <p className="text-[9.5pt] font-medium text-[#524A6E]">
                  {t("result.print.subtitle")}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5 text-[8.5pt] font-semibold">
              <span className="rounded-full border border-[#C9BCEE] bg-white px-2.5 py-0.5 text-[#513B96]">
                {t(result.language === "kk" ? "workspace.language.kk" : "workspace.language.ru")}
              </span>
              {printWordCount > 0 && (
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-slate-600">
                  {t("result.print.wordsCount", { n: printWordCount })} ·{" "}
                  {t("result.print.readTime", { n: printReadMinutes })}
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-[1fr_11rem] gap-6 text-[9.5pt] font-medium text-[#3F3A52]">
            <div className="flex items-end gap-2">
              <span className="shrink-0">{t("result.print.student")}:</span>
              <span className="mb-0.5 flex-1 border-b border-[#9F96BD]" />
            </div>
            <div className="flex items-end gap-2">
              <span className="shrink-0">{t("result.print.date")}:</span>
              <span className="mb-0.5 flex-1 border-b border-[#9F96BD]" />
            </div>
          </div>
        </header>

        {/* Main idea & retell plan box */}
        {(cleanSummary || cleanKeyPoints.length > 0) && (
          <div className="umai-print-block mb-5 rounded-xl border border-[#DDD6F3] bg-white px-4 py-3">
            <p className="text-[9.5pt] font-bold text-[#513B96]">
              {t("result.print.summaryTitle")}
            </p>
            {cleanSummary && (
              <p className="mt-1 text-[9.8pt] font-medium leading-snug text-[#1E1B2E]">
                {cleanSummary}
              </p>
            )}
            {cleanKeyPoints.length > 0 && (
              <ol className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[8.8pt] text-slate-700">
                {cleanKeyPoints.map((pt, i) => (
                  <li key={i}>
                    <span className="font-bold text-[#6E56B8]">{i + 1}.</span> {pt}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {/* Section 1: Reading passage */}
        <div className="mb-6">
          <div className="umai-print-heading mb-2.5">
            <h2 className="text-[12pt] font-bold tracking-tight text-[#1E1B2E]">
              {t("result.print.readTitle")}
            </h2>
            <p className="text-[8.8pt] text-slate-500">
              {t("result.print.readHint")}
            </p>
          </div>
          <div className="umai-print-reading space-y-3.5 rounded-xl border border-[#E6E1DC] border-l-[3.5px] border-l-[#6E56B8] bg-[#FAF8F5] px-5 py-4 text-[#18181B]">
            {printParagraphs.map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>
        </div>

        {/* Section 2: Key vocabulary with syllable breakdown */}
        {result.key_terms.length > 0 && (
          <div className="mb-6">
            <div className="umai-print-heading mb-2.5">
              <h2 className="text-[12pt] font-bold tracking-tight text-[#1E1B2E]">
                {t("result.print.termsTitle")}
              </h2>
              <p className="text-[8.8pt] text-slate-500">
                {t("result.print.termsHint")}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {result.key_terms.map((kt) => {
                const termText = normalizeDisplayText(kt.term);
                const firstWord = termText.split(/\s+/)[0] ?? termText;
                const syllables = splitSyllables(
                  firstWord.replace(/[^А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі-]/g, ""),
                  result.language,
                );
                const explanation = normalizeDisplayText(kt.explanation);
                const example = normalizeDisplayText(kt.example ?? "");
                return (
                  <div
                    key={termText}
                    className="umai-print-block rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[10.5pt] font-bold text-[#1E1B2E]">
                        {termText}
                      </span>
                      {syllables.length >= 2 && (
                        <span className="rounded-md bg-[#F2EDFC] px-1.5 py-0.5 text-[8pt] font-semibold tracking-wide text-[#513B96]">
                          {syllables.join(" · ")}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[9.3pt] leading-snug text-slate-700">
                      {explanation}
                    </p>
                    {example && example !== explanation && (
                      <p className="mt-1 text-[8.3pt] leading-snug text-slate-500">
                        <span className="font-semibold">{t("result.term.example")}:</span>{" "}
                        {example}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Section 3: Comprehension questions (heading glued to first question so it never orphans) */}
        {printQuestions.length > 0 && (
          <div className="mb-6 space-y-2.5">
            {printQuestions.map((q, i) => {
              const card = (
                <div className="umai-print-block rounded-xl border border-slate-200 bg-white px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#6E56B8] text-[8.5pt] font-bold text-white">
                        {i + 1}
                      </span>
                      <p className="text-[10.2pt] font-semibold leading-snug text-[#1E1B2E]">
                        {q.question}
                      </p>
                    </div>
                    {q.type && (
                      <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[7.5pt] font-semibold text-slate-600">
                        {t(`result.q.type.${q.type}`)}
                      </span>
                    )}
                  </div>

                  {q.options.length > 0 ? (
                    <ul className="mt-2.5 space-y-1.5 pl-7">
                      {q.options.map((opt) => (
                        <li
                          key={opt}
                          className="flex items-start gap-2.5 text-[9.6pt] leading-snug text-slate-800"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-0.5 inline-block h-3.5 w-3.5 shrink-0 rounded-[3px] border-[1.5px] border-[#6E56B8]"
                          />
                          <span>{opt}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="mt-2.5 space-y-2.5 pl-7">
                      <p className="text-[8pt] font-medium text-slate-400">
                        {t("result.print.answerLine")}
                      </p>
                      <div className="h-5 border-b border-dashed border-slate-400" />
                      <div className="h-5 border-b border-dashed border-slate-400" />
                    </div>
                  )}
                </div>
              );

              if (i === 0) {
                return (
                  <div key={i} className="umai-print-block space-y-2.5">
                    <div className="umai-print-heading">
                      <h2 className="text-[12pt] font-bold tracking-tight text-[#1E1B2E]">
                        {t("result.print.questionsTitle")}
                      </h2>
                      <p className="text-[8.8pt] text-slate-500">
                        {t("result.print.questionsHint")}
                      </p>
                    </div>
                    {card}
                  </div>
                );
              }
              return <div key={i}>{card}</div>;
            })}
          </div>
        )}

        {/* Section 3B: True / False quick check */}
        {trueFalseItems.length > 0 && (
          <div className="umai-print-block mb-6 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <h2 className="umai-print-heading mb-2 text-[11pt] font-bold tracking-tight text-[#1E1B2E]">
              {t("result.print.tfTitle")}
            </h2>
            <ul className="space-y-2">
              {trueFalseItems.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between gap-4 border-t border-slate-100 pt-2 text-[9.5pt] first:border-t-0 first:pt-0"
                >
                  <span className="text-[#1E1B2E]">
                    {idx + 1}. {item.statement}
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-[9pt] font-semibold text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-3.5 w-3.5 rounded-[3px] border-[1.5px] border-[#6E56B8]"
                      />
                      {t("result.print.tfYes")}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-3.5 w-3.5 rounded-[3px] border-[1.5px] border-[#6E56B8]"
                      />
                      {t("result.print.tfNo")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Section 4: Child self-check strip */}
        <footer className="umai-print-block rounded-xl border border-[#D4E9DC] bg-[#F3FAF6] px-4 py-3">
          <p className="text-[9pt] font-bold text-[#1E5637]">
            {t("result.print.checkTitle")}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5 text-[9pt] font-medium text-[#1F3A2B]">
            {[
              t("result.print.checkRead"),
              ...(result.key_terms.length > 0 ? [t("result.print.checkTerms")] : []),
              ...(printQuestions.length > 0 || trueFalseItems.length > 0
                ? [t("result.print.checkQuestions")]
                : []),
            ].map((label) => (
              <span key={label} className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block h-3.5 w-3.5 rounded-[3px] border-[1.5px] border-[#2E7D52] bg-white"
                />
                {label}
              </span>
            ))}
          </div>
        </footer>

        {/* Tear-off answer key for parent / teacher */}
        {(printQuestions.some((q) => q.answer) || trueFalseItems.length > 0) && (
          <div className="umai-print-block mt-5 border-t border-dashed border-slate-300 pt-2.5 text-[7.8pt] leading-relaxed text-slate-500">
            <p className="mb-1 font-semibold uppercase tracking-wide text-slate-400">
              {t("result.print.answerKey")}
            </p>
            {printQuestions.some((q) => q.answer) && (
              <p>
                {printQuestions
                  .map((q, i) => (q.answer ? `${i + 1}) ${q.answer}` : ""))
                  .filter(Boolean)
                  .join("  ·  ")}
              </p>
            )}
            {trueFalseItems.length > 0 && (
              <p className="mt-0.5">
                {t("result.print.tfTitle")}{" "}
                {trueFalseItems
                  .map(
                    (tf, i) =>
                      `${i + 1}) ${t(tf.is_true ? "result.print.tfYes" : "result.print.tfNo")}`,
                  )
                  .join("  ·  ")}
              </p>
            )}
          </div>
        )}
      </section>

      <ReadingMode
        open={readingOpen}
        onClose={handleCloseReading}
        text={cleanSimplifiedText}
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
