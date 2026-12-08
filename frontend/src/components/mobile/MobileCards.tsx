"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Ear,
  Mic,
  Puzzle,
  RotateCcw,
  Search,
  Sparkles,
  Wind,
  type AppIcon,
} from "@/components/icons";
import { useLang } from "@/lib/i18n";
import BottomNav from "@/components/mobile/BottomNav";
import {
  ACTIVITY_ART,
  ActivityAction,
  type ActivityArt,
  type ActivityTone,
} from "@/components/shared/ActivityPanel";
import SpeechSoundControl from "@/components/speech/SpeechSoundControl";

interface HubAction {
  href: string;
  label: string;
  icon: AppIcon;
  art?: ActivityArt;
}

const SECTION_STYLE: Record<
  "speech" | "cards",
  { icon: string; ring: string; text: string; actionTone: ActivityTone }
> = {
  speech: {
    icon: "bg-coral-100 text-coral-600",
    ring: "ring-coral-300",
    text: "text-coral-600",
    actionTone: "speech",
  },
  cards: {
    icon: "bg-mint-100 text-mint-700",
    ring: "ring-mint-400",
    text: "text-mint-700",
    actionTone: "cards",
  },
};

export default function MobileCards({ hideNav = false }: { hideNav?: boolean }) {
  const { t } = useLang();
  const [speechExpanded, setSpeechExpanded] = useState(false);

  const reviewActions: HubAction[] = [
    { href: "/cards/practice", label: t("cards.tile.practice"), icon: RotateCcw },
    { href: "/cards/quiz", label: t("cards.tile.quiz"), icon: Sparkles },
  ];

  const speechActions: HubAction[] = [
    {
      href: "/speech/twisters",
      label: t("cards.tile.twisters"),
      icon: Mic,
      art: "speechTwisters",
    },
    {
      href: "/speech/warmup",
      label: t("cards.tile.warmup"),
      icon: Sparkles,
      art: "speechWarmup",
    },
    {
      href: "/speech/breath",
      label: t("cards.tile.breath"),
      icon: Wind,
      art: "speechBreath",
    },
    {
      href: "/speech/letters",
      label: t("cards.tile.letters"),
      icon: Puzzle,
      art: "speechLetters",
    },
    {
      href: "/speech/sound-start",
      label: t("cards.tile.soundStart"),
      icon: Search,
      art: "speechSoundStart",
    },
    { href: "/speech/pairs", label: t("cards.tile.pairs"), icon: Ear, art: "speechPairs" },
    {
      href: "/speech/stories",
      label: t("cards.tile.stories"),
      icon: BookOpen,
      art: "speechStories",
    },
  ];

  const cardsStyle = SECTION_STYLE.cards;
  const speechStyle = SECTION_STYLE.speech;
  const speechPanelId = "activity-panel-speech";

  const Wrapper = hideNav ? "div" : "main";
  const Header = hideNav ? "div" : "header";

  return (
    <>
      <Wrapper
        id={hideNav ? undefined : "main"}
        className={`mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-8 ${hideNav ? "pb-12" : "min-h-screen pb-28 sm:pb-12"}`}
      >
        <Header className="flex items-center gap-3">
          <Link
            href="/"
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-ink shadow-clay-soft transition hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            aria-label={t("cards.backHome")}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="heading-4 text-ink">{t("cards.title")}</h1>
          </div>
        </Header>

        <section aria-label={t("cards.aria")} className="umai-stagger flex flex-col gap-5">
          {/* Primary: textbook review (cards + quiz), immediately visible */}
          <article className="overflow-hidden rounded-3xl bg-white p-5 shadow-clay-soft sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <span className={`inline-flex shrink-0 rounded-xl p-2.5 ${cardsStyle.icon}`}>
                  <RotateCcw className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1">
                  <h2 className="heading-5 text-ink">{t("cards.group.cards")}</h2>
                  <p className="body-3 text-ink/60">{t("cards.group.cards.description")}</p>
                </div>
              </div>
              <span
                aria-hidden="true"
                className="hidden h-20 w-28 shrink-0 rounded-lg bg-paper bg-cover bg-center sm:block"
                style={{ backgroundImage: `url(${ACTIVITY_ART.cards})` }}
              />
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {reviewActions.map((action) => (
                <ActivityAction
                  key={action.href}
                  {...action}
                  tone={cardsStyle.actionTone}
                />
              ))}
            </div>
          </article>

          {/* Secondary: collapsed speech games */}
          <article
            className={`group relative overflow-hidden rounded-3xl bg-white shadow-clay-soft transition duration-300 hover:shadow-clay ${
              speechExpanded ? `ring-4 ${speechStyle.ring}` : ""
            }`}
          >
            <button
              type="button"
              aria-expanded={speechExpanded}
              aria-controls={speechPanelId}
              onClick={() => setSpeechExpanded((v) => !v)}
              className="flex min-h-36 w-full items-stretch gap-4 p-4 text-left transition active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-300"
            >
              <span className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-2">
                <span className="flex min-w-0 flex-col gap-2.5">
                  <span className={`inline-flex w-fit rounded-xl p-2 ${speechStyle.icon}`}>
                    <Mic className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="heading-6 block text-ink">{t("cards.group.speechExtra")}</span>
                    <span className="body-6 block text-ink/60">
                      {t("cards.group.speechExtraDesc")}
                    </span>
                  </span>
                </span>
                <span className={`button-sm inline-flex items-center gap-1 ${speechStyle.text}`}>
                  {speechExpanded ? t("cards.hide") : t("cards.open")}
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-300 ${
                      speechExpanded ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </span>
              <span
                aria-hidden="true"
                className="w-28 shrink-0 rounded-lg bg-paper bg-cover bg-center sm:w-40"
                style={{ backgroundImage: `url(${ACTIVITY_ART.speech})` }}
              />
            </button>

            <div
              id={speechPanelId}
              aria-hidden={!speechExpanded}
              className={`grid transition-[grid-template-rows] duration-300 motion-reduce:transition-none ${
                speechExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
              }`}
            >
              <div className={speechExpanded ? "overflow-hidden" : "hidden"}>
                <div className="m-4 mt-0 rounded-lg bg-paper p-3">
                  <SpeechSoundControl>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {speechActions.map((action) => (
                        <ActivityAction
                          key={action.href}
                          {...action}
                          tone={speechStyle.actionTone}
                        />
                      ))}
                    </div>
                  </SpeechSoundControl>
                </div>
              </div>
            </div>
          </article>
        </section>
      </Wrapper>
      {!hideNav && <BottomNav />}
    </>
  );
}
