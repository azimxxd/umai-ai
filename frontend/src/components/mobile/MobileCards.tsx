"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Layers, Mic, RotateCcw, Sparkles } from "lucide-react";
import type { Flashcard } from "@/lib/api";
import { getHistory, type HistoryEntry } from "@/lib/profile";
import { useProfileTick } from "@/lib/useProfileSync";
import BottomNav from "@/components/mobile/BottomNav";
import FlipCard from "@/components/shared/FlipCard";

/** Every flashcard from the whole history, flattened newest-first. */
function allFlashcards(history: HistoryEntry[]): Flashcard[] {
  return history.flatMap((h) => h.result.flashcards ?? []);
}

export default function MobileCards() {
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const tick = useProfileTick();

  useEffect(() => {
    setHistory(getHistory());
  }, [tick]);

  const cards = useMemo(
    () => (history ? allFlashcards(history) : []),
    [history],
  );

  return (
    <>
      <main className="bg-confetti mx-auto flex min-h-screen max-w-2xl flex-col gap-5 p-6 pb-24">
        {/* ---------- Header ---------- */}
        <header className="flex items-center gap-3 rounded-blob bg-white px-5 py-4 shadow-clay-soft">
          <Link
            href="/"
            className="rounded-2xl bg-brand-50 p-2.5 text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            aria-label="На главную"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-lg font-extrabold text-ink">Мои карточки</h1>
            <p className="text-xs font-semibold text-ink/50">
              {history === null
                ? "Загружаем…"
                : `Всего карточек: ${cards.length}`}
            </p>
          </div>
        </header>

        {/* ---------- Games hub ---------- */}
        <section aria-label="Игры" className="grid grid-cols-2 gap-4">
          <Link
            href="/cards/practice"
            className="flex flex-col gap-3 rounded-blob bg-gradient-to-br from-mint-400 to-sky-500 p-5 text-white shadow-clay-soft transition hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <span className="inline-flex w-fit rounded-2xl bg-white/25 p-2.5">
              <RotateCcw className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="text-base font-extrabold leading-tight drop-shadow-sm">
              Повторение
            </span>
          </Link>
          <Link
            href="/cards/quiz"
            className="flex flex-col gap-3 rounded-blob bg-gradient-to-br from-sunny-300 to-sunny-500 p-5 text-ink shadow-clay-sunny transition hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <span className="inline-flex w-fit rounded-2xl bg-white/40 p-2.5">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="text-base font-extrabold leading-tight">
              Квиз
            </span>
          </Link>
          <Link
            href="/speech"
            className="flex flex-col gap-3 rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-5 text-white shadow-clay-soft transition hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <span className="inline-flex w-fit rounded-2xl bg-white/25 p-2.5">
              <Mic className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="text-base font-extrabold leading-tight drop-shadow-sm">
              Логопед 🗣️
            </span>
          </Link>
        </section>

        {history === null ? (
          <div
            className="grid gap-4 sm:grid-cols-2"
            aria-busy="true"
            aria-label="Загрузка карточек"
          >
            <div className="h-48 animate-pulse rounded-blob bg-brand-100" />
            <div className="h-48 animate-pulse rounded-blob bg-brand-100" />
          </div>
        ) : cards.length > 0 ? (
          <section aria-label="Карточки" className="grid gap-4 sm:grid-cols-2">
            {cards.map((card, i) => (
              <FlipCard key={i} card={card} index={i} />
            ))}
          </section>
        ) : (
          <section
            aria-label="Нет карточек"
            className="flex flex-1 flex-col items-center justify-center gap-4 rounded-blob bg-white p-10 text-center shadow-clay-soft"
          >
            <div className="animate-float rounded-blob bg-gradient-to-br from-sunny-300 to-sunny-500 p-5 shadow-clay-sunny">
              <Layers className="h-9 w-9 text-ink" aria-hidden="true" />
            </div>
            <p className="text-lg font-extrabold text-ink/80">
              Здесь пока нет карточек
            </p>
            <p className="max-w-xs text-sm font-semibold leading-relaxed text-ink/50">
              Адаптируй страницу учебника — и Umai.AI соберёт для тебя карточки
              для повторения.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-3 text-base font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <Sparkles className="h-5 w-5" aria-hidden="true" />
              Сделать адаптацию
            </Link>
          </section>
        )}
      </main>
      <BottomNav />
    </>
  );
}
