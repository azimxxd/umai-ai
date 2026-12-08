"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Camera,
  CheckCircle2,
  Headphones,
  History,
  RotateCcw,
  Search,
  type AppIcon,
} from "@/components/icons";
import { useAdaptation, getAdaptMode, setAdaptMode } from "@/lib/useAdaptation";
import type { AdaptMode, PageLanguage } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { formatLocalizedDate } from "@/lib/formatDate";
import DesktopShell from "@/components/desktop/DesktopShell";
import UploadZone from "@/components/shared/UploadZone";
import PasteTextPanel from "@/components/shared/PasteTextPanel";
import OcrReview, { OcrReviewSkeleton } from "@/components/shared/OcrReview";
import ResultSkeleton from "@/components/shared/ResultSkeleton";
import ResultTabs from "@/components/shared/ResultTabs";
import AudioBar from "@/components/shared/AudioBar";
import AdaptModeSwitch from "@/components/shared/AdaptModeSwitch";

const langChip = (language: string) =>
  language === "kk"
    ? { label: "ҚАЗ", className: "bg-mint-100 text-mint-500" }
    : { label: "РУС", className: "bg-sky-100 text-sky-500" };

const resultLangLabel = (language: string) =>
  language === "kk" ? "Қазақша" : "Русский";

const formatDate = (iso: string, lang: string) =>
  formatLocalizedDate(iso, lang, { shortMonth: true });

/** Same 1-фото / 2-адаптируй / 3-читай progression as MobileWorkspace's
 * stepper, reusing its i18n keys — desktop just lays the steps out
 * horizontally above the two-column workspace instead of as a nav strip. */
