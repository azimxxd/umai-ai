"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Lightbulb,
  Minus,
  Repeat,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { ApiError, getReadingProfile, type ReadingProfile } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { localDay } from "@/lib/activity";
import {
  changeCode,
  changePin,
  getParentOverview,
  getScreening,
  type ParentOverview,
  type Screening,
} from "@/lib/parentApi";
import {
  clearParentNick,
  clearParentToken,
  getParentNick,
  getParentToken,
} from "@/lib/parentAuth";
import Avatar from "@/components/shared/Avatar";

const ACTIVITY_WINDOW_DAYS = 21;

/** Pure helper — does NOT read child localStorage (parent must not touch
 * the child's device-local activity state). Longest consecutive-day streak
 * ending on the last day present in `dates`. */
function streakFromDays(dates: string[]): number {
  const set = new Set(dates);
  if (set.size === 0) return 0;

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const today = localDay();
  let cursor = set.has(today) ? new Date(`${today}T00:00:00`) : null;

  if (!cursor) {
    const yesterday = localDay(new Date(Date.now() - MS_PER_DAY));
    if (set.has(yesterday)) cursor = new Date(`${yesterday}T00:00:00`);
  }
  if (!cursor) return 0;

  let streak = 0;
  while (set.has(localDay(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - MS_PER_DAY);
  }
  return streak;
}

/** Continuous day axis (oldest -> newest) for the bar chart. */
function buildDayAxis(days: number): string[] {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    out.push(localDay(new Date(Date.now() - i * MS_PER_DAY)));
  }
  return out;
}

function formatCreatedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const TREND_UI = {
  up: { Icon: TrendingUp, label: "растёт", color: "text-mint-600" },
  flat: { Icon: Minus, label: "стабильна", color: "text-sky-600" },
  down: { Icon: TrendingDown, label: "снижается", color: "text-coral-600" },
} as const;

const LEVEL_UI = {
  beginner: {
    key: "parent.profile.level.beginner",
    className: "bg-brand-50 text-brand-600",
  },
  growing: {
    key: "parent.profile.level.growing",
    className: "bg-sky-50 text-sky-600",
  },
  confident: {
    key: "parent.profile.level.confident",
    className: "bg-mint-50 text-mint-600",
  },
} as const;

/** Small metric tile used inside the screening grid. */
function MetricCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl bg-brand-50/60 p-4">
      <div className="flex items-center gap-1.5 text-utility font-extrabold uppercase tracking-wide text-ink/60">
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

/** Reading-fluency profile card (WCPM, accuracy, missed words/letters).
 * Loads independently of the overview via the parent token. */
