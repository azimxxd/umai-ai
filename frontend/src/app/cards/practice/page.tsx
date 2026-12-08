"use client";

import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import PracticeGame from "@/components/shared/PracticeGame";

export default function Page() {
  return (
    <main className="bg-confetti mx-auto flex min-h-screen max-w-2xl flex-col p-4 sm:p-6">
      <header className="mb-4 flex items-center gap-3 rounded-blob bg-white px-5 py-4 shadow-clay-soft">
        <Link
          href="/cards"
          className="rounded-2xl bg-brand-50 p-2.5 text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          aria-label="Назад к карточкам"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-lg font-bold text-ink">Повторение</h1>
          <p className="text-xs font-semibold text-ink/50">
            Переворачивай карточки и отвечай
          </p>
        </div>
      </header>

      <PracticeGame />
    </main>
  );
}
