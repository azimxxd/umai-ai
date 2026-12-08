"use client";

/** "Сегодня: ..." — the single next-step CTA on Home. Picks ONE suggestion
 * (see lib/suggest.ts) so a child always has one clear goal instead of a
 * menu of activities to choose from. */
import Link from "next/link";
import { ArrowRight, BookOpen, Camera, HelpCircle, Layers, Trophy } from "@/components/icons";
import type { AppIcon } from "@/components/icons";
import { useLang } from "@/lib/i18n";
import type { SuggestionKind } from "@/lib/suggest";

const CONFIG: Partial<
  Record<SuggestionKind, { icon: AppIcon; titleKey: string; href?: string }>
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
        className={`flex flex-col items-center gap-2 rounded-3xl bg-mint-50 p-6 text-center ${className}`}
      >
        <Trophy className="h-8 w-8 text-mint-500" aria-hidden="true" />
        <p className="heading-6 text-ink-fixed">
          {t("home.next.done.title")}
        </p>
        <p className="body-6 text-ink-fixed/70">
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
        className="flex items-center gap-4 rounded-3xl bg-white p-6 shadow-clay-soft transition hover:-translate-y-0.5 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="caption-3 block uppercase tracking-wide text-brand-600">
            {t("home.next.label")}
          </span>
          <span className="body-1 block text-ink">
            {t(cfg.titleKey)}
          </span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0 text-ink/60" aria-hidden="true" />
      </Link>
    </section>
  );
}
