"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Volume2 } from "lucide-react";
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
      className="flex flex-1 flex-col items-center justify-center gap-6 rounded-blob bg-white p-8 text-center shadow-clay-soft"
    >
      <div className="animate-float rounded-blob bg-gradient-to-br from-coral-400 to-coral-500 p-5 shadow-clay-coral">
        <Mic className="h-9 w-9 text-white" aria-hidden="true" />
      </div>
      <div>
        <h2 className="text-xl font-extrabold text-ink">{t(titleKey)}</h2>
        <p className="mt-1 text-sm font-semibold text-ink/60">
          {t(descriptionKey)}
        </p>
      </div>
      <div className="grid w-full max-w-sm grid-cols-3 gap-3">
        {SOUNDS.map((sound) => {
          const active = selected.includes(sound);
          return (
            <div
              key={sound}
              className={`flex items-center gap-2 rounded-2xl p-1.5 shadow-clay-soft ${
                active ? "bg-coral-50" : "bg-slate-50"
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(sound)}
                aria-pressed={active}
                className={`flex h-12 flex-1 items-center justify-center rounded-xl text-xl font-black transition focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 ${
                  active
                    ? "bg-gradient-to-br from-coral-400 to-coral-500 text-white"
                    : "bg-white text-ink/70 hover:bg-coral-50"
                }`}
              >
                {sound}
              </button>
              <button
                type="button"
                onClick={() => playExample(sound)}
                aria-label={t("soundPicker.listenSound", { sound })}
                disabled={playingSound === sound}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-coral-500 transition hover:bg-coral-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        {playingSound && (
          <p className="text-sm font-extrabold text-coral-600" aria-live="polite">
            {t("soundPicker.playing")}
          </p>
        )}
        {audioError && (
          <p className="text-sm font-semibold text-ink/60" aria-live="polite">
            {t("soundPicker.audioError")}
          </p>
        )}
        <button
          type="button"
          onClick={pickOneToday}
          className="rounded-2xl bg-coral-50 px-6 py-3 text-base font-extrabold text-coral-600 transition hover:bg-coral-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
        >
          {t("soundPicker.oneToday")}
        </button>
        <button
          type="button"
          disabled={selected.length === 0}
          onClick={() => onDone(selected)}
          className="rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
        >
          {t(doneKey)}
        </button>
      </div>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} className="hidden" />
    </section>
  );
}
