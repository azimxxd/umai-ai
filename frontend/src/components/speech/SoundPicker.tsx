"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Volume2 } from "@/components/icons";
import { SOUNDS } from "@/data/speech/ru";
import { useLang } from "@/lib/i18n";
import { API_URL } from "@/lib/api";
import { postTTS } from "@/lib/reading";

export default function SoundPicker({
  initialSelected = [],
  onDone,
  ariaLabelKey = "soundPicker.aria",
  titleKey = "soundPicker.title",
  descriptionKey = "soundPicker.description",
  doneKey = "soundPicker.done",
}: {
  initialSelected?: string[];
  onDone: (sounds: string[]) => void;
  ariaLabelKey?: string;
  titleKey?: string;
  descriptionKey?: string;
  doneKey?: string;
}) {
  const { lang, t } = useLang();
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [playingSound, setPlayingSound] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    setSelected(initialSelected);
  }, [initialSelected]);

  function toggle(sound: string) {
    setSelected((prev) =>
      prev.includes(sound) ? prev.filter((s) => s !== sound) : [...prev, sound],
    );
  }

  function pickOneToday() {
    const dayIndex = Math.floor(Date.now() / 86_400_000);
    setSelected([SOUNDS[dayIndex % SOUNDS.length]]);
  }

  async function playExample(sound: string) {
    setAudioError(false);
    setPlayingSound(sound);
    try {
      const cached = audioCacheRef.current.get(sound);
      const url = cached ?? `${API_URL}${(await postTTS(sound, lang)).audio_url}`;
      audioCacheRef.current.set(sound, url);
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.playbackRate = 0.75;
        await audioRef.current.play().catch(() => undefined);
      }
    } catch {
      setAudioError(true);
    } finally {
      setPlayingSound(null);
    }
  }

  return (
    <section
      aria-label={t(ariaLabelKey)}
      className="flex flex-1 flex-col items-center justify-center gap-4 rounded-blob bg-white p-4 sm:p-6 text-center shadow-clay-soft"
    >
      <div className="grid h-12 w-12 place-items-center rounded-xl bg-sky-50 text-ink">
        <Mic className="h-6 w-6" aria-hidden="true" />
      </div>
      <div>
        <h2 className="heading-6 text-ink">{t(titleKey)}</h2>
        <p className="mt-1 body-4 text-ink/60">
          {t(descriptionKey)}
        </p>
      </div>
      <div className="grid w-full max-w-md grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3">
        {SOUNDS.map((sound) => {
          const active = selected.includes(sound);
          return (
            <div
              key={sound}
              className={`flex min-w-0 items-center gap-1 rounded-2xl border border-brand-200 p-1 ${
                active ? "bg-brand-50" : "bg-white"
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(sound)}
                aria-pressed={active}
                className={`flex h-12 min-w-12 flex-1 items-center justify-center rounded-xl heading-6 motion-safe:transition-transform motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  active
                    ? "bg-brand-500 text-white hover:bg-brand-600"
                    : "bg-white text-ink/70 hover:bg-brand-50"
                }`}
              >
                {sound}
              </button>
              <button
                type="button"
                onClick={() => playExample(sound)}
                aria-label={t("soundPicker.listenSound", { sound })}
                disabled={playingSound === sound}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-ink motion-safe:transition-transform hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        {playingSound && (
          <p className="body-4 text-coral-600" aria-live="polite">
            {t("soundPicker.playing")}
          </p>
        )}
        {audioError && (
          <p className="body-4 text-ink/60" aria-live="polite">
            {t("soundPicker.audioError")}
          </p>
        )}
        <button
          type="button"
          onClick={pickOneToday}
          className="min-h-12 rounded-2xl bg-brand-50 px-4 py-3 button-md text-brand-700 motion-safe:transition-transform hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
        >
          {t("soundPicker.oneToday")}
        </button>
        <button
          type="button"
          disabled={selected.length === 0}
          onClick={() => onDone(selected)}
          className="min-h-12 rounded-2xl bg-brand-500 px-6 py-4 button-md text-white shadow-clay-soft motion-safe:transition-transform focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-40 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 hover:bg-brand-600"
        >
          {t(doneKey)}
        </button>
      </div>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} className="hidden" />
    </section>
  );
}
