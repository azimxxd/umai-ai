"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Camera, House, LayoutGrid, UserRound } from "lucide-react";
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
        className="h-24"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      />
      <nav
        aria-label={t("nav.aria")}
        className="fixed left-1/2 z-50 flex -translate-x-1/2 gap-1 rounded-blob bg-white/95 p-2 shadow-clay-soft backdrop-blur"
        style={{ bottom: "calc(1rem + env(safe-area-inset-bottom))" }}
      >
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-[4.25rem] flex-col items-center gap-0.5 rounded-2xl px-3 py-2 text-xs font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                active
                  ? "bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-clay"
                  : "text-ink/60 hover:bg-brand-50 hover:text-brand-600"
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
