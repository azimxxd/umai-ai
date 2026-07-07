"use client";

import { useEffect, useState } from "react";
import { BookOpenText, Settings2, Sparkles, Wind } from "lucide-react";
import {
  getSpeechSettings,
  hasCompletedSpeechOnboarding,
  saveSpeechSettings,
} from "@/lib/speechSettings";
import { useLang } from "@/lib/i18n";
import GameTile, { type GameTileProps } from "@/components/shared/GameTile";
import SoundPicker from "@/components/speech/SoundPicker";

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

  const tiles: GameTileProps[] = [
    {
      href: "/speech/twisters",
      label: t("cards.tile.twisters"),
      icon: Sparkles,
      gradient: "from-coral-400 to-coral-500 shadow-clay-coral",
      textClass: "text-white",
    },
    {
      href: "/speech/warmup",
      label: t("cards.tile.warmup"),
      icon: BookOpenText,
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

      <div className="grid grid-cols-2 gap-4">
        {tiles.map((tile) => (
          <GameTile key={tile.href} {...tile} />
        ))}
      </div>
    </section>
  );
}
