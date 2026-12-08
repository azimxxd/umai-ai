"use client";

import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import SoundStartGame from "@/components/speech/SoundStartGame";
import { useLang } from "@/lib/i18n";

export default function Page() {
  const { t } = useLang();
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 px-4 py-6 sm:gap-6 sm:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/cards"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 transition-[transform,opacity] hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-reduce:transition-none motion-reduce:active:scale-100 active:scale-[0.98]"
          aria-label={t("speech.common.back")}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="heading-5 text-ink">{t("soundStart.title")}</h1>
          <p className="body-6 text-ink/70">{t("soundStart.subtitle")}</p>
        </div>
      </header>

      <SoundStartGame />
    </main>
  );
}
