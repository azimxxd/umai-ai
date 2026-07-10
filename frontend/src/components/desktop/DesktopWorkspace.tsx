"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Headphones,
  History,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useAdaptation, getAdaptMode, setAdaptMode } from "@/lib/useAdaptation";
import type { AdaptMode } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import DesktopShell from "@/components/desktop/DesktopShell";
import UploadZone from "@/components/shared/UploadZone";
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

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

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
  const steps: { number: number; label: string; icon: LucideIcon }[] = [
    { number: 1, label: t("workspace.step.photo"), icon: Sparkles },
    { number: 2, label: t("workspace.step.adapt"), icon: Sparkles },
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
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-extrabold transition ${
                active
                  ? "bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-clay"
                  : done
                    ? "bg-mint-100 text-mint-500"
                    : "bg-slate-50 text-ink/60"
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
    result,
    error,
    history,
    acceptFile,
    adapt,
    reset,
    restore,
  } = useAdaptation();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<AdaptMode>(getAdaptMode);
  const { t } = useLang();

  const handleModeChange = (m: AdaptMode) => {
    setAdaptMode(m);
    setMode(m);
  };

  const filteredHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return history;
    return history.filter((h) => h.preview.toLowerCase().includes(q));
  }, [history, query]);

  const currentStep = result ? 3 : file || status === "loading" ? 2 : 1;

  return (
    <DesktopShell>
      <div className="flex h-full flex-col gap-4 p-8">
        <WorkspaceStepStrip currentStep={currentStep} t={t} />
        <div className="grid min-h-0 flex-1 grid-cols-[380px_1fr] gap-6">
        {/* ---------- Left panel: upload + history ---------- */}
        <section
          aria-label="Загрузка страницы учебника"
          className="flex min-h-0 flex-col gap-4"
        >
          <UploadZone
            key={file ? "has-file" : "empty"}
            previewUrl={previewUrl}
            onFile={acceptFile}
            disabled={status === "loading"}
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
                aria-label="Сбросить загруженный файл"
                className="flex items-center gap-2 rounded-2xl bg-white px-5 py-4 font-extrabold text-ink/60 shadow-clay-soft transition hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Сбросить
              </button>
            )}
          </div>

          {/* Recent history */}
          <div className="flex min-h-0 flex-1 flex-col rounded-blob bg-white p-5 shadow-clay-soft">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-ink">
              <History className="h-4 w-4 text-brand-500" aria-hidden="true" />
              Недавние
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
                placeholder="Поиск по истории"
                aria-label="Поиск по истории"
                className="w-full rounded-2xl bg-slate-100 py-2.5 pl-9 pr-3 text-sm font-semibold text-ink placeholder-ink/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              />
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {history.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-ink/60">
                  История пуста. Адаптируй страницу — она сохранится здесь.
                </p>
              ) : filteredHistory.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-ink/60">
                  Ничего не найдено.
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
                      aria-label={`Открыть адаптацию от ${formatDate(h.date)}`}
                      className={`flex w-full flex-col gap-1.5 rounded-2xl border-2 p-3 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                        active
                          ? "border-brand-300 bg-brand-50"
                          : "border-transparent bg-slate-50 hover:bg-brand-50/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink/60">
                          {formatDate(h.date)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-utility font-black tracking-wide ${chip.className}`}
                        >
                          {chip.label}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs font-semibold leading-snug text-ink/70">
                        {h.preview || "Адаптированная страница"}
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
          aria-label="Результат адаптации"
          className="flex min-h-0 flex-col rounded-blob bg-white shadow-clay-soft"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
            <h1 className="text-xl font-black text-ink">Учёба</h1>
            {result && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-black tracking-wide ${
                  langChip(result.language).className
                }`}
              >
                {resultLangLabel(result.language)}
              </span>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            {status === "loading" && <ResultSkeleton />}

            {status === "error" && (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                <div className="rounded-blob bg-gradient-to-br from-red-100 to-red-200 p-5">
                  <AlertCircle
                    className="h-9 w-9 text-red-500"
                    aria-hidden="true"
                  />
                </div>
                <p className="max-w-md font-semibold text-ink/70">{error}</p>
                <button
                  type="button"
                  onClick={adapt}
                  disabled={!file}
                  className="rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-3 font-extrabold text-white shadow-clay transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
                >
                  Попробовать снова
                </button>
              </div>
            )}

            {status === "success" && result && (
              <>
                <ResultTabs
                  result={result}
                  dictionaryGridClass="grid gap-4 md:grid-cols-3 2xl:grid-cols-4"
                  cardsGridClass="grid gap-5 md:grid-cols-2 2xl:grid-cols-3"
                />
                {result.audio_url && <AudioBar audioUrl={result.audio_url} />}
              </>
            )}

            {status === "idle" && (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                <div className="animate-float rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-5 shadow-clay">
                  <Sparkles className="h-9 w-9 text-white" aria-hidden="true" />
                </div>
                <p className="text-lg font-extrabold text-ink/80">
                  Здесь появится адаптированный материал
                </p>
                <p className="max-w-sm text-sm font-semibold text-ink/60">
                  Загрузи скан страницы слева и нажми «Адаптировать».
                </p>
              </div>
            )}
          </div>
        </section>
        </div>
      </div>
    </DesktopShell>
  );
}
