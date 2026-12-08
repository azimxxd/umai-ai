"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Camera, House, LayoutGrid, UserRound } from "@/components/icons";
import { useLang } from "@/lib/i18n";

export default function BottomNav() {
  const pathname = usePathname();
  const { t } = useLang();

  const ITEMS = [
    { href: "/", label: t("nav.home"), icon: House },
    { href: "/dashboard", label: t("nav.read"), icon: Camera },
    { href: "/cards", label: t("nav.play"), icon: LayoutGrid },
    { href: "/profile", label: t("nav.me"), icon: UserRound },
  ];

  return (
    <>
      {/* Reserves scroll space under fixed nav so page content never hides
       * behind it. Height mirrors the nav's own footprint (padding + pill +
       * bottom offset) plus the safe-area inset for notched devices. */}
      <div
        aria-hidden="true"
        className="h-24 print:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      />
      <nav
        aria-label={t("nav.aria")}
        className="fixed left-1/2 z-50 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 gap-1 rounded-3xl bg-white/90 p-2 shadow-clay backdrop-blur-md print:hidden"
        style={{ bottom: "calc(1rem + env(safe-area-inset-bottom))" }}
      >
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`button-xsm flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-2xl px-2.5 py-2 text-[11px] leading-tight transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 sm:px-3 sm:text-xs ${
                active
                  ? "bg-brand-50 text-brand-700"
                  : "text-ink/60 hover:bg-paper hover:text-ink"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
