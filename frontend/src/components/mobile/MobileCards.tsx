"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Camera,
  ChevronDown,
  Ear,
  Mic,
  Puzzle,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  UserRound,
  Wind,
  type AppIcon,
} from "@/components/icons";
import { useLang } from "@/lib/i18n";
import { isNative } from "@/lib/platform";
import BottomNav from "@/components/mobile/BottomNav";
import {
  ACTIVITY_ART,
  ActivityAction,
  type ActivityArt,
  type ActivityTone,
} from "@/components/shared/ActivityPanel";
import SpeechSoundControl from "@/components/speech/SpeechSoundControl";

type HubSectionId = "speech" | "scan" | "cards" | "reward";

interface HubAction {
  href: string;
  label: string;
  icon: AppIcon;
  art?: ActivityArt;
}

interface HubSection {
  id: HubSectionId;
  title: string;
  description: string;
  icon: AppIcon;
  art: ActivityArt;
  tone: ActivityTone;
  actions: HubAction[];
}

const SECTION_STYLE: Record<
  ActivityTone,
  { icon: string; ring: string; text: string; actionTone: ActivityTone }
> = {
  brand: {
    icon: "bg-brand-100 text-brand-600",
    ring: "ring-brand-300",
    text: "text-brand-600",
    actionTone: "brand",
  },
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
  reward: {
    icon: "bg-sunny-100 text-ink",
    ring: "ring-sunny-400",
    text: "text-ink",
    actionTone: "reward",
  },
};

function ActionGrid({ section }: { section: HubSection }) {
  return (
    <div
      className={`grid gap-2 ${
        section.actions.length > 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
      }`}
    >
      {section.actions.map((action) => (
        <ActivityAction
          key={`${section.id}-${action.href}-${action.label}`}
          {...action}
          tone={SECTION_STYLE[section.tone].actionTone}
        />
      ))}
    </div>
  );
}

function HubSectionCard({
  section,
  expanded,
  onToggle,
}: {
  section: HubSection;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useLang();
  const Icon = section.icon;
  const style = SECTION_STYLE[section.tone];
  const panelId = `activity-panel-${section.id}`;

  return (
    <article
      className={`group relative overflow-hidden rounded-3xl bg-white shadow-clay-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-clay ${
        expanded ? `ring-4 ${style.ring}` : ""
      } ${expanded && section.actions.length > 2 ? "lg:col-span-2" : ""}`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-44 w-full items-stretch gap-4 p-4 text-left transition active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-300"
      >
        <span className="flex min-w-0 flex-1 flex-col justify-between gap-4 p-2">
          <span className="flex min-w-0 flex-col gap-3">
            <span className={`inline-flex w-fit rounded-xl p-2 ${style.icon}`}>
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="heading-6 block text-ink">{section.title}</span>
              <span className="body-6 block text-ink/60">{section.description}</span>
            </span>
          </span>
          <span className={`button-sm inline-flex items-center gap-1 ${style.text}`}>
            {expanded ? t("cards.hide") : t("cards.open")}
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-300 ${expanded ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </span>
        </span>
        <span
          aria-hidden="true"
          className="w-32 shrink-0 rounded-lg bg-paper bg-cover bg-center transition-transform duration-500 group-hover:-translate-y-0.5 sm:w-44"
          style={{ backgroundImage: `url(${ACTIVITY_ART[section.art]})` }}
        />
      </button>

      <div
        id={panelId}
        aria-hidden={!expanded}
        className={`grid transition-[grid-template-rows] duration-300 motion-reduce:transition-none ${
          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div
          className={`overflow-hidden ${expanded ? "" : "pointer-events-none"}`}
        >
          <div className="m-4 mt-0 rounded-lg bg-paper p-3">
            {section.id === "speech" ? (
              <SpeechSoundControl>
                <ActionGrid section={section} />
              </SpeechSoundControl>
            ) : (
              <ActionGrid section={section} />
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function MobileCards({ hideNav = false }: { hideNav?: boolean }) {
  const { t } = useLang();
  const [expanded, setExpanded] = useState<HubSectionId | null>(null);
  const captureHref = isNative() ? "/dashboard?action=capture" : "/dashboard?action=pick";

  const sections: HubSection[] = [
    {
      id: "speech",
      title: t("cards.group.speech"),
      description: t("cards.group.speech.description"),
      icon: Mic,
      art: "speech",
      tone: "speech",
      actions: [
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
      ],
    },
    {
      id: "scan",
      title: t("cards.group.scan"),
      description: t("cards.group.scan.description"),
      icon: Camera,
      art: "scan",
      tone: "brand",
      actions: [{ href: captureHref, label: t("workspace.captureCta"), icon: Camera }],
    },
    {
      id: "cards",
      title: t("cards.group.cards"),
      description: t("cards.group.cards.description"),
      icon: RotateCcw,
      art: "cards",
      tone: "cards",
      actions: [
        { href: "/cards/practice", label: t("cards.tile.practice"), icon: RotateCcw },
        { href: "/cards/quiz", label: t("cards.tile.quiz"), icon: Sparkles },
      ],
    },
    {
      id: "reward",
      title: t("cards.group.reward"),
      description: t("cards.group.reward.description"),
      icon: Trophy,
      art: "reward",
      tone: "reward",
      actions: [
        { href: "/profile", label: t("profile.progress.title"), icon: UserRound },
        { href: "/profile", label: t("profile.badges.title"), icon: Trophy },
      ],
    },
  ];

  return (
    <>
      <main id="main" className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 p-4 sm:p-8">
        <header className="flex items-center gap-3">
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
        </header>

        <section aria-label={t("cards.aria")} className="umai-stagger grid gap-4 lg:grid-cols-2">
          {sections.map((section) => (
            <HubSectionCard
              key={section.id}
              section={section}
              expanded={expanded === section.id}
              onToggle={() =>
                setExpanded((current) => (current === section.id ? null : section.id))
              }
            />
          ))}
        </section>
      </main>
      {!hideNav && <BottomNav />}
    </>
  );
}
