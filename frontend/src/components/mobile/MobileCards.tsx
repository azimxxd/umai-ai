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
  type LucideIcon,
} from "lucide-react";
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
  icon: LucideIcon;
  art?: ActivityArt;
}

interface HubSection {
  id: HubSectionId;
  title: string;
  description: string;
  icon: LucideIcon;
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
  const Icon = section.icon;
  const style = SECTION_STYLE[section.tone];
  const panelId = `activity-panel-${section.id}`;

  return (
    <article
      className={`group relative overflow-hidden rounded-blob bg-white shadow-clay-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-clay ${
        expanded ? `ring-4 ${style.ring}` : ""
      } ${expanded && section.actions.length > 2 ? "lg:col-span-2" : ""}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-cover bg-center transition-transform duration-500 group-hover:scale-105"
        style={{ backgroundImage: `url(${ACTIVITY_ART[section.art]})` }}
      />
      <span aria-hidden="true" className="card-art-scrim absolute inset-0" />
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className="relative z-10 flex min-h-[11rem] w-full flex-col justify-between p-5 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
      >
        <span className="flex items-start justify-between gap-4">
          <span className="flex min-w-0 items-start gap-3">
            <span className={`inline-flex rounded-2xl p-2.5 ${style.icon}`}>
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-heading font-black text-ink">
                {section.title}
              </span>
              <span className="mt-1 block max-w-[13rem] text-sm font-semibold leading-snug text-ink/70">
                {section.description}
              </span>
            </span>
          </span>
          <ChevronDown
            className={`h-5 w-5 shrink-0 ${style.text} transition ${
              expanded ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      <div
        id={panelId}
        aria-hidden={!expanded}
        className={`relative z-10 grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div
          className={`overflow-hidden ${expanded ? "" : "pointer-events-none"}`}
        >
          <div className="card-art-panel border-t p-4 backdrop-blur-md">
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
      <main className="bg-confetti mx-auto flex min-h-screen max-w-5xl flex-col gap-5 p-6">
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
