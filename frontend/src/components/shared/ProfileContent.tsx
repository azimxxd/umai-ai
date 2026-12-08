"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  BookOpen,
  Flame,
  GraduationCap,
  Headphones,
  HelpCircle,
  Layers,
  Medal,
  Mic,
  Moon,
  Pencil,
  Settings2,
  Sparkles,
  Star,
  Trophy,
  Type,
  Volume2,
} from "@/components/icons";
import {
  AVATARS,
  BADGES,
  getLevel,
  getProfile,
  getStats,
  PAGES_PER_LEVEL,
  saveProfile,
  type Stats,
  type UserProfile,
} from "@/lib/profile";
import { getActivity } from "@/lib/activity";
import { getReadingSettings, saveReadingSettings, type ReadingSettings } from "@/lib/reading";
import { applySettings, getSettings, saveSettings, type AppSettings } from "@/lib/settings";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import { startTutorial } from "@/lib/tutorial";
import LangSwitch from "@/components/shared/LangSwitch";
import Avatar from "@/components/shared/Avatar";
import DeleteAccount from "@/components/shared/DeleteAccount";
import { deleteMe } from "@/lib/authApi";
import { clearToken, isAuthed, wipeLocalAccount } from "@/lib/auth";

const RATE_OPTIONS: ReadingSettings["rate"][] = [0.75, 1, 1.25];
const FONT_SIZE_OPTIONS: AppSettings["appFontSize"][] = [1, 2, 3];

const BADGE_ICONS: Record<string, typeof Star> = {
  "first-page": Star,
  "five-pages": Trophy,
  "ten-flips": Medal,
  listener: Award,
  "streak-3": Flame,
  "streak-7": Flame,
  "quiz-master": GraduationCap,
  reader: BookOpen,
  "speech-5": Mic,
  "speech-master": Sparkles,
};

const card = "rounded-3xl bg-white p-6 shadow-clay-soft";
const focusRing = "focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300";

