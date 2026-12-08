"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Camera,
  CheckCircle2,
  Headphones,
  History,
  RotateCcw,
  type AppIcon,
} from "@/components/icons";
import { useAdaptation, getAdaptMode, setAdaptMode } from "@/lib/useAdaptation";
import type { AdaptMode, PageLanguage } from "@/lib/api";
import { isNative, takePhoto } from "@/lib/platform";
import { useLang } from "@/lib/i18n";
import type { HistoryEntry } from "@/lib/profile";
import BottomNav from "@/components/mobile/BottomNav";
import UploadZone from "@/components/shared/UploadZone";
import PasteTextPanel from "@/components/shared/PasteTextPanel";
import OcrReview, { OcrReviewSkeleton } from "@/components/shared/OcrReview";
import ResultSkeleton from "@/components/shared/ResultSkeleton";
import ResultTabs from "@/components/shared/ResultTabs";
import AudioBar from "@/components/shared/AudioBar";
import AdaptModeSwitch from "@/components/shared/AdaptModeSwitch";

// useSearchParams needs a Suspense boundary under static export.
export default function MobileWorkspace() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-paper" aria-busy="true" />}>
      <MobileWorkspaceInner />
    </Suspense>
  );
}

function WorkspaceStepper({
  currentStep,
  t,
}: {
  currentStep: number;
  t: (key: string, vars?: Record<string, string | number>) => string;
}) {
  const steps: { number: number; label: string; icon: AppIcon }[] = [
    { number: 1, label: t("workspace.step.photo"), icon: Camera },
    { number: 2, label: t("workspace.step.adapt"), icon: BookOpen },
    { number: 3, label: t("workspace.step.read"), icon: Headphones },
  ];

  return (
    <nav aria-label={t("workspace.step.aria")} className="px-4 pt-4">
      <ol className="flex items-center gap-2">
        {steps.map(({ number, label, icon: Icon }) => {
          const done = currentStep > number;
          const active = currentStep === number;
          return (
            <li key={number} className="min-w-0 flex-1">
              <div
                className={`flex min-h-10 items-center justify-center gap-1 rounded-full px-2 text-xs font-bold transition ${
                  active
                    ? "bg-brand-500 text-white"
                    : done
                      ? "bg-mint-50 text-mint-700"
                      : "bg-white text-ink/60 ring-1 ring-inset ring-slate-200"
                }`}
                aria-current={active ? "step" : undefined}
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{label}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function RecentList({
  history,
  restore,
  locale,
  t,
}: {
  history: HistoryEntry[];
  restore: (entry: HistoryEntry) => void;
  locale: string;
  t: (key: string, vars?: Record<string, string | number>) => string;
}) {
  if (history.length === 0) return null;

  return (
    <section
      aria-label={t("workspace.history.title")}
      className="rounded-3xl bg-white p-4 shadow-clay-soft"
    >
      <p className="heading-6 mb-3 flex items-center gap-2 text-ink">
        <History className="h-5 w-5 text-ink/60" aria-hidden="true" />
        {t("workspace.history.title")}
      </p>
      <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
        {history.map((h) => (
          <li key={h.id}>
            <button
              type="button"
              onClick={() => restore(h)}
              className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-left transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <span className="mb-1 flex items-center justify-between gap-3 text-xs font-bold text-ink/60">
                {new Date(h.date).toLocaleDateString(locale, {
                  day: "numeric",
                  month: "long",
                })}
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">
                  {t(h.language === "kk" ? "workspace.history.lang.kk" : "workspace.history.lang.ru")}
                </span>
              </span>
              <span className="line-clamp-2 text-sm font-medium text-ink/80">
                {h.preview}...
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MobileWorkspaceInner() {
  const {
    file,
    previewUrl,
    status,
    review,
    result,
    error,
    history,
    acceptFile,
    recognize,
    setReviewText,
    setReviewLanguage,
    confirmReview,
    reset,
    restore,
    openDemo,
    submitPastedText,
    retryLesson,
  } = useAdaptation();

  const router = useRouter();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");
  const entryIdParam = searchParams.get("id");
  const [autoPick, setAutoPick] = useState(false);
  const [mode, setMode] = useState<AdaptMode>(getAdaptMode);
  const [inputMode, setInputMode] = useState<"photo" | "text">("photo");
  const [pastedText, setPastedText] = useState("");
  const [pasteLang, setPasteLang] = useState<PageLanguage>("ru");
  const handledRef = useRef(false);
  const pendingRestoreIdRef = useRef<string | null>(null);
  const { lang, t } = useLang();

  useEffect(() => {
    setPasteLang(lang === "kk" ? "kk" : "ru");
  }, [lang]);

  const handleModeChange = (m: AdaptMode) => {
    setAdaptMode(m);
    setMode(m);
  };

  const busy = status === "recognizing" || status === "loading";
  const showReview = review !== null && (status === "review" || status === "error");
  const showReviewPanel = status === "recognizing" || showReview;
  const currentStep = status === "success" ? 3 : file ? 2 : 1;
  const dateLocale = lang === "kk" ? "kk-KZ" : "ru-RU";

  // Handle deep links from the home screen once, then clean the URL.
  useEffect(() => {
    if (!action && !entryIdParam) {
      handledRef.current = false;
      return;
    }
    if (handledRef.current) return;
    handledRef.current = true;

    if (entryIdParam) {
      pendingRestoreIdRef.current = entryIdParam;
    } else if (action === "pick") {
      setAutoPick(true);
    } else if (action === "demo") {
      void openDemo(lang);
    } else if (action === "capture" && isNative()) {
      void (async () => {
        const photo = await takePhoto();
        if (photo) acceptFile(photo);
      })();
    }

    router.replace("/dashboard");
  }, [action, entryIdParam, acceptFile, openDemo, lang, router]);

  useEffect(() => {
    const targetId = pendingRestoreIdRef.current;
    if (!targetId || history.length === 0) return;
    const match = history.find((item) => item.id === targetId);
    if (match) {
      pendingRestoreIdRef.current = null;
      restore(match);
    }
  }, [history, restore]);

  return (
    <>
      <div className="flex min-h-screen flex-col bg-paper pb-24">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink/70 transition hover:bg-slate-100 active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              aria-label={t("workspace.backHome")}
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="heading-6 truncate text-ink">{t("workspace.title")}</h1>
              <p className="caption-5 truncate text-ink/60">{t("workspace.subtitle")}</p>
            </div>
          </div>
          {result && (
            <span className="shrink-0 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
              {t(result.language === "kk" ? "workspace.language.kk" : "workspace.language.ru")}
            </span>
          )}
        </header>

        <WorkspaceStepper currentStep={currentStep} t={t} />

        <main className="grid flex-1 content-start gap-6 p-4 sm:p-6 lg:grid-cols-2">
          {!showReview && (
            <section
              aria-label={t("workspace.upload.aria")}
              className={`flex flex-col gap-4 print:hidden ${status === "idle" ? "" : "order-2 lg:order-none"}`}
            >
              <div className="flex gap-2 rounded-2xl bg-white p-1.5 shadow-clay-soft" role="tablist">
                {(["photo", "text"] as const).map((tab) => {
                  const active = inputMode === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setInputMode(tab)}
                      className={`button-sm flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                        active ? "bg-brand-500 text-white" : "text-ink/70 hover:bg-brand-50"
                      }`}
                    >
                      {tab === "photo" ? (
                        <Camera className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <BookOpen className="h-4 w-4" aria-hidden="true" />
                      )}
                      {t(`workspace.input.${tab}`)}
                    </button>
                  );
                })}
              </div>

              {inputMode === "photo" ? (
                <UploadZone
                  key={file ? "has-file" : "empty"}
                  previewUrl={previewUrl}
                  onFile={(candidate) => {
                    setAutoPick(false);
                    acceptFile(candidate);
                  }}
                  disabled={busy}
                  autoOpenPick={autoPick && !file}
                />
              ) : (
                <PasteTextPanel
                  text={pastedText}
                  language={pasteLang}
                  disabled={busy}
                  onTextChange={setPastedText}
                  onLanguageChange={setPasteLang}
                />
              )}

              <AdaptModeSwitch mode={mode} onChange={handleModeChange} t={t} />

              {inputMode === "photo" && file && (
                <div className="flex gap-3">
                  {(status === "idle" || status === "success") && (
                    <button
                      type="button"
                      onClick={recognize}
                      className="button-lg flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                    >
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                      {t("workspace.action.adapt")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={reset}
                    aria-label={t("workspace.action.reset")}
                    className="flex min-h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-white text-ink/70 transition hover:bg-slate-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                  >
                    <RotateCcw className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {inputMode === "text" && (
                <button
                  type="button"
                  disabled={busy || !pastedText.trim()}
                  onClick={() => void submitPastedText(pastedText, pasteLang)}
                  className="button-lg flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-ink/40"
                >
                  <BookOpen className="h-5 w-5" aria-hidden="true" />
                  {t("workspace.action.adapt")}
                </button>
              )}

              {status === "idle" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void openDemo(lang)}
                  className="flex min-h-12 flex-col items-start justify-center gap-0.5 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-left transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="button-sm text-brand-700">{t("demo.open")}</span>
                  <span className="caption-5 text-ink/60">{t("demo.hint")}</span>
                </button>
              )}
            </section>
          )}

          <div className={`flex min-w-0 flex-col gap-4 ${status === "idle" ? "" : "order-1 lg:order-none"} ${showReview ? "lg:col-span-2" : ""}`}>
            {status !== "idle" && (
              <section
                aria-label={t(showReviewPanel ? "review.title" : "workspace.result.aria")}
                className="flex min-h-[20rem] flex-col rounded-3xl bg-white shadow-clay-soft print:shadow-none"
              >
                {status === "recognizing" && <OcrReviewSkeleton />}
                {showReview && (
                  <OcrReview
                    review={review}
                    previewUrl={previewUrl}
                    error={error}
                    onTextChange={setReviewText}
                    onLanguageChange={setReviewLanguage}
                    onConfirm={confirmReview}
                    onRetake={reset}
                  />
                )}
                {status === "loading" && <ResultSkeleton />}

                {status === "error" && !showReview && (
                  <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
                    <div className="rounded-2xl bg-coral-50 p-4">
                      <AlertCircle className="h-8 w-8 text-coral-500" aria-hidden="true" />
                    </div>
                    <p className="max-w-md font-semibold text-ink/70">{error}</p>
                    <button
                      type="button"
                      onClick={recognize}
                      disabled={!file}
                      className="button-md min-h-12 rounded-2xl bg-brand-500 px-6 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:bg-slate-200"
                    >
                      {t("workspace.error.retry")}
                    </button>
                  </div>
                )}

                {status === "success" && result && (
                  <>
                    <ResultTabs result={result} onRetry={retryLesson} />
                    {result.audio_url && <AudioBar audioUrl={result.audio_url} />}
                  </>
                )}
              </section>
            )}

            <RecentList
              history={history}
              restore={restore}
              locale={dateLocale}
              t={t}
            />
          </div>
        </main>
      </div>
      <BottomNav />
    </>
  );
}
