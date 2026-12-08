"use client";

import Link from "next/link";
import { useLang } from "@/lib/i18n";
import LangSwitch from "@/components/shared/LangSwitch";

const SECTIONS = ["stored", "notStored", "processing", "audio", "where", "delete"] as const;

export default function PrivacyPage() {
  const { t } = useLang();
  return (
    <main className="min-h-screen bg-paper px-5 py-8 md:py-14">
      <div className="mx-auto flex max-w-2xl flex-col gap-8">
        <div className="flex items-center justify-between">
          <Link href="/login" className="body-4 font-semibold text-brand-600 underline underline-offset-2">
            {t("privacy.back")}
          </Link>
          <LangSwitch />
        </div>
        <h1 className="heading-4 text-ink">{t("privacy.title")}</h1>
        <div className="flex flex-col divide-y divide-slate-100 rounded-3xl bg-white shadow-clay-soft">
          {SECTIONS.map((key) => (
            <section key={key} className="flex flex-col gap-2 p-6">
              <h2 className="heading-6 text-ink">{t(`privacy.${key}.title`)}</h2>
              <p className="body-3 text-ink/80">{t(`privacy.${key}.body`)}</p>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