export default function ProfileContent({ wide = false }: { wide?: boolean }) {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [readingSettings, setReadingSettings] = useState<ReadingSettings | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const tick = useProfileTick();
  const { t } = useLang();

  useEffect(() => {
    setProfile(getProfile());
    setStats(getStats());
    setReadingSettings(getReadingSettings());
    setAppSettings(getSettings());
  }, [tick]);

  if (!profile || !stats || !readingSettings || !appSettings) {
    return (
      <div className={`grid gap-6 ${wide ? "lg:grid-cols-2" : ""}`} aria-busy="true">
        <div className="h-72 animate-pulse rounded-3xl bg-white" />
        <div className="h-72 animate-pulse rounded-3xl bg-white" />
      </div>
    );
  }

  const RATE_LABELS: Record<ReadingSettings["rate"], string> = {
    0.75: t("settings.rate.slow"),
    1: t("settings.rate.normal"),
    1.25: t("settings.rate.fast"),
  };
  const FONT_SIZE_LABELS: Record<AppSettings["appFontSize"], string> = {
    1: t("settings.fontSize.a"),
    2: t("settings.fontSize.aa"),
    3: t("settings.fontSize.aaa"),
  };
  const PROGRESS_ROWS = [
    { key: "adapted" as const, label: t("profile.progress.pages"), icon: BookOpen, tint: "bg-mint-50 text-mint-700" },
    { key: "flipped" as const, label: t("profile.progress.cards"), icon: Layers, tint: "bg-sky-50 text-sky-500" },
    { key: "listened" as const, label: t("profile.progress.audio"), icon: Headphones, tint: "bg-brand-50 text-brand-600" },
  ];

  const { level, progressPct } = getLevel(stats);
  const activity = getActivity();
  const badges = BADGES.map((b) => ({ ...b, isEarned: b.earned(stats, activity) }));
  const earnedCount = badges.filter((b) => b.isEarned).length;

  const update = (next: UserProfile) => {
    setProfile(next);
    saveProfile(next);
  };
  const updateRate = (rate: ReadingSettings["rate"]) => {
    const next = { ...readingSettings, rate };
    setReadingSettings(next);
    saveReadingSettings(next);
  };
  const updateAppSettings = (patch: Partial<AppSettings>) => {
    const next = { ...appSettings, ...patch };
    setAppSettings(next);
    saveSettings(next);
    applySettings(next);
  };

  const identity = (
    <section aria-label={t("profile.avatar.aria")} className={`${card} flex flex-col gap-6`}>
      <div className="flex items-center gap-4">
        <div
          className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-sunny-100 ring-4 ring-brand-100"
          role="img"
          aria-label={t("profile.avatar.display", { a: profile.avatar })}
        >
          <Avatar avatar={profile.avatar} className="h-full w-full" alt="" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          {editingName ? (
            <input
              autoFocus
              defaultValue={profile.name}
              maxLength={24}
              aria-label={t("profile.name.editAria")}
              onBlur={(e) => {
                update({ ...profile, name: e.target.value.trim() || t("profile.name.default") });
                setEditingName(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              className="heading-5 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-ink focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              aria-label={t("profile.name.editHint", {
                name: profile.name === "Ученик" ? t("profile.name.default") : profile.name,
              })}
              className={`heading-5 -ml-2 flex min-h-11 items-center gap-2 rounded-xl px-2 text-left text-ink transition hover:bg-slate-100 ${focusRing}`}
            >
              <span className="truncate">
                {profile.name === "Ученик" ? t("profile.name.default") : profile.name}
              </span>
              <Pencil className="h-4 w-4 shrink-0 text-ink/50" aria-hidden="true" />
            </button>
          )}
          <p className="body-5 flex items-center gap-1 text-ink/70">
            <Star className="h-4 w-4 text-sunny-500" aria-hidden="true" />
            {t("home.level", { level })}
          </p>
        </div>
      </div>

      <div aria-label={t("profile.level.aria")}>
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t("profile.level.title")}
          className="h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className="h-full origin-left rounded-full bg-brand-500 transition-transform duration-500"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
        <p className="caption-2 mt-2 text-ink/60">
          {t("profile.level.pagesLeft", {
            n: PAGES_PER_LEVEL - (stats.adapted % PAGES_PER_LEVEL),
            level: level + 1,
          })}
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label={t("login.avatar.aria")}
        className="grid grid-cols-6 gap-2 border-t border-slate-100 pt-6"
      >
        {AVATARS.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={profile.avatar === a}
            aria-label={t("login.avatar.aria.one", { a })}
            onClick={() => update({ ...profile, avatar: a })}
            className={`aspect-square w-full min-w-11 overflow-hidden rounded-2xl transition active:scale-95 ${focusRing} ${
              profile.avatar === a ? "bg-brand-50 ring-2 ring-brand-500" : "bg-slate-50 hover:bg-brand-50"
            }`}
          >
            <Avatar avatar={a} className="h-full w-full" alt="" />
          </button>
        ))}
      </div>
    </section>
  );

  const progress = (
    <section aria-label={t("profile.progress.aria")} className={card}>
      <h2 className="heading-6 mb-4 text-ink">{t("profile.progress.title")}</h2>
      <ul className="flex flex-col divide-y divide-slate-100">
        {PROGRESS_ROWS.map(({ key, label, icon: Icon, tint }) => (
          <li key={key} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tint}`}>
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="body-2 flex-1 text-ink">{label}</span>
            <span className="heading-6 tabular-nums text-ink">{stats[key]}</span>
          </li>
        ))}
      </ul>
    </section>
  );

  const badgeGrid = (
    <section aria-label={t("profile.badges.aria")} className={card}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="heading-6 text-ink">{t("profile.badges.title")}</h2>
        <span className="caption-1 text-ink/60">
          {t("profile.badges.count", { n: earnedCount, total: badges.length })}
        </span>
      </div>
      <ul className="grid grid-cols-4 gap-3">
        {badges.map((b) => {
          const Icon = BADGE_ICONS[b.id] ?? Star;
          const label = t(`badge.${b.id}`);
          return (
            <li
              key={b.id}
              className="flex flex-col items-center gap-2 text-center"
              aria-label={`${label}: ${b.isEarned ? t("profile.badges.earned") : t("profile.badges.notEarned")}`}
            >
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                  b.isEarned ? "bg-sunny-100 text-sunny-500" : "bg-slate-100 text-slate-400"
                }`}
              >
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className={`caption-4 ${b.isEarned ? "text-ink" : "text-ink/50"}`}>{label}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const segmented = (selected: boolean) =>
    `min-h-11 rounded-xl px-3 py-2 text-sm font-semibold transition active:scale-[0.98] ${focusRing} ${
      selected ? "bg-brand-500 text-white" : "bg-slate-100 text-ink hover:bg-slate-200"
    }`;

  const toggle = (on: boolean, label: string, onClick: () => void) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`relative h-8 w-14 shrink-0 rounded-full transition ${focusRing} ${on ? "bg-brand-500" : "bg-slate-300"}`}
    >
      <span
        className={`absolute left-0 top-1 h-6 w-6 rounded-full bg-white shadow-clay-soft transition-transform ${
          on ? "translate-x-7" : "translate-x-1"
        }`}
      />
    </button>
  );

  const settings = (
    <section aria-label={t("settings.aria")} className={`${card} flex flex-col gap-6`}>
      <h2 className="heading-6 flex items-center gap-2 text-ink">
        <Settings2 className="h-5 w-5 text-ink/60" aria-hidden="true" />
        {t("settings.title")}
      </h2>

      <div>
        <p className="body-4 mb-2 flex items-center gap-2 text-ink/70">
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          {t("settings.rate.title")}
        </p>
        <div role="radiogroup" aria-label={t("settings.rate.title")} className="grid grid-cols-3 gap-2">
          {RATE_OPTIONS.map((rate) => (
            <button
              key={rate}
              type="button"
              role="radio"
              aria-checked={readingSettings.rate === rate}
              onClick={() => updateRate(rate)}
              className={segmented(readingSettings.rate === rate)}
            >
              {RATE_LABELS[rate]}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="body-4 mb-2 flex items-center gap-2 text-ink/70">
          <Type className="h-4 w-4" aria-hidden="true" />
          {t("settings.fontSize.title")}
        </p>
        <div role="radiogroup" aria-label={t("settings.fontSize.title")} className="grid grid-cols-3 gap-2">
          {FONT_SIZE_OPTIONS.map((size) => (
            <button
              key={size}
              type="button"
              role="radio"
              aria-checked={appSettings.appFontSize === size}
              onClick={() => updateAppSettings({ appFontSize: size })}
              className={segmented(appSettings.appFontSize === size)}
            >
              {FONT_SIZE_LABELS[size]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col divide-y divide-slate-100">
        <div className="flex min-h-14 items-center justify-between gap-3 pb-3">
          <p className="body-4 text-ink/70">{t("settings.reduceMotion")}</p>
          {toggle(appSettings.reduceMotion, t("settings.reduceMotion"), () =>
            updateAppSettings({ reduceMotion: !appSettings.reduceMotion }),
          )}
        </div>
        <div className="flex min-h-14 items-center justify-between gap-3 pt-3">
          <p className="body-4 flex items-center gap-2 text-ink/70">
            <Moon className="h-4 w-4" aria-hidden="true" />
            {t("settings.darkTheme")}
          </p>
          {toggle(appSettings.darkTheme, t("settings.darkTheme"), () =>
            updateAppSettings({ darkTheme: !appSettings.darkTheme }),
          )}
        </div>
      </div>

      {!wide && (
        // TutorialOverlay only mounts on Home; startTutorial() sets a force-open
        // flag so it reopens there.
        <button
          type="button"
          onClick={() => {
            startTutorial();
            router.push("/");
          }}
          className={`button-sm flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-ink transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] ${focusRing}`}
        >
          <HelpCircle className="h-4 w-4 text-brand-600" aria-hidden="true" />
          {t("tutorial.replay")}
        </button>
      )}
    </section>
  );

  const account = isAuthed() ? (
    <section aria-label={t("account.delete.title")} className={`${card} flex flex-col gap-3`}>
      <a href="/privacy" className="body-4 font-semibold text-brand-600 underline underline-offset-2">
        {t("privacy.title")}
      </a>
      <button
        type="button"
        onClick={() => {
          clearToken();
          window.location.replace("/login");
        }}
        className={`button-sm flex min-h-12 w-full items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 text-ink transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] ${focusRing}`}
      >
        {t("profile.logout")}
      </button>
      <DeleteAccount
        confirmWith="pin"
        onDelete={deleteMe}
        onDeleted={() => {
          wipeLocalAccount();
          window.location.replace("/login");
        }}
      />
    </section>
  ) : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className={`${wide ? "heading-4" : "heading-5"} text-ink`}>{t("profile.title")}</h1>
        <LangSwitch />
      </div>
      {wide ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(320px,0.9fr)_1.1fr]">
          <div className="flex flex-col gap-6">
            {identity}
            {progress}
          </div>
          <div className="flex flex-col gap-6">
            {badgeGrid}
            {settings}
            {account}
          </div>
        </div>
      ) : (
        <>
          {identity}
          {progress}
          {badgeGrid}
          {settings}
          {account}
        </>
      )}
    </div>
  );
}
