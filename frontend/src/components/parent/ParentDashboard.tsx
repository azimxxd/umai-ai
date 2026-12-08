"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Lightbulb,
  Minus,
  Repeat,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "@/components/icons";
import { ApiError, getReadingProfile, type ReadingProfile } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import LangSwitch from "@/components/shared/LangSwitch";
import { localDay } from "@/lib/activity";
import {
  changeCode,
  changePin,
  deleteChildAccount,
  getParentOverview,
  getScreening,
  type ParentOverview,
  type Recommendation,
  type Screening,
} from "@/lib/parentApi";
import { clearParentNick, clearParentToken, getParentToken } from "@/lib/parentAuth";
import Avatar from "@/components/shared/Avatar";
import DeleteAccount from "@/components/shared/DeleteAccount";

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

function formatCreatedAt(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang === "kk" ? "kk-KZ" : "ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const TREND_UI = {
  up: { Icon: TrendingUp, labelKey: "parent.trend.up", color: "text-mint-700" },
  flat: { Icon: Minus, labelKey: "parent.trend.flat", color: "text-ink/70" },
  down: { Icon: TrendingDown, labelKey: "parent.trend.down", color: "text-coral-600" },
} as const;

const panel = "flex min-w-0 flex-col gap-4 rounded-blob bg-white p-4 shadow-clay-soft sm:p-6";
const control = "flex min-h-12 items-center justify-center rounded-xl px-4 py-2 button-sm motion-safe:transition-transform motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";
const field = "min-h-12 min-w-0 rounded-xl border border-brand-200 bg-white px-3 py-2 body-3 text-ink hover:border-brand-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60";

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-2 rounded-xl bg-brand-50 p-3">
      <dt className="caption-2 text-ink/70">{label}</dt>
      <dd className="title-1 break-words text-ink">{children}</dd>
    </div>
  );
}

function SectionSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="space-y-3">
      <div aria-hidden="true" className="h-3 w-24 rounded bg-brand-100" />
      <div aria-hidden="true" className="h-16 rounded-xl bg-brand-50" />
    </div>
  );
}

function RecommendationContent({ recommendation }: { recommendation: Recommendation }) {
  return (
    <div className="space-y-2">
      <h3 className="title-2 text-ink">{recommendation.title}</h3>
      <p className="body-3 text-ink">{recommendation.how}</p>
      <p className="body-6 text-ink/70">{recommendation.why}</p>
    </div>
  );
}

