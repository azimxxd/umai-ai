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
  Loader2,
  RotateCcw,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useAdaptation, getAdaptMode, setAdaptMode } from "@/lib/useAdaptation";
import type { AdaptMode } from "@/lib/api";
import { isNative, takePhoto } from "@/lib/platform";
import { useLang } from "@/lib/i18n";
import type { HistoryEntry } from "@/lib/profile";
import BottomNav from "@/components/mobile/BottomNav";
import UploadZone from "@/components/shared/UploadZone";
import ResultSkeleton from "@/components/shared/ResultSkeleton";
import ResultTabs from "@/components/shared/ResultTabs";
import AudioBar from "@/components/shared/AudioBar";
import AdaptModeSwitch from "@/components/shared/AdaptModeSwitch";

// useSearchParams needs a Suspense boundary under static export.
export default function MobileWorkspace() {
  return (
    <Suspense fallback={<div className="bg-confetti min-h-screen" aria-busy="true" />}>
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
  const steps: { number: number; label: string; icon: LucideIcon }[] = [
    { number: 1, label: t("workspace.step.photo"), icon: Camera },
    { number: 2, label: t("workspace.step.adapt"), icon: Sparkles },
    { number: 3, label: t("workspace.step.read"), icon: Headphones },
  ];

  return (
    <nav
      aria-label={t("workspace.step.aria")}
      className="mx-4 mt-4 rounded-blob bg-white p-3 shadow-clay-soft"
    >
      <ol className="grid grid-cols-3 gap-2">
        {steps.map(({ number, label, icon: Icon }) => {
          const done = currentStep > number;
          const active = currentStep === number;
          return (
            <li key={number}>
              <div
                className={`flex min-h-[4.75rem] flex-col items-center justify-center gap-1 rounded-2xl px-2 py-3 text-center transition ${
                  active
                    ? "bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-clay"
                    : done
                      ? "bg-mint-100 text-mint-500"
                      : "bg-slate-50 text-ink/60"
                }`}
                aria-current={active ? "step" : undefined}
              >
                <span className="flex items-center gap-1 text-sm font-black">
                  {done ? (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    number
                  )}
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-xs font-extrabold leading-tight">{label}</span>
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
      className="rounded-blob bg-white p-5 shadow-clay-soft"
    >
      <p className="mb-3 flex items-center gap-2 font-extrabold text-ink">
        <History className="h-5 w-5 text-brand-500" aria-hidden="true" />
        {t("workspace.history.title")}
      </p>
      <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
        {history.map((h) => (
          <li key={h.id}>
            <button
              type="button"
              onClick={() => restore(h)}
              className="w-full rounded-2xl bg-brand-50 px-4 py-3 text-left transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <span className="mb-0.5 flex items-center justify-between gap-3 text-xs font-bold text-ink/60">
                {new Date(h.date).toLocaleDateString(locale, {
                  day: "numeric",
                  month: "long",
                })}
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-extrabold text-brand-600">
                  {t(h.language === "kk" ? "workspace.history.lang.kk" : "workspace.history.lang.ru")}
                </span>
              </span>
              <span className="line-clamp-2 text-sm font-semibold text-ink/80">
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
    result,
    error,
    history,
    acceptFile,
    adapt,
    reset,
    restore,
  } = useAdaptation();

  const router = useRouter();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");
  const [autoPick, setAutoPick] = useState(false);
  const [mode, setMode] = useState<AdaptMode>(getAdaptMode);
  const handledRef = useRef(false);
  const { lang, t } = useLang();

  const handleModeChange = (m: AdaptMode) => {
    setAdaptMode(m);
    setMode(m);
  };

  const captureHref = isNative() ? "/dashboard?action=capture" : "/dashboard?action=pick";
  const currentStep = result ? 3 : file || status === "loading" ? 2 : 1;
  const dateLocale = lang === "kk" ? "kk-KZ" : "ru-RU";

  // Handle deep links from the home screen once, then clean the URL.
  useEffect(() => {
    if (!action) {
      handledRef.current = false;
      return;
    }
    if (handledRef.current) return;
    handledRef.current = true;

    if (action === "pick") {
      setAutoPick(true);
    } else if (action === "capture" && isNative()) {
      void (async () => {
        const photo = await takePhoto();
        if (photo) acceptFile(photo);
      })();
    }

    router.replace("/dashboard");
  }, [action, acceptFile, router]);

  return (
    <>
      <div className="bg-confetti flex min-h-screen flex-col">
        <header className="mx-4 mt-4 flex items-center justify-between rounded-blob bg-white px-6 py-4 shadow-clay-soft">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-2xl bg-brand-50 p-2.5 text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              aria-label={t("workspace.backHome")}
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
            <div>
              <h1 className="text-lg font-extrabold text-ink">{t("workspace.title")}</h1>
              <p className="text-xs font-semibold text-ink/60">
                {t("workspace.subtitle")}
              </p>
            </div>
          </div>
          {result && (
            <span className="rounded-full bg-gradient-to-r from-sunny-400 to-sunny-400 px-4 py-1.5 text-sm font-extrabold text-ink-fixed shadow-clay-sunny">
              {t(result.language === "kk" ? "workspace.language.kk" : "workspace.language.ru")}
            </span>
          )}
        </header>

        <WorkspaceStepper currentStep={currentStep} t={t} />

        <main className="grid flex-1 gap-6 p-4 sm:p-6 lg:grid-cols-2">
          <section aria-label={t("workspace.upload.aria")} className="flex flex-col gap-4">
            <Link
              href={captureHref}
              className="flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-5 py-4 text-base font-extrabold text-white shadow-clay transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <Camera className="h-5 w-5" aria-hidden="true" />
              {t("workspace.captureCta")}
            </Link>

            <UploadZone
              key={file ? "has-file" : "empty"}
              previewUrl={previewUrl}
              onFile={acceptFile}
              disabled={status === "loading"}
              autoOpenPick={autoPick && !file}
            />

            <AdaptModeSwitch mode={mode} onChange={handleModeChange} t={t} />

            <div className="flex gap-3">
              <button
                type="button"
                onClick={adapt}
                disabled={!file || status === "loading"}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-5 py-4 text-lg font-extrabold text-white shadow-clay transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
              >
                {status === "loading" ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    {t("workspace.action.adapting")}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                    {t("workspace.action.adapt")}
                  </>
                )}
              </button>
              {file && (
                <button
                  type="button"
                  onClick={reset}
                  className="flex items-center gap-2 rounded-2xl bg-white px-5 py-4 font-extrabold text-ink/60 shadow-clay-soft transition hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t("workspace.action.reset")}
                </button>
              )}
            </div>
          </section>

          <div className="flex flex-col gap-4">
            <section
              aria-label={t("workspace.result.aria")}
              className="flex min-h-[26rem] flex-col rounded-blob bg-white shadow-clay-soft"
            >
              {status === "loading" && <ResultSkeleton />}

              {status === "error" && (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="rounded-blob bg-gradient-to-br from-red-100 to-red-200 p-5">
                    <AlertCircle className="h-9 w-9 text-red-500" aria-hidden="true" />
                  </div>
                  <p className="max-w-md font-semibold text-ink/70">{error}</p>
                  <button
                    type="button"
                    onClick={adapt}
                    disabled={!file}
                    className="rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-3 font-extrabold text-white shadow-clay transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
                  >
                    {t("workspace.error.retry")}
                  </button>
                </div>
              )}

              {status === "success" && result && (
                <>
                  <ResultTabs result={result} />
                  {result.audio_url && <AudioBar audioUrl={result.audio_url} />}
                </>
              )}

              {status === "idle" && (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="animate-float rounded-blob bg-gradient-to-br from-sunny-400 to-sunny-500 p-5 shadow-clay-sunny">
                    <BookOpen className="h-9 w-9 text-ink" aria-hidden="true" />
                  </div>
                  <p className="text-lg font-extrabold text-ink/80">
                    {t("workspace.empty.title")}
                  </p>
                  <p className="max-w-sm text-sm font-semibold text-ink/60">
                    {t("workspace.empty.body")}
                  </p>
                </div>
              )}
            </section>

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
