"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Mic, Settings2, Sparkles, Wind, BookOpenText, Lock } from "lucide-react";
import { SOUNDS } from "@/data/speech/ru";
import {
  getSpeechSettings,
  hasCompletedSpeechOnboarding,
  saveSpeechSettings,
} from "@/lib/speechSettings";

/** Onboarding chip-picker: "Какие звуки тренируем?" — multi-select, saved once. */
function SoundPicker({ onDone }: { onDone: (sounds: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);

  function toggle(sound: string) {
    setSelected((prev) =>
      prev.includes(sound) ? prev.filter((s) => s !== sound) : [...prev, sound],
    );
  }

  return (
    <section
      aria-label="Выбор звуков для тренировки"
      className="flex flex-1 flex-col items-center justify-center gap-6 rounded-blob bg-white p-8 text-center shadow-clay-soft"
    >
      <div className="animate-float rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-5 shadow-clay">
        <Mic className="h-9 w-9 text-white" aria-hidden="true" />
      </div>
      <div>
        <h2 className="text-xl font-extrabold text-ink">
          Какие звуки тренируем?
        </h2>
        <p className="mt-1 text-sm font-semibold text-ink/50">
          Выбери один или несколько — можно поменять позже
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {SOUNDS.map((sound) => {
          const active = selected.includes(sound);
          return (
            <button
              key={sound}
              type="button"
              onClick={() => toggle(sound)}
              aria-pressed={active}
              className={`h-14 w-14 rounded-2xl text-xl font-black shadow-clay-soft transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                active
                  ? "scale-105 bg-gradient-to-br from-brand-400 to-brand-600 text-white"
                  : "bg-slate-50 text-ink/70 hover:bg-brand-50"
              }`}
            >
              {sound}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={selected.length === 0}
        onClick={() => onDone(selected)}
        className="w-full max-w-xs rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-4 text-base font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
      >
        Готово
      </button>
    </section>
  );
}

interface Tile {
  href: string;
  label: string;
  icon: typeof Mic;
  gradient: string;
  textClass: string;
  disabled?: boolean;
}

const TILES: Tile[] = [
  {
    href: "/speech/twisters",
    label: "Скороговорки",
    icon: Sparkles,
    gradient: "from-mint-400 to-sky-500",
    textClass: "text-white",
  },
  {
    href: "/speech/warmup",
    label: "Разминка",
    icon: BookOpenText,
    gradient: "from-sunny-300 to-sunny-500",
    textClass: "text-ink",
  },
  {
    href: "/speech/breath",
    label: "Задуй свечу",
    icon: Wind,
    gradient: "from-sky-400 to-brand-500",
    textClass: "text-white",
  },
  {
    // Reverse karaoke lives inside the reading overlay: open a text, press «Теперь ты!».
    href: "/dashboard",
    label: "Читай вслух",
    icon: BookOpenText,
    gradient: "from-brand-400 to-brand-600",
    textClass: "text-white",
  },
];

export default function SpeechHub() {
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
  }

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
        onDone={(picked) => {
          handleOnboardingDone(picked);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <section aria-label="Хаб логопеда" className="flex flex-1 flex-col gap-5">
      <div className="flex items-center justify-between rounded-blob bg-white px-5 py-4 shadow-clay-soft">
        <div>
          <p className="text-sm font-extrabold text-ink">Тренируем звуки</p>
          <p className="text-xs font-semibold text-ink/50">
            {sounds.length > 0 ? sounds.join(", ") : "Звуки не выбраны"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label="Изменить звуки"
          className="rounded-2xl bg-brand-50 p-2.5 text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <Settings2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {TILES.map((tile) => {
          const Icon = tile.icon;
          const content = (
            <>
              <span className="inline-flex w-fit rounded-2xl bg-white/30 p-2.5">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className={`text-base font-extrabold leading-tight ${tile.textClass}`}>
                {tile.label}
              </span>
              {tile.disabled && (
                <span className="inline-flex w-fit items-center gap-1 rounded-full bg-white/60 px-2.5 py-1 text-[11px] font-extrabold text-ink/50">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Скоро
                </span>
              )}
            </>
          );
          if (tile.disabled) {
            return (
              <div
                key={tile.href}
                aria-disabled="true"
                className={`flex cursor-not-allowed flex-col gap-3 rounded-blob bg-gradient-to-br ${tile.gradient} p-5 shadow-clay-soft`}
              >
                {content}
              </div>
            );
          }
          return (
            <Link
              key={tile.href}
              href={tile.href}
              className={`flex flex-col gap-3 rounded-blob bg-gradient-to-br ${tile.gradient} p-5 shadow-clay-soft transition hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300`}
            >
              {content}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
