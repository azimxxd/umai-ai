"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Camera,
  ChevronRight,
  HelpCircle,
  House,
  LayoutGrid,
  Star,
  UserRound,
} from "lucide-react";
import {
  getLevel,
  getProfile,
  getStats,
  PAGES_PER_LEVEL,
  type Stats,
  type UserProfile,
} from "@/lib/profile";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import { startTutorial } from "@/lib/tutorial";
import Avatar from "@/components/shared/Avatar";

export default function DesktopShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const tick = useProfileTick();
  const { t } = useLang();

  const NAV_ITEMS = [
    { href: "/", label: t("nav.home"), icon: House },
    { href: "/dashboard", label: t("nav.read"), icon: Camera },
    { href: "/cards", label: t("nav.play"), icon: LayoutGrid },
    { href: "/profile", label: t("nav.me"), icon: UserRound },
  ];

  // Re-read on every route change so name / avatar / level stay fresh
  // after edits on the profile screen and new adaptations.
  useEffect(() => {
    setProfile(getProfile());
    setStats(getStats());
  }, [pathname, tick]);

  const level = stats ? getLevel(stats) : { level: 1, progressPct: 0 };
  const pagesLeft = stats
    ? PAGES_PER_LEVEL - (stats.adapted % PAGES_PER_LEVEL)
    : PAGES_PER_LEVEL;

  return (
    <div className="flex min-h-screen">
      {/* ---------- Sidebar ---------- */}
      <aside className="sticky top-0 flex h-screen w-64 flex-shrink-0 flex-col justify-between bg-ink p-6">
        <div>
          <Link
            href="/"
            className="mb-10 inline-block rounded-2xl text-2xl font-black tracking-tight focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            aria-label={t("nav.logoHome")}
          >
            <span className="text-white">Umai</span>
            <span className="text-sunny-400">.AI</span>
          </Link>

          <nav aria-label={t("nav.aria")} className="flex flex-col gap-2">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                    active
                      ? "bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-clay"
                      : "text-white/90 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-3">
          {/* Mini level card */}
          <div className="rounded-blob bg-white/10 p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-extrabold uppercase tracking-wide text-white/90">
                {t("nav.level")}
              </p>
              <p className="flex items-center gap-1 text-sm font-black text-sunny-400">
                <Star className="h-4 w-4 fill-sunny-400" aria-hidden="true" />
                {level.level}
              </p>
            </div>
            <div
              role="progressbar"
              aria-valuenow={level.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t("profile.level.title")}
              className="h-2.5 overflow-hidden rounded-full bg-white/15"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-sunny-400 to-sunny-500 transition-all duration-500"
                style={{ width: `${level.progressPct}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-bold text-white/90">
              {t("nav.pagesLeft", { n: pagesLeft, level: level.level + 1 })}
            </p>
          </div>

          {/* Replay onboarding tutorial — TutorialOverlay only mounts on
              Home, so navigate there; startTutorial()'s force-open flag
              makes it reopen once Home's copy mounts. */}
          <button
            type="button"
            onClick={() => {
              startTutorial();
              router.push("/");
            }}
            className="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-extrabold text-white/90 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
            {t("tutorial.replay")}
          </button>
        </div>
      </aside>

      {/* ---------- Main area ---------- */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 bg-white px-8 py-4 shadow-clay-soft">
          <p className="truncate text-lg font-extrabold text-ink">
            {t("nav.hello", { name: profile?.name ?? "друг" })}{" "}
            <span aria-hidden="true">{profile?.avatar ?? "🦊"}</span>
          </p>
          <Link
            href="/profile"
            className="flex flex-shrink-0 items-center gap-2 rounded-2xl bg-brand-50 px-4 py-2 text-sm font-extrabold text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <span
              className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-sunny-400 to-sunny-500 text-lg shadow-clay-sunny"
              aria-hidden="true"
            >
              <Avatar avatar={profile?.avatar ?? "🦊"} className="h-full w-full" alt="" />
            </span>
            {t("nav.profileLink")}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </header>
        <div className="bg-confetti flex-1">{children}</div>
      </div>
    </div>
  );
}
