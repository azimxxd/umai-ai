"use client";

import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import SoundStartGame from "@/components/speech/SoundStartGame";
import { useLang } from "@/lib/i18n";

export default function Page() {
  const { t } = useLang();
  return (
    <main className="bg-confetti mx-auto flex min-h-screen max-w-2xl flex-col gap-5 p-6 pb-10">
      <header className="flex items-center gap-3 rounded-blob bg-white px-5 py-4 shadow-clay-soft">
        <Link
          href="/cards"
          className="rounded-2xl bg-brand-50 p-2.5 text-brand-600 transition hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          aria-label={t("speech.common.back")}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-lg font-bold text-ink">{t("soundStart.title")}</h1>
          <p className="text-xs font-semibold text-ink/50">{t("soundStart.subtitle")}</p>
        </div>
      </header>

      <SoundStartGame />
    </main>
  );
}
