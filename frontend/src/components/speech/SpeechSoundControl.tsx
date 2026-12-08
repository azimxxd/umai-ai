"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Settings2 } from "@/components/icons";
import {
  getSpeechSettings,
  hasCompletedSpeechOnboarding,
  saveSpeechSettings,
} from "@/lib/speechSettings";
import { useLang } from "@/lib/i18n";
import SoundPicker from "@/components/speech/SoundPicker";

/**
 * Problem-sound selection for the "Речь" section of the Занятия tab.
 *
 * Shows the current selection with a button to change it (renders
 * `SoundPicker` inline, replacing `children`), or runs first-time
 * onboarding automatically. State/persistence unchanged from the old
 * speech hub screen (see lib/speechSettings.ts).
 */
export default function SpeechSoundControl({ children }: { children: ReactNode }) {
  const { t } = useLang();
  const [ready, setReady] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sounds, setSounds] = useState<string[]>([]);

  useEffect(() => {
    setNeedsOnboarding(!hasCompletedSpeechOnboarding());
    setSounds(getSpeechSettings().sounds);
    setReady(true);
  }, []);

  function handleOnboardingDone(picked: string[]) {
    saveSpeechSettings({ sounds: picked });
    setSounds(picked);
    setNeedsOnboarding(false);
    setEditing(false);
  }

  if (!ready) {
    return (
      <div className="flex items-center justify-center p-6" aria-busy="true">
        <div className="h-10 w-10 animate-pulse rounded-blob bg-brand-100" />
      </div>
    );
  }

  if (needsOnboarding || editing) {
    return <SoundPicker initialSelected={sounds} onDone={handleOnboardingDone} />;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-coral-50/70 px-4 py-3">
        <div className="min-w-0">
          <p className="text-label font-bold text-ink">{t("speech.settings.title")}</p>
          <p className="truncate text-utility font-semibold text-ink/60">
            {sounds.length > 0 ? sounds.join(", ") : t("speech.settings.empty")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={t("speech.settings.change")}
          className="shrink-0 rounded-2xl bg-white p-2.5 text-coral-500 shadow-clay-soft transition hover:bg-coral-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
        >
          <Settings2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  );
}
