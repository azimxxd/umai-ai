"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Mic,
  RotateCcw,
  Sparkles,
  Wind,
} from "lucide-react";
import { useLang } from "@/lib/i18n";
import BottomNav from "@/components/mobile/BottomNav";
import GameTile, { type GameTileProps } from "@/components/shared/GameTile";

export default function MobileCards({ hideNav = false }: { hideNav?: boolean }) {
  const { t } = useLang();

  const speechTiles: GameTileProps[] = [
    {
      href: "/speech/twisters",
      label: t("cards.tile.twisters"),
      icon: Mic,
      gradient: "from-coral-400 to-coral-500 shadow-clay-coral",
      textClass: "text-white",
    },
    {
      href: "/speech/warmup",
      label: t("cards.tile.warmup"),
      icon: Sparkles,
      gradient: "from-coral-400 to-coral-500 shadow-clay-coral",
      textClass: "text-white",
    },
    {
      href: "/speech/breath",
      label: t("cards.tile.breath"),
      icon: Wind,
      gradient: "from-coral-400 to-coral-500 shadow-clay-coral",
      textClass: "text-white",
    },
  ];

  const cardTiles: GameTileProps[] = [
    {
      href: "/cards/practice",
      label: t("cards.tile.practice"),
      icon: RotateCcw,
      gradient: "from-mint-400 to-mint-500 shadow-clay-soft",
      textClass: "text-white",
      iconClass: "bg-white/25",
    },
    {
      href: "/cards/quiz",
      label: t("cards.tile.quiz"),
      icon: Sparkles,
      gradient: "from-mint-400 to-mint-500 shadow-clay-soft",
      textClass: "text-white",
      iconClass: "bg-white/25",
    },
  ];

  return (
    <>
      <main className="bg-confetti mx-auto flex min-h-screen max-w-2xl flex-col gap-5 p-6">
        {/* ---------- Header ---------- */}
        <header className="flex items-center gap-3 rounded-blob bg-white px-5 py-4 shadow-clay-soft">
          <Link
            href="/"
            className="rounded-2xl bg-brand-50 p-2.5 text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            aria-label={t("cards.backHome")}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-lg font-extrabold text-ink">{t("cards.title")}</h1>
          </div>
        </header>

        {/* ---------- Games hub ---------- */}
        <section aria-label={t("cards.aria")} className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <h2 className="text-heading font-black text-ink">{t("cards.group.speech")}</h2>
            <div className="grid grid-cols-2 gap-4">
              {speechTiles.map((tile) => (
                <GameTile key={tile.href} {...tile} />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-heading font-black text-ink">{t("cards.group.cards")}</h2>
            <div className="grid grid-cols-2 gap-4">
              {cardTiles.map((tile) => (
                <GameTile key={tile.href} {...tile} />
              ))}
            </div>
          </div>
        </section>
      </main>
      {!hideNav && <BottomNav />}
    </>
  );
}
