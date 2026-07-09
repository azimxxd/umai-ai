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
  UserRound,
} from "lucide-react";
import { getProfile, getStats, type Stats, type UserProfile } from "@/lib/profile";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import { startTutorial } from "@/lib/tutorial";
import Avatar from "@/components/shared/Avatar";
import ProgressPath from "@/components/shared/ProgressPath";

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

  const sidebarStats = stats ?? { adapted: 0, flipped: 0, listened: 0 };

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
          {/* Mini growth path — same visual metaphor as Home, just compact. */}
          <div className="rounded-blob bg-white/10 p-5">
            <p className="mb-3 text-xs font-extrabold uppercase tracking-wide text-white/90">
              {t("nav.level")}
            </p>
            <ProgressPath stats={sidebarStats} variant="compact" tone="dark" />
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