function ReadingProfileSection() {
  const { t } = useLang();
  const [data, setData] = useState<ReadingProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getReadingProfile(getParentToken() ?? "");
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Не удалось загрузить профиль чтения.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const trend = data?.wcpm_trend ? TREND_UI[data.wcpm_trend] : null;
  const levelUi = data?.level ? LEVEL_UI[data.level] : null;

  return (
    <section className="flex flex-col gap-4 rounded-blob bg-white p-5 shadow-clay-soft">
      <div className="flex items-center gap-2">
        <BookOpen className="h-5 w-5 text-brand-600" aria-hidden="true" />
        <h2 className="text-label font-extrabold text-ink/80">
          {t("parent.profile.title")}
        </h2>
      </div>

      {loading && (
        <p className="text-sm font-semibold text-ink/60" aria-live="polite">
          Загружаем профиль чтения…
        </p>
      )}

      {!loading && error && (
        <p className="text-sm font-semibold text-coral-600">{error}</p>
      )}

      {!loading && !error && data && data.sessions_count === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-brand-50/60 px-4 py-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-2xl">
            📖
          </div>
          <p className="max-w-xs text-sm font-medium text-ink/60">
            {t("parent.profile.empty")}
          </p>
        </div>
      )}

      {!loading && !error && data && data.sessions_count > 0 && (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium text-ink/70">
            {t(data.assessed_sessions_count > 0 ? "parent.profile.estimates" : "parent.profile.unmeasured")}
          </p>
          {levelUi && (
            <span
              className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-utility font-extrabold ${levelUi.className}`}
            >
              {t(levelUi.key)}
            </span>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <MetricCard
              title="Скорость чтения"
              icon={
                trend ? (
                  <trend.Icon className={`h-4 w-4 ${trend.color}`} aria-hidden="true" />
                ) : (
                  <Minus className="h-4 w-4 text-ink/60" aria-hidden="true" />
                )
              }
            >
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-ink">
                  {data.avg_wcpm ?? "—"}
                </span>
                <span className="text-utility font-semibold text-ink/60">
                  {t("parent.profile.wcpm")}
                </span>
              </div>
            </MetricCard>

            <MetricCard
              title={t("parent.profile.accuracy")}
              icon={<CheckCircle2 className="h-4 w-4 text-mint-600" aria-hidden="true" />}
            >
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-ink">
                  {data.accuracy != null ? `${Math.round(data.accuracy)}%` : "—"}
                </span>
              </div>
            </MetricCard>
          </div>

          {data.top_missed_words.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-utility font-extrabold uppercase tracking-wide text-ink/60">
                {t("parent.profile.missedWords")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {data.top_missed_words.slice(0, 8).map((w) => (
                  <span
                    key={w}
                    className="inline-flex items-center rounded-full bg-coral-50 px-2.5 py-1 text-utility font-bold text-coral-600"
                  >
                    {w}
                  </span>
                ))}
              </div>
            </div>
          )}

          {data.problem_letters.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-utility font-extrabold uppercase tracking-wide text-ink/60">
                {t("parent.profile.letters")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {data.problem_letters.map((l) => (
                  <span
                    key={l}
                    className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-1 text-utility font-bold text-sky-600"
                  >
                    {l}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Reading-fluency screening + AI recommendations. Loads independently of the
 * overview so a slow LLM call never blocks the rest of the cabinet. */
function ScreeningSection() {
  const [data, setData] = useState<Screening | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getScreening();
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Не удалось загрузить скрининг.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="flex flex-col gap-4 rounded-blob bg-white p-5 shadow-clay-soft">
      <div className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-brand-600" aria-hidden="true" />
        <h2 className="text-label font-extrabold text-ink/80">
          Скрининг и рекомендации
        </h2>
      </div>

      {loading && (
        <p className="text-sm font-semibold text-ink/60" aria-live="polite">
          Анализируем чтение ребёнка…
        </p>
      )}

      {!loading && error && (
        <p className="text-sm font-semibold text-coral-600">{error}</p>
      )}

      {!loading && !error && data?.status === "insufficient_data" && (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-brand-50/60 px-4 py-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-2xl">
            📖
          </div>
          <p className="text-base font-black text-ink">Пока мало данных</p>
          <p className="max-w-xs text-sm font-medium text-ink/60">
            Нужны хотя бы две попытки с распознаванием речи на одном языке и
            уровне текста. Самоотчёты сохраняются как занятия, без оценки точности.
          </p>
        </div>
      )}

      {!loading && !error && data?.status === "ok" && (
        <ScreeningBody data={data} />
      )}
    </section>
  );
}

function ScreeningBody({ data }: { data: Screening }) {
  const m = data.metrics;
  const trend = m.wcpm_trend ? TREND_UI[m.wcpm_trend] : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Metric cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MetricCard
          title="Скорость чтения"
          icon={
            trend ? (
              <trend.Icon className={`h-4 w-4 ${trend.color}`} aria-hidden="true" />
            ) : (
              <TrendingUp className="h-4 w-4 text-ink/60" aria-hidden="true" />
            )
          }
        >
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-ink">
              {m.wcpm_latest ?? "—"}
            </span>
            <span className="text-utility font-semibold text-ink/60">слов/мин</span>
          </div>
          {trend && m.wcpm_first != null && (
            <p className="text-utility font-medium text-ink/60">
              было {m.wcpm_first} → стало {m.wcpm_latest} ·{" "}
              <span className={`font-bold ${trend.color}`}>{trend.label}</span>
            </p>
          )}
        </MetricCard>

        <MetricCard
          title="Повторное чтение"
          icon={<Repeat className="h-4 w-4 text-brand-600" aria-hidden="true" />}
        >
          {m.reread_texts > 0 && m.reread_avg_gain != null ? (
            <>
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`text-2xl font-black ${
                    m.reread_improved ? "text-mint-600" : "text-ink"
                  }`}
                >
                  {m.reread_avg_gain >= 0 ? "+" : ""}
                  {m.reread_avg_gain}
                </span>
                <span className="text-utility font-semibold text-ink/60">
                  слов/мин
                </span>
              </div>
              <p className="text-utility font-medium text-ink/60">
                прирост при перечитывании · на {m.reread_texts} текст.
              </p>
            </>
          ) : (
            <p className="pt-1 text-sm font-medium text-ink/60">
              Повторных прочтений одного текста пока не было.
            </p>
          )}
        </MetricCard>

        <MetricCard
          title="Трудные слова"
          icon={<AlertTriangle className="h-4 w-4 text-coral-600" aria-hidden="true" />}
        >
          {m.difficult_words.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {m.difficult_words.map((w) => (
                <span
                  key={w.word}
                  className="inline-flex items-center gap-1 rounded-full bg-coral-50 px-2.5 py-1 text-utility font-bold text-coral-600"
                >
                  {w.word}
                  <span className="text-ink/50">×{w.sessions}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="pt-1 text-sm font-medium text-ink/60">
              Повторяющихся трудных слов не выявлено.
            </p>
          )}
        </MetricCard>

        <MetricCard
          title="Регулярность"
          icon={<Clock className="h-4 w-4 text-sky-600" aria-hidden="true" />}
        >
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-ink">{m.sessions_total}</span>
            <span className="text-utility font-semibold text-ink/60">
              сессий · {m.distinct_days} дн.
            </span>
          </div>
          <p className="text-utility font-medium text-ink/60">
            за 7 дней: {m.sessions_last_7d}
            {m.days_since_last != null &&
              ` · последняя ${m.days_since_last === 0 ? "сегодня" : `${m.days_since_last} дн. назад`}`}
          </p>
        </MetricCard>
      </div>

      {/* AI summary */}
      <div className="flex flex-col gap-3 rounded-2xl bg-brand-50/60 p-4">
        <p className="text-sm font-semibold leading-relaxed text-ink/80">
          {data.summary}
        </p>

        {data.strengths.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {data.strengths.map((s, i) => (
              <li key={i} className="flex items-start gap-2 text-sm font-medium text-ink/70">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint-600" aria-hidden="true" />
                {s}
              </li>
            ))}
          </ul>
        )}

        {data.concerns.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {data.concerns.map((c, i) => (
              <li key={i} className="flex items-start gap-2 text-sm font-medium text-ink/70">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-coral-600" aria-hidden="true" />
                {c}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Recommendation cards */}
      {data.recommendations.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5 text-label font-extrabold text-ink/80">
            <Lightbulb className="h-4 w-4 text-brand-600" aria-hidden="true" />
            Что делать дома
          </div>
          {data.recommendations.map((r, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-clay-soft">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-utility font-black text-brand-600">
                  {i + 1}
                </span>
                <p className="text-base font-black text-ink">{r.title}</p>
              </div>
              <p className="text-sm font-medium text-ink/70">{r.why}</p>
              <p className="rounded-xl bg-brand-50/60 p-3 text-sm font-semibold text-ink/80">
                {r.how}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Guardrail disclaimer — always shown */}
      <p className="text-utility font-medium leading-relaxed text-ink/60">
        Это наблюдения по данным чтения, а не медицинский диагноз. При устойчивых
        трудностях обратитесь к логопеду или специалисту.
        {data.source === "fallback" &&
          " Рекомендации сформированы автоматически по метрикам."}
      </p>
    </div>
  );
}

export default function ParentDashboard({ onLogout }: { onLogout: () => void }) {
  const [overview, setOverview] = useState<ParentOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [pin, setPin] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMsg, setPinMsg] = useState("");
  const [pinErr, setPinErr] = useState("");

  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsg, setCodeMsg] = useState("");
  const [codeErr, setCodeErr] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await getParentOverview();
        if (!cancelled) setOverview(data);
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof ApiError
              ? err.message
              : "Не удалось загрузить данные кабинета.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = () => {
    clearParentToken();
    clearParentNick();
    onLogout();
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg("");
    setPinErr("");
    if (!/^\d{4}$/.test(pin)) {
      setPinErr("PIN должен состоять из 4 цифр.");
      return;
    }
    setPinBusy(true);
    try {
      await changePin(pin);
      setPinMsg(`Новый PIN установлен: ${pin}. Сообщите его ребёнку.`);
      setPin("");
    } catch (err) {
      setPinErr(err instanceof ApiError ? err.message : "Не удалось сменить PIN.");
    } finally {
      setPinBusy(false);
    }
  };

  const handleChangeCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeMsg("");
    setCodeErr("");
    if (!/^[A-Za-z0-9]{6,32}$/.test(code)) {
      setCodeErr("Код должен быть 6–32 символа (латиница/цифры).");
      return;
    }
    setCodeBusy(true);
    try {
      await changeCode(code);
      setCodeMsg("Родительский код обновлён.");
      setCode("");
    } catch (err) {
      setCodeErr(err instanceof ApiError ? err.message : "Не удалось сменить код.");
    } finally {
      setCodeBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-50/40 p-6">
        <p className="text-sm font-semibold text-ink/60" aria-live="polite">
          Загружаем данные…
        </p>
      </main>
    );
  }

  if (!overview) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-brand-50/40 p-6">
        <p className="text-sm font-semibold text-rose-600">
          {loadError || "Не удалось загрузить данные кабинета."}
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-2xl bg-white px-4 py-2 text-sm font-bold text-ink/60 shadow-clay-soft"
        >
          Выйти
        </button>
      </main>
    );
  }

  const axis = buildDayAxis(ACTIVITY_WINDOW_DAYS);
  const activeSet = new Set(overview.activity_dates);
  const streak = streakFromDays(overview.activity_dates);

  return (
    <main className="min-h-screen bg-brand-50/40 p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 rounded-blob bg-white p-5 shadow-clay-soft">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-3xl">
              <Avatar avatar={overview.avatar} className="h-full w-full" alt="" />
            </div>
            <div>
              <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-utility font-extrabold text-brand-600">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Взрослая зона
              </div>
              <p className="text-heading font-black text-ink">{overview.name}</p>
              <p className="text-sm font-semibold text-ink/60">@{overview.nick}</p>
              <p className="text-utility font-medium text-ink/60">
                Профиль создан: {formatCreatedAt(overview.created_at)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="shrink-0 rounded-2xl bg-brand-50 px-3 py-2 text-utility font-bold text-ink/60 transition hover:bg-brand-100"
          >
            Выйти
          </button>
        </div>

        {/* Активность */}
        <section className="flex flex-col gap-3 rounded-blob bg-white p-5 shadow-clay-soft">
          <div className="flex items-center justify-between">
            <h2 className="text-label font-extrabold text-ink/80">Активность</h2>
            <span className="text-utility font-semibold text-ink/60">
              Серия дней подряд: {streak}
            </span>
          </div>
          <div className="flex items-end gap-1" role="img" aria-label={`Активность за последние ${ACTIVITY_WINDOW_DAYS} дней`}>
            {axis.map((day) => {
              const active = activeSet.has(day);
              return (
                <div
                  key={day}
                  title={day}
                  className={`h-10 flex-1 rounded-md transition ${
                    active ? "bg-brand-400" : "bg-brand-100/70"
                  }`}
                  style={{ opacity: active ? 1 : 0.5 }}
                />
              );
            })}
          </div>
          <p className="text-utility font-medium text-ink/60">
            Всего адаптаций за всё время: {overview.history_count}
          </p>
        </section>

        {/* Статистика */}
        <section className="flex flex-col gap-3 rounded-blob bg-white p-5 shadow-clay-soft">
          <h2 className="text-label font-extrabold text-ink/80">Статистика</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-brand-50/60 py-3">
              <span className="text-2xl font-black text-ink">{overview.stats.adapted}</span>
              <span className="text-utility font-semibold text-ink/60">Адаптировано</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-brand-50/60 py-3">
              <span className="text-2xl font-black text-ink">{overview.stats.flipped}</span>
              <span className="text-utility font-semibold text-ink/60">Карточек</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-brand-50/60 py-3">
              <span className="text-2xl font-black text-ink">{overview.stats.listened}</span>
              <span className="text-utility font-semibold text-ink/60">Прослушано</span>
            </div>
          </div>
        </section>

        {/* Профиль чтения */}
        <ReadingProfileSection />

        {/* Скрининг и рекомендации */}
        <ScreeningSection />

        {/* Управление */}
        <section className="flex flex-col gap-4 rounded-blob bg-white p-5 shadow-clay-soft">
          <h2 className="text-label font-extrabold text-ink/80">Управление</h2>

          <form onSubmit={handleChangePin} className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-ink/60">Сменить PIN ребёнка</span>
            <div className="flex gap-2">
              <input
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                maxLength={4}
                placeholder="0000"
                aria-label="Новый PIN"
                disabled={pinBusy}
                className="w-28 rounded-2xl border-2 border-brand-100 bg-brand-50/30 px-3 py-2 text-center text-lg font-black tracking-widest text-ink focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={pinBusy || pin.length !== 4}
                className="rounded-2xl bg-brand-500 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-brand-600 disabled:opacity-50"
              >
                {pinBusy ? "Сохраняем…" : "Сохранить"}
              </button>
            </div>
            {pinMsg && <p className="text-sm font-semibold text-emerald-600">{pinMsg}</p>}
            {pinErr && <p className="text-sm font-semibold text-rose-600">{pinErr}</p>}
          </form>

          <form onSubmit={handleChangeCode} className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-ink/60">Сменить родительский код</span>
            <div className="flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={32}
                placeholder="Новый код"
                aria-label="Новый родительский код"
                disabled={codeBusy}
                className="flex-1 rounded-2xl border-2 border-brand-100 bg-brand-50/30 px-3 py-2 text-base font-semibold text-ink focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={codeBusy || code.trim().length < 6}
                className="rounded-2xl bg-brand-500 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-brand-600 disabled:opacity-50"
              >
                {codeBusy ? "Сохраняем…" : "Сохранить"}
              </button>
            </div>
            {codeMsg && <p className="text-sm font-semibold text-emerald-600">{codeMsg}</p>}
            {codeErr && <p className="text-sm font-semibold text-rose-600">{codeErr}</p>}
          </form>
        </section>
      </div>
    </main>
  );
}

// getParentNick is exported for reuse by app/parent/page.tsx if needed.
export { getParentNick };