function WorkspaceStepStrip({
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
    <ol aria-label={t("workspace.step.aria")} className="flex items-center gap-3">
      {steps.map(({ number, label, icon: Icon }, i) => {
        const done = currentStep > number;
        const active = currentStep === number;
        return (
          <li key={number} className="flex items-center gap-3">
            <div
              aria-current={active ? "step" : undefined}
              className={`button-sm flex items-center gap-2 rounded-full px-4 py-2 transition ${
                active
                  ? "bg-brand-500 text-white"
                  : done
                    ? "bg-mint-50 text-mint-700"
                    : "bg-white text-ink/60"
              }`}
            >
              {done ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Icon className="h-4 w-4" aria-hidden="true" />
              )}
              {number}. {label}
            </div>
            {i < steps.length - 1 && (
              <span className="h-px w-6 bg-slate-200" aria-hidden="true" />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export default function DesktopWorkspace() {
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
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<AdaptMode>(getAdaptMode);
  const [autoPick, setAutoPick] = useState(false);
  const [inputMode, setInputMode] = useState<"photo" | "text">("photo");
  const [pastedText, setPastedText] = useState("");
  const [pasteLang, setPasteLang] = useState<PageLanguage>("ru");
  const { lang, t } = useLang();
  const demoRequested = useRef(false);
  const pendingRestoreId = useRef<string | null>(null);

  useEffect(() => {
    setPasteLang(lang === "kk" ? "kk" : "ru");
  }, [lang]);

  // /dashboard?action=demo opens the example lesson; ?action=pick triggers file picker; ?id=... restores a recent lesson.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get("action");
    const entryId = params.get("id");
    if (action === "demo" && !demoRequested.current) {
      demoRequested.current = true;
      window.history.replaceState(null, "", "/dashboard");
      void openDemo(lang);
      return;
    }
    if (action === "pick") {
      setAutoPick(true);
      window.history.replaceState(null, "", "/dashboard");
      return;
    }
    if (entryId) {
      pendingRestoreId.current = entryId;
      window.history.replaceState(null, "", "/dashboard");
    }
  }, [lang, openDemo]);

  useEffect(() => {
    const targetId = pendingRestoreId.current;
    if (!targetId || history.length === 0) return;
    const match = history.find((item) => item.id === targetId);
    if (match) {
      pendingRestoreId.current = null;
      restore(match);
    }
  }, [history, restore]);

  const handleModeChange = (m: AdaptMode) => {
    setAdaptMode(m);
    setMode(m);
  };

  const filteredHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return history;
    return history.filter((h) => h.preview.toLowerCase().includes(q));
  }, [history, query]);

  const busy = status === "recognizing" || status === "loading";
  const showReview = review !== null && (status === "review" || status === "error");
  const showReviewPanel = status === "recognizing" || showReview;
  const currentStep = status === "success" ? 3 : file ? 2 : 1;

  return (
    <DesktopShell>
      <div className="flex h-full flex-col gap-4 p-8 print:p-0">
        <div className="print:hidden">
          <WorkspaceStepStrip currentStep={currentStep} t={t} />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 xl:grid-cols-[340px_minmax(0,1fr)] print:block">
        {/* ---------- Left panel: upload + history ---------- */}
        <section
          aria-label={t("workspace.upload.aria")}
          className={`flex min-h-0 flex-col gap-4 print:hidden ${showReview ? "self-start" : ""}`}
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
              onFile={acceptFile}
              disabled={busy}
              autoOpenPick={autoPick}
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

          {!showReview && inputMode === "photo" && (
            <div className="flex gap-3">
              {(status === "idle" || status === "success") && (
                <button
                  type="button"
                  onClick={recognize}
                  disabled={!file}
                  className="button-lg flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-ink/40"
                >
                  <BookOpen className="h-5 w-5" aria-hidden="true" />
                  {t("workspace.action.adapt")}
                </button>
              )}
              {file && (
                <button
                  type="button"
                  onClick={reset}
                  aria-label={t("workspace.action.reset")}
                  className="button-md flex min-h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-3 text-ink/60 transition hover:bg-slate-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t("workspace.action.reset")}
                </button>
              )}
            </div>
          )}

          {!showReview && inputMode === "text" && (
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

          {/* Recent history */}
          <div className="flex min-h-0 flex-1 flex-col rounded-blob bg-white p-6 shadow-clay-soft">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
              <History className="h-4 w-4 text-brand-500" aria-hidden="true" />
              {t("workspace.history.title")}
            </h2>

            <div className="relative mb-3">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/60"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("workspace.history.search")}
                aria-label={t("workspace.history.search")}
                className="w-full rounded-2xl bg-slate-100 py-2 pl-9 pr-3 text-sm font-semibold text-ink placeholder-ink/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              />
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {history.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-ink/60">
                  {t("workspace.history.empty")}
                </p>
              ) : filteredHistory.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-ink/60">
                  {t("workspace.history.notFound")}
                </p>
              ) : (
                filteredHistory.map((h) => {
                  const chip = langChip(h.language);
                  const active = result?.id === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => restore(h)}
                      aria-label={t("workspace.history.open", { date: formatDate(h.date, lang) })}
                      className={`flex w-full flex-col gap-2 rounded-2xl border-2 p-3 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                        active
                          ? "border-brand-300 bg-brand-50"
                          : "border-transparent bg-slate-50 hover:bg-brand-50/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink/60">
                          {formatDate(h.date, lang)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-utility font-bold tracking-wide ${chip.className}`}
                        >
                          {chip.label}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs font-semibold text-ink/70">
                        {h.preview || t("home.recent.fallback")}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* ---------- Right panel: results ---------- */}
        <section
          aria-label={t(showReviewPanel ? "review.title" : "workspace.result.aria")}
          className="flex min-h-0 flex-col rounded-3xl bg-white shadow-clay-soft print:shadow-none"
        >
          {/* Header */}
          {!showReviewPanel && (
            <div className="flex items-center justify-between gap-4 px-6 pb-2 pt-6 print:hidden">
              <h1 className="heading-5 text-ink">{t("workspace.result.title")}</h1>
              {result && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold tracking-wide ${
                    langChip(result.language).className
                  }`}
                >
                  {resultLangLabel(result.language)}
                </span>
              )}
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col">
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
              <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                <div className="rounded-2xl bg-coral-50 p-4">
                  <AlertCircle
                    className="h-8 w-8 text-coral-500"
                    aria-hidden="true"
                  />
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
                <ResultTabs
                  result={result}
                  onRetry={retryLesson}
                  cardsGridClass="grid gap-6 xl:grid-cols-2"
                />
                {result.audio_url && <AudioBar audioUrl={result.audio_url} />}
              </>
            )}

            {status === "idle" && (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/tutorial/umai-mascot-deck-transparent.png" alt="" className="h-28 w-auto" />
                <p className="heading-6 text-ink">{t("workspace.empty.title")}</p>
                <p className="body-6 max-w-sm text-ink/60">{t("workspace.empty.body")}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void openDemo(lang)}
                  className="mt-2 flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl border border-slate-200 bg-white px-6 py-3 transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="button-sm text-brand-700">{t("demo.open")}</span>
                  <span className="caption-5 text-ink/60">{t("demo.hint")}</span>
                </button>
              </div>
            )}
          </div>
        </section>
        </div>
      </div>
    </DesktopShell>
  );
}
