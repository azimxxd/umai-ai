"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type ActivityArt =
  | "scan"
  | "speech"
  | "cards"
  | "reward"
  | "mascotHello"
  | "mascotCamera"
  | "mascotReading"
  | "mascotCards"
  | "speechTwisters"
  | "speechWarmup"
  | "speechBreath"
  | "speechLetters"
  | "speechSoundStart"
  | "speechPairs"
  | "speechStories";
export type ActivityTone = "brand" | "speech" | "cards" | "reward";

export const ACTIVITY_ART: Record<ActivityArt, string> = {
  scan: "/button-plates/scan-clay.webp",
  speech: "/button-plates/speech-clay.webp",
  cards: "/button-plates/cards-clay.webp",
  reward: "/button-plates/reward-clay.webp",
  mascotHello: "/tutorial/umai-mascot-hello.webp",
  mascotCamera: "/tutorial/umai-mascot-camera.webp",
  mascotReading: "/tutorial/umai-mascot-reading.webp",
  mascotCards: "/tutorial/umai-mascot-cards.webp",
  speechTwisters: "/tutorial/speech-twisters-clay.webp",
  speechWarmup: "/tutorial/speech-warmup-clay.webp",
  speechBreath: "/tutorial/speech-breath-clay.webp",
  speechLetters: "/tutorial/speech-letters-clay.webp",
  speechSoundStart: "/tutorial/speech-sound-start-clay.webp",
  speechPairs: "/tutorial/speech-pairs-clay.webp",
  speechStories: "/tutorial/speech-stories-clay.webp",
};

const TONE: Record<ActivityTone, { icon: string; action: string }> = {
  brand: {
    icon: "bg-brand-100 text-brand-600",
    action: "bg-brand-50 text-brand-600 hover:bg-brand-100 focus-visible:ring-brand-300",
  },
  speech: {
    icon: "bg-coral-100 text-coral-600",
    action: "bg-coral-50 text-coral-600 hover:bg-coral-100 focus-visible:ring-coral-300",
  },
  cards: {
    icon: "bg-mint-100 text-mint-700",
    action: "bg-mint-50 text-mint-700 hover:bg-mint-100 focus-visible:ring-mint-400",
  },
  reward: {
    icon: "bg-sunny-100 text-ink",
    action: "bg-sunny-100 text-ink hover:bg-sunny-300 focus-visible:ring-sunny-400",
  },
};

export function ActivityAction({
  href,
  label,
  icon: Icon,
  tone = "brand",
  art,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  tone?: ActivityTone;
  art?: ActivityArt;
}) {
  return (
    <Link
      href={href}
      className={`tap-press relative flex min-w-0 items-center gap-2 overflow-hidden rounded-2xl px-3 py-2.5 text-sm font-extrabold leading-tight shadow-clay-soft transition duration-200 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 ${
        art ? "min-h-[4.5rem]" : "min-h-12"
      } ${TONE[tone].action}`}
    >
      {art && (
        <>
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-right"
            style={{ backgroundImage: `url(${ACTIVITY_ART[art]})` }}
          />
          <span aria-hidden="true" className="card-art-scrim absolute inset-0" />
        </>
      )}
      <Icon className="relative z-10 h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="relative z-10 min-w-0">{label}</span>
    </Link>
  );
}

export function ActivityPanel({
  title,
  subtitle,
  icon: Icon,
  art,
  tone,
  children,
  className = "",
  layout = "wide",
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  art: ActivityArt;
  tone: ActivityTone;
  children: ReactNode;
  className?: string;
  layout?: "wide" | "compact";
}) {
  const header = (
    <div className="flex items-start gap-3">
      <span className={`inline-flex rounded-2xl p-2.5 ${TONE[tone].icon}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 className="text-heading font-black text-ink">{title}</h2>
        {subtitle && (
          <p className="mt-1 text-sm font-semibold leading-snug text-ink/60">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );

  const image = (
    <div className="relative min-h-[8.5rem] overflow-hidden sm:min-h-full">
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${ACTIVITY_ART[art]})` }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-l from-transparent via-transparent to-white/10"
      />
    </div>
  );

  if (layout === "compact") {
    return (
      <article
        className={`relative min-h-[13.25rem] overflow-hidden rounded-blob bg-white shadow-clay-soft ${className}`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${ACTIVITY_ART[art]})` }}
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-white/75 via-white/35 to-transparent"
        />
        <div className="relative z-10 flex min-h-[13.25rem] min-w-0 flex-col justify-between gap-4 p-5">
          {header}
          <div className="max-w-[13rem]">{children}</div>
        </div>
      </article>
    );
  }

  return (
    <article className={`overflow-hidden rounded-blob bg-white shadow-clay-soft ${className}`}>
      <div className="grid sm:grid-cols-[minmax(0,1fr)_12.5rem]">
        <div className="flex min-w-0 flex-col gap-4 p-5">
          {header}
          {children}
        </div>
        {image}
      </div>
    </article>
  );
}
