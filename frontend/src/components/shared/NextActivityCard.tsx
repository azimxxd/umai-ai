"use client";

/** "Сегодня: ..." — the single next-step CTA on Home. Picks ONE suggestion
 * (see lib/suggest.ts) so a child always has one clear goal instead of a
 * menu of activities to choose from. */
import Link from "next/link";
import { ArrowRight, BookOpen, Camera, HelpCircle, Layers } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useLang } from "@/lib/i18n";
import type { SuggestionKind } from "@/lib/suggest";

const CONFIG: Partial<
  Record<SuggestionKind, { icon: LucideIcon; titleKey: string; href?: string }>
> = {
  start: { icon: Camera, titleKey: "home.next.start.title" },
  read: { icon: BookOpen, titleKey: "home.next.read.title" },
  practice: { icon: Layers, titleKey: "home.next.practice.title", href: "/cards/practice" },
  quiz: { icon: HelpCircle, titleKey: "home.next.quiz.title", href: "/cards/quiz" },
};

export default function NextActivityCard({
  kind,
  captureHref,
  className = "",
}: {
  kind: SuggestionKind;
  /** Where "start"/"read" suggestions point — capture flow is the same for both. */
  captureHref: string;
  className?: string;
}) {
  const { t } = useLang();

  if (kind === "done") {
    return (
      <section
        aria-label={t("home.next.aria")}
        className={`rounded-blob bg-gradient-to-br from-mint-400 to-mint-500 p-6 text-center shadow-clay-soft ${className}`}
      >
        <p className="text-3xl" aria-hidden="true">
          🎉
        </p>
        <p className="mt-2 text-lg font-black text-ink-fixed">
          {t("home.next.done.title")}
        </p>
        <p className="mt-1 text-sm font-bold text-ink-fixed/80">
          {t("home.next.done.body")}
        </p>
      </section>
    );
  }

  const cfg = CONFIG[kind];
  if (!cfg) return null;
  const Icon = cfg.icon;
  const href = cfg.href ?? captureHref;

  return (
    <section aria-label={t("home.next.aria")} className={className}>
      <Link
        href={href}
        className="flex items-center gap-4 rounded-blob bg-white p-5 shadow-clay-soft transition hover:scale-[1.01] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-utility font-extrabold uppercase tracking-wide text-brand-600">
            {t("home.next.label")}
          </span>
          <span className="block text-base font-black leading-snug text-ink">
            {t(cfg.titleKey)}
          </span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0 text-ink/60" aria-hidden="true" />
      </Link>
    </section>
  );
}
