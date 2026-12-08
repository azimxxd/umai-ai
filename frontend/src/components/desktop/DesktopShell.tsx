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
} from "@/components/icons";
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
      <aside className="sticky top-0 flex h-[calc(100dvh-3.5rem)] max-h-screen min-h-0 w-60 flex-shrink-0 flex-col justify-between overflow-y-auto bg-white p-5 shadow-clay-soft xl:w-64 print:hidden">
        <div>
          <Link
            href="/"
            className="heading-5 mb-6 inline-block rounded-xl tracking-tight focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            aria-label={t("nav.logoHome")}
          >
            <span className="text-ink">Umai</span>
            <span className="text-brand-500">.AI</span>
          </Link>

          <nav aria-label={t("nav.aria")} className="flex flex-col gap-1.5">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`button-md flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                    active
                      ? "bg-brand-50 text-brand-700"
                      : "text-ink/70 hover:bg-paper hover:text-ink"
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
          <div className="rounded-2xl bg-paper p-4">
            <p className="caption-3 mb-3 text-ink/60">
              {t("nav.level")}
            </p>
            <ProgressPath stats={sidebarStats} variant="compact" />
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
            className="button-sm flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-ink/70 transition hover:bg-paper hover:text-ink active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
            {t("tutorial.replay")}
          </button>
        </div>
      </aside>

      {/* ---------- Main area ---------- */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 px-8 pt-6 print:hidden">
          <p className="heading-6 truncate text-ink">
            {t("nav.hello", { name: profile?.name && profile.name !== "Ученик" ? profile.name : t("profile.name.default") })}
          </p>
          <Link
            href="/profile"
            className="button-sm flex min-h-12 flex-shrink-0 items-center gap-2 rounded-2xl bg-white px-3 py-2 text-ink shadow-clay-soft transition hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <span
              className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-sunny-100"
              aria-hidden="true"
            >
              <Avatar avatar={profile?.avatar ?? "🦊"} className="h-full w-full" alt="" />
            </span>
            {t("nav.profileLink")}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </header>
        <main id="main" className="flex-1">{children}</main>
      </div>
    </div>
  );
}
