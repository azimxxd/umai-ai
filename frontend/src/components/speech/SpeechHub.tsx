"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  BookOpenText,
  Ear,
  Puzzle,
  Search,
  Settings2,
  Sparkles,
  Wind,
  type LucideIcon,
} from "lucide-react";
import {
  getSpeechSettings,
  hasCompletedSpeechOnboarding,
  saveSpeechSettings,
} from "@/lib/speechSettings";
import { useLang } from "@/lib/i18n";
import {
  ActivityAction,
  ActivityPanel,
  type ActivityArt,
} from "@/components/shared/ActivityPanel";
import SoundPicker from "@/components/speech/SoundPicker";

interface SpeechAction {
  href: string;
  label: string;
  icon: LucideIcon;
  art: ActivityArt;
}

function SpeechActionGrid({ actions }: { actions: SpeechAction[] }) {
  return (
    <div className="umai-stagger grid grid-cols-1 gap-2 sm:grid-cols-2">
      {actions.map((action) => (
        <ActivityAction key={action.href} {...action} tone="speech" />
      ))}
    </div>
  );
}

export default function SpeechHub() {
  const [ready, setReady] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sounds, setSounds] = useState<string[]>([]);
  const { t } = useLang();

  useEffect(() => {
    setNeedsOnboarding(!hasCompletedSpeechOnboarding());
    setSounds(getSpeechSettings().sounds);
    setReady(true);
  }, []);

  function handleOnboardingDone(picked: string[]) {
    saveSpeechSettings({ sounds: picked });
    setSounds(picked);
    setNeedsOnboarding(false);
  }

  const actions: SpeechAction[] = [
    {
      href: "/speech/twisters",
      label: t("cards.tile.twisters"),
      icon: Sparkles,
      art: "speechTwisters",
    },
    {
      href: "/speech/warmup",
      label: t("cards.tile.warmup"),
      icon: BookOpenText,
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
    {
      href: "/speech/pairs",
      label: t("cards.tile.pairs"),
      icon: Ear,
      art: "speechPairs",
    },
    {
      href: "/speech/stories",
      label: t("cards.tile.stories"),
      icon: BookOpen,
      art: "speechStories",
    },
  ];

  if (!ready) {
    return (
      <div className="flex flex-1 items-center justify-center p-10" aria-busy="true">
        <div className="h-16 w-16 animate-pulse rounded-blob bg-brand-100" />
      </div>
    );
  }

  if (needsOnboarding || editing) {
    return (
      <SoundPicker
        initialSelected={sounds}
        onDone={(picked) => {
          handleOnboardingDone(picked);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <section aria-label={t("speech.hub.aria")} className="flex flex-1 flex-col gap-5">
      <div className="flex items-center justify-between rounded-blob bg-white px-5 py-4 shadow-clay-soft">
        <div>
          <p className="text-label font-extrabold text-ink">{t("speech.settings.title")}</p>
          <p className="text-utility font-semibold text-ink/60">
            {sounds.length > 0 ? sounds.join(", ") : t("speech.settings.empty")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={t("speech.settings.change")}
          className="rounded-2xl bg-coral-50 p-2.5 text-coral-500 transition hover:bg-coral-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
        >
          <Settings2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <ActivityPanel
        title={t("cards.group.speech")}
        subtitle={t("speech.settings.title")}
        icon={Sparkles}
        art="speech"
        tone="speech"
      >
        <SpeechActionGrid actions={actions} />
      </ActivityPanel>
    </section>
  );
}