function ReadingAndScreeningCard({
  profile,
  profileError,
  screening,
  screeningError,
}: {
  profile: ReadingProfile | null;
  profileError: string;
  screening: Screening | null;
  screeningError: string;
}) {
  const { t } = useLang();
  const metrics = screening?.metrics;
  const trendSource = metrics?.wcpm_trend ?? profile?.wcpm_trend ?? null;
  const trend = trendSource ? TREND_UI[trendSource] : null;
  const speedValue = metrics?.wcpm_latest ?? profile?.avg_wcpm ?? null;

  return (
    <section className={panel}>
      <h2 className="heading-6 text-ink">{t("parent.screening.title")}</h2>
      {screeningError && !screening ? (
        <p role="status" className="body-6 text-coral-600">{screeningError}</p>
      ) : profileError && !profile ? (
        <p role="status" className="body-6 text-coral-600">{profileError}</p>
      ) : !screening && !profile ? (
        <SectionSkeleton label={t("parent.loading.screening")} />
      ) : (
        <>
          {(speedValue != null || profile?.accuracy != null || metrics?.reread_avg_gain != null) && (
            <>
              <p id="screening-score-source" className="body-6 text-ink/70">{t("parent.profile.estimates")}</p>
              <dl aria-describedby="screening-score-source" className="grid gap-2 sm:grid-cols-3">
                {speedValue != null && (
                  <Metric label={t("parent.metric.speed")}>
                    {speedValue} <span className="caption-2">{t("parent.profile.wcpm")}</span>
                    {trend && metrics?.wcpm_first != null && metrics?.wcpm_latest != null ? (
                      <span className="block caption-2 text-ink/70">
                        {t("parent.metric.speedChange", {
                          from: metrics.wcpm_first,
                          to: metrics.wcpm_latest,
                          trend: t(trend.labelKey),
                        })}
                      </span>
                    ) : trend ? (
                      <span className={`ml-2 inline-flex items-center gap-1 caption-1 ${trend.color}`}>
                        <trend.Icon className="h-4 w-4" aria-hidden="true" /> {t(trend.labelKey)}
                      </span>
                    ) : null}
                  </Metric>
                )}
                {profile?.accuracy != null && (
                  <Metric label={t("parent.profile.accuracy")}>{Math.round(profile.accuracy)}%</Metric>
                )}
                <Metric label={t("parent.metric.reread")}>
                  {metrics?.reread_avg_gain != null ? (
                    <>
                      {metrics.reread_avg_gain >= 0 && "+"}{metrics.reread_avg_gain}{" "}
                      <span className="caption-2">{t("parent.profile.wcpm")} · {t("parent.metric.texts", { n: metrics.reread_texts })}</span>
                    </>
                  ) : (
                    <span className="body-6 text-ink/70">{t("parent.metric.noReread")}</span>
                  )}
                </Metric>
              </dl>
            </>
          )}

          {profile?.level && (
            <p className="body-2 text-brand-700">{t(`parent.profile.level.${profile.level}`)}</p>
          )}

          {!screening ? (
            <SectionSkeleton label={t("parent.loading.screening")} />
          ) : screening.status === "insufficient_data" ? (
            <p className="body-3 text-ink/70">{screening.summary}</p>
          ) : (
            <>
              <div className="space-y-3 rounded-xl bg-brand-50 p-4">
                <p className="body-3 text-ink">{screening.summary}</p>
                {screening.strengths.length > 0 && (
                  <ul className="space-y-2">
                    {screening.strengths.map((strength, index) => (
                      <li key={index} className="flex gap-2 body-6 text-ink">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint-700" aria-hidden="true" />
                        {strength}
                      </li>
                    ))}
                  </ul>
                )}
                {screening.concerns.length > 0 && (
                  <ul className="space-y-2">
                    {screening.concerns.map((concern, index) => (
                      <li key={index} className="flex gap-2 body-6 text-ink">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-coral-600" aria-hidden="true" />
                        {concern}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {screening.recommendations.length > 1 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {screening.recommendations.slice(1).map((recommendation, index) => (
                    <RecommendationContent key={index} recommendation={recommendation} />
                  ))}
                </div>
              )}
              <p className="caption-2 text-ink/70">
                {t("parent.screening.disclaimer")}
                {screening.source === "fallback" && ` ${t("parent.screening.auto")}`}
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

export default function ParentDashboard({ onLogout }: { onLogout: () => void }) {
  const { lang, t } = useLang();
  // Effects below load data once; they read the current t through a ref so a
  // language switch does not refetch.
  const tRef = useRef(t);
  tRef.current = t;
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

  const [profile, setProfile] = useState<ReadingProfile | null>(null);
  const [profileError, setProfileError] = useState("");

  const [screening, setScreening] = useState<Screening | null>(null);
  const [screeningError, setScreeningError] = useState("");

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
              : tRef.current("parent.error.load"),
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

  useEffect(() => {
    if (!overview) return;
    let cancelled = false;
    void getReadingProfile(getParentToken() ?? "")
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setProfileError(err instanceof ApiError ? err.message : tRef.current("parent.error.profile"));
      });
    return () => { cancelled = true; };
  }, [overview]);

  useEffect(() => {
    if (!overview) return;
    let cancelled = false;
    void getScreening(lang === "kk" ? "kk" : "ru")
      .then((data) => {
        if (!cancelled) setScreening(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setScreeningError(err instanceof ApiError ? err.message : tRef.current("parent.error.screening"));
      });
    return () => { cancelled = true; };
  }, [overview, lang]);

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
      setPinErr(t("parent.pin.invalid"));
      return;
    }
    setPinBusy(true);
    try {
      await changePin(pin);
      setPinMsg(t("parent.pin.saved", { pin }));
      setPin("");
    } catch (err) {
      setPinErr(err instanceof ApiError ? err.message : t("parent.pin.error"));
    } finally {
      setPinBusy(false);
    }
  };

  const handleChangeCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeMsg("");
    setCodeErr("");
    if (!/^[A-Za-z0-9]{6,32}$/.test(code)) {
      setCodeErr(t("parent.code.invalid"));
      return;
    }
    setCodeBusy(true);
    try {
      await changeCode(code);
      setCodeMsg(t("parent.code.saved"));
      setCode("");
    } catch (err) {
      setCodeErr(err instanceof ApiError ? err.message : t("parent.code.error"));
    } finally {
      setCodeBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <SectionSkeleton label={t("parent.loading.data")} />
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div key={index} aria-hidden="true" className="h-24 rounded-2xl bg-brand-50" />
          ))}
        </div>
      </main>
    );
  }

  if (!overview) {
    return (
      <main className="mx-auto max-w-lg px-4 py-8">
        <section className={panel}>
          <h1 className="heading-5 text-ink">{t("parent.title")}</h1>
          <p role="alert" className="body-3 text-coral-600">{loadError || t("parent.error.load")}</p>
          <button type="button" onClick={handleLogout} className={`${control} self-start bg-brand-50 text-brand-700 hover:bg-brand-100`}>{t("parent.logout")}</button>
        </section>
      </main>
    );
  }

  const axis = buildDayAxis(ACTIVITY_WINDOW_DAYS);
  const activeSet = new Set(overview.activity_dates);
  const streak = streakFromDays(overview.activity_dates);
  const recommendation = screening?.recommendations[0];
  const hasDifficulties = !!(profile?.top_missed_words.length || profile?.problem_letters.length);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="heading-4 text-ink">{t("parent.title")}</h1>
          <div className="mt-3 flex items-center gap-3">
            <Avatar avatar={overview.avatar} className="h-12 w-12 shrink-0 rounded-xl bg-brand-100" alt="" />
            <div className="min-w-0 break-words">
              <p className="title-2 text-ink">
                {overview.name === "Ученик" ? t("profile.name.default") : overview.name}
              </p>
              <p className="caption-2 text-ink/70">@{overview.nick} · {formatCreatedAt(overview.created_at, lang)}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <LangSwitch />
          <button
            type="button"
            onClick={() => window.print()}
            className={`${control} gap-2 border border-slate-200 bg-white text-ink hover:bg-brand-50`}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {t("parent.printReport")}
          </button>
          <button type="button" onClick={handleLogout} className={`${control} bg-brand-50 text-brand-700 hover:bg-brand-100`}>{t("parent.logout")}</button>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <section className={panel}>
          <h2 className="flex items-center gap-2 heading-6 text-ink">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" /> {t("parent.section.stats")}
          </h2>
          <dl className="space-y-2">
            {[
              [t("profile.progress.pages"), overview.stats.adapted],
              [t("profile.progress.cards"), overview.stats.flipped],
              [t("profile.progress.audio"), overview.stats.listened],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <dt className="body-3 text-ink/70">{label}</dt>
                <dd className="title-2 tabular-nums text-ink">{value}</dd>
              </div>
            ))}
            {profile && (
              <div className="flex items-baseline justify-between gap-3">
                <dt className="body-3 text-ink/70">{t("parent.profile.title")}</dt>
                <dd className="title-2 tabular-nums text-ink">{profile.sessions_count}</dd>
              </div>
            )}
          </dl>
        </section>

        <section className={panel}>
          <h2 className="flex items-center gap-2 heading-6 text-ink">
            <BookOpen className="h-5 w-5 shrink-0 text-brand-700" /> {t("parent.profile.missedWords")}
          </h2>
          {profileError ? (
            <p role="status" className="body-6 text-coral-600">{profileError}</p>
          ) : !profile ? (
            <SectionSkeleton label={t("parent.loading.profile")} />
          ) : hasDifficulties ? (
            <div className="space-y-3" aria-describedby="difficulties-source">
              {profile.top_missed_words.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {profile.top_missed_words.slice(0, 8).map((word) => (
                    <li key={word} className="max-w-full break-words rounded-lg bg-coral-50 px-2 py-1 body-5 text-coral-600">{word}</li>
                  ))}
                </ul>
              )}
              {profile.problem_letters.length > 0 && (
                <p className="body-6 text-ink">{t("parent.profile.letters")} · {profile.problem_letters.join(", ")}</p>
              )}
              <p id="difficulties-source" className="caption-2 text-ink/70">{t("parent.profile.estimates")}</p>
            </div>
          ) : (
            <p className="body-3 text-ink/70">
              {profile.assessed_sessions_count > 0
                ? t("parent.profile.noHardWords")
                : t(profile.sessions_count > 0 ? "parent.profile.unmeasured" : "parent.profile.empty")}
            </p>
          )}
        </section>

        <section className={`${panel} border border-brand-200`}>
          <h2 className="flex items-center gap-2 heading-6 text-ink">
            <Lightbulb className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" /> {t("parent.section.home")}
          </h2>
          {screeningError ? (
            <p role="status" className="body-6 text-coral-600">{screeningError}</p>
          ) : !screening ? (
            <SectionSkeleton label={t("parent.loading.screening")} />
          ) : recommendation ? (
            <RecommendationContent recommendation={recommendation} />
          ) : (
            <p className="body-3 text-ink/70">{t("parent.profile.empty")}</p>
          )}
        </section>
      </div>

      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 heading-6 text-ink">
            <Clock className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" /> {t("parent.section.activity")}
          </h2>
          <p className="caption-1 text-ink/70">{t("parent.activity.streak", { n: streak })}</p>
        </div>
        <figure className="space-y-2">
          <figcaption className="caption-2 text-ink/70">{t("parent.activity.window", { n: ACTIVITY_WINDOW_DAYS })}</figcaption>
          <div className="flex items-end gap-1" aria-hidden="true">
            {axis.map((day) => (
              <div key={day} title={day} className={`h-8 flex-1 rounded ${activeSet.has(day) ? "bg-brand-500" : "bg-brand-100"}`} />
            ))}
          </div>
          <p className="sr-only">{axis.filter((day) => activeSet.has(day)).join(", ")}</p>
        </figure>
        <p className="body-6 text-ink/70">{t("parent.activity.total", { n: overview.history_count })}</p>
        {screening?.status === "ok" && (
          <p className="body-6 text-ink/70">
            {t("parent.activity.week", { n: screening.metrics.sessions_last_7d, days: screening.metrics.distinct_days })}
            {screening.metrics.days_since_last != null &&
              ` · ${screening.metrics.days_since_last === 0 ? t("parent.activity.lastToday") : t("parent.activity.lastDays", { n: screening.metrics.days_since_last })}`}
          </p>
        )}
      </section>

      <ReadingAndScreeningCard
        profile={profile}
        profileError={profileError}
        screening={screening}
        screeningError={screeningError}
      />

      <section className={panel}>
        <h2 className="flex items-center gap-2 heading-6 text-ink">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-mint-700" aria-hidden="true" />
          {t("parent.lessons.title")}
        </h2>
        {overview.completed_lessons && overview.completed_lessons.length > 0 ? (
          <ul className="space-y-2">
            {overview.completed_lessons.map((lesson) => (
              <li
                key={lesson.adaptation_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="body-4 truncate text-ink">{lesson.title}</p>
                  <p className="caption-4 text-ink/60">
                    {formatCreatedAt(lesson.completed_at, lang)} · {lesson.language === "kk" ? "ҚАЗ" : "РУС"}
                  </p>
                </div>
                <span className="button-xsm shrink-0 rounded-full bg-mint-100 px-3 py-1 text-mint-700">
                  {lesson.total_count > 0
                    ? t("parent.lessons.score", {
                        correct: lesson.correct_count,
                        total: lesson.total_count,
                      })
                    : t("parent.lessons.done")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="body-3 text-ink/70">{t("parent.lessons.empty")}</p>
        )}
      </section>

      <section className={`${panel} print:hidden`}>
        <h2 className="flex items-center gap-2 heading-6 text-ink">
          <ShieldCheck className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" /> {t("parent.section.manage")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <form onSubmit={handleChangePin} className="flex min-w-0 flex-col gap-2">
            <label htmlFor="parent-new-pin" className="title-3 text-ink">{t("parent.pin.title")}</label>
            <div className="flex gap-2">
              <input
                id="parent-new-pin"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                maxLength={4}
                placeholder="0000"
                disabled={pinBusy}
                className={`${field} w-24 text-center tracking-widest`}
              />
              <button type="submit" disabled={pinBusy || pin.length !== 4} className={`${control} bg-brand-500 text-white enabled:hover:bg-brand-600`}>
                {pinBusy ? t("parent.saving") : t("parent.save")}
              </button>
            </div>
            {pinMsg && <p role="status" className="body-6 text-mint-700">{pinMsg}</p>}
            {pinErr && <p role="alert" className="body-6 text-coral-600">{pinErr}</p>}
          </form>

          <form onSubmit={handleChangeCode} className="flex min-w-0 flex-col gap-2">
            <label htmlFor="parent-new-code" className="title-3 text-ink">{t("parent.code.title")}</label>
            <div className="flex gap-2">
              <input
                id="parent-new-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                maxLength={32}
                placeholder={t("parent.code.placeholder")}
                disabled={codeBusy}
                className={`${field} w-full flex-1`}
              />
              <button type="submit" disabled={codeBusy || code.trim().length < 6} className={`${control} bg-brand-500 text-white enabled:hover:bg-brand-600`}>
                {codeBusy ? t("parent.saving") : t("parent.save")}
              </button>
            </div>
            {codeMsg && <p role="status" className="body-6 text-mint-700">{codeMsg}</p>}
            {codeErr && <p role="alert" className="body-6 text-coral-600">{codeErr}</p>}
          </form>
        </div>
        <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-6">
          <a href="/privacy" className="body-4 self-start font-semibold text-brand-600 underline underline-offset-2">
            {t("privacy.title")}
          </a>
          <DeleteAccount confirmWith="nick" nick={overview.nick} onDelete={deleteChildAccount} onDeleted={handleLogout} />
        </div>
      </section>
    </main>
  );
}
