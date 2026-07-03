"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  History,
  Loader2,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useAdaptation } from "@/lib/useAdaptation";
import { isNative, takePhoto } from "@/lib/platform";
import BottomNav from "@/components/mobile/BottomNav";
import UploadZone from "@/components/shared/UploadZone";
import ResultSkeleton from "@/components/shared/ResultSkeleton";
import ResultTabs from "@/components/shared/ResultTabs";
import AudioBar from "@/components/shared/AudioBar";

// useSearchParams needs a Suspense boundary under static export.
export default function MobileWorkspace() {
  return (
    <Suspense fallback={<div className="bg-confetti min-h-screen" aria-busy="true" />}>
      <MobileWorkspaceInner />
    </Suspense>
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
  const handledRef = useRef(false);

  // Handle deep links from the home screen once, then clean the URL.
  useEffect(() => {
    if (handledRef.current || !action) return;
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
      <div className="bg-confetti flex min-h-screen flex-col pb-24">
        <header className="mx-4 mt-4 flex items-center justify-between rounded-blob bg-white px-6 py-4 shadow-clay-soft">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-2xl bg-brand-50 p-2.5 text-brand-600 transition hover:bg-brand-100"
              aria-label="На главную"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
            <div>
              <h1 className="text-lg font-extrabold text-ink">
                Привет! <span aria-hidden="true">Давай учиться</span>
              </h1>
              <p className="text-xs font-semibold text-ink/50">
                Umai.AI — рабочее пространство
              </p>
            </div>
          </div>
          {result && (
            <span className="rounded-full bg-gradient-to-r from-sunny-300 to-sunny-400 px-4 py-1.5 text-sm font-extrabold text-ink shadow-clay-sunny">
              {result.language === "kk" ? "Қазақша" : "Русский"}
            </span>
          )}
        </header>

        <main className="grid flex-1 gap-6 p-4 sm:p-6 lg:grid-cols-2">
          {/* ---------- Left panel: upload ---------- */}
          <section
            aria-label="Загрузка страницы учебника"
            className="flex flex-col gap-4"
          >
            <UploadZone
              key={file ? "has-file" : "empty"}
              previewUrl={previewUrl}
              onFile={acceptFile}
              disabled={status === "loading"}
              autoOpenPick={autoPick && !file}
            />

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
                    Адаптируем…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                    Адаптировать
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
                  Сбросить
                </button>
              )}
            </div>
          </section>

          {/* ---------- Right panel: results ---------- */}
          <section
            aria-label="Результат адаптации"
            className="flex flex-col rounded-blob bg-white shadow-clay-soft"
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
                  className="rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-3 font-extrabold text-white shadow-clay transition hover:scale-[1.02] disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
                >
                  Попробовать снова
                </button>
              </div>
            )}

            {status === "success" && result && (
              <>
                <ResultTabs result={result} />
                {result.audio_url && <AudioBar audioUrl={result.audio_url} />}
              </>
            )}

            {status === "idle" &&
              (history.length > 0 ? (
                <div className="flex flex-1 flex-col gap-3 p-6">
                  <p className="flex items-center gap-2 font-extrabold text-ink">
                    <History className="h-5 w-5 text-brand-500" aria-hidden="true" />
                    Недавние адаптации
                  </p>
                  <ul className="flex flex-col gap-2 overflow-y-auto">
                    {history.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          onClick={() => restore(h)}
                          className="w-full rounded-2xl bg-brand-50 px-4 py-3 text-left transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                        >
                          <span className="mb-0.5 flex items-center justify-between text-xs font-bold text-ink/40">
                            {new Date(h.date).toLocaleDateString("ru-RU", {
                              day: "numeric",
                              month: "long",
                            })}
                            <span className="rounded-full bg-white px-2 py-0.5 text-[0.65rem] font-extrabold text-brand-600">
                              {h.language === "kk" ? "ҚАЗ" : "РУС"}
                            </span>
                          </span>
                          <span className="line-clamp-2 text-sm font-semibold text-ink/80">
                            {h.preview}…
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="animate-float rounded-blob bg-gradient-to-br from-sunny-300 to-sunny-500 p-5 shadow-clay-sunny">
                    <BookOpen className="h-9 w-9 text-ink" aria-hidden="true" />
                  </div>
                  <p className="text-lg font-extrabold text-ink/80">
                    Здесь появится адаптированный материал
                  </p>
                  <p className="max-w-sm text-sm font-semibold text-ink/50">
                    Загрузи скан страницы слева и нажми «Адаптировать».
                  </p>
                </div>
              ))}
          </section>
        </main>
      </div>
      <BottomNav />
    </>
  );
}
