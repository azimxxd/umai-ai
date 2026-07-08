"use client";

/** Full-screen first-run story tutorial (4 clay-art slides) for children
 * 6-10. Mirrors A11yOnboarding.tsx's localStorage seen-flag pattern (own,
 * uncoupled key via lib/tutorial.ts) and ActivityPanel's ACTIVITY_ART
 * background-image treatment for the slide art. Renders above everything,
 * including the (non-modal, inline) A11yOnboarding card.
 */

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { ACTIVITY_ART, type ActivityArt } from "@/components/shared/ActivityPanel";
import { useLang } from "@/lib/i18n";
import { getSettings } from "@/lib/settings";
import {
  consumeForceOpen,
  hasSeenTutorial,
  markTutorialSeen,
  TUTORIAL_OPEN_EVENT,
} from "@/lib/tutorial";

interface Slide {
  art: ActivityArt;
  emoji: string;
  titleKey: string;
  bodyKey: string;
}

const SLIDES: Slide[] = [
  { art: "reward", emoji: "👋", titleKey: "tutorial.s0.title", bodyKey: "tutorial.s0.body" },
  { art: "scan", emoji: "📸✨", titleKey: "tutorial.s1.title", bodyKey: "tutorial.s1.body" },
  { art: "speech", emoji: "🎧", titleKey: "tutorial.s2.title", bodyKey: "tutorial.s2.body" },
  { art: "cards", emoji: "🎮", titleKey: "tutorial.s3.title", bodyKey: "tutorial.s3.body" },
];

const SWIPE_THRESHOLD = 40;

export default function TutorialOverlay() {
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const { t } = useLang();

  const dialogRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const touchStartX = useRef<number | null>(null);

  const close = useCallback(() => setVisible(false), []);

  const skip = useCallback(() => {
    markTutorialSeen();
    close();
  }, [close]);

  const finish = useCallback(() => {
    markTutorialSeen();
    close();
  }, [close]);

  // Open on first run (if not seen yet), and re-open on demand from the
  // "Как играть?" replay buttons — regardless of the seen-flag.
  useEffect(() => {
    if (!hasSeenTutorial() || consumeForceOpen()) {
      setReduceMotion(getSettings().reduceMotion);
      setIndex(0);
      setVisible(true);
    }

    const openHandler = () => {
      setReduceMotion(getSettings().reduceMotion);
      setIndex(0);
      setVisible(true);
    };
    window.addEventListener(TUTORIAL_OPEN_EVENT, openHandler);
    return () => window.removeEventListener(TUTORIAL_OPEN_EVENT, openHandler);
  }, []);

  // Focus the primary action whenever the modal opens or the slide changes.
  useEffect(() => {
    if (!visible) return;
    primaryRef.current?.focus();
  }, [visible, index]);

  // Esc = skip, same pattern as ReadingMode's close-on-Esc.
  useEffect(() => {
    if (!visible) return;
    const handler = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") skip();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [visible, skip]);

  if (!visible) return null;

  const total = SLIDES.length;
  const isFirst = index === 0;
  const isLast = index === total - 1;
  const slide = SLIDES[index];

  const next = () => setIndex((i) => Math.min(i + 1, total - 1));
  const back = () => setIndex((i) => Math.max(i - 1, 0));

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    touchStartX.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (endX === undefined) return;
    const deltaX = endX - startX;
    if (Math.abs(deltaX) < SWIPE_THRESHOLD) return;
    if (deltaX < 0) {
      if (isLast) finish();
      else next();
    } else if (!isFirst) {
      back();
    }
  };

  // Simple focus trap: Tab wraps within the dialog's focusable elements.
  const handleTrapTab = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 p-4"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("tutorial.aria")}
        onKeyDown={handleTrapTab}
        className={`flex w-full max-w-sm flex-col overflow-hidden rounded-blob bg-white shadow-clay ${
          reduceMotion ? "" : "animate-fade-in"
        }`}
      >
        <div className="relative min-h-[11rem]">
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${ACTIVITY_ART[slide.art]})` }}
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-white/90 via-white/10 to-transparent"
          />
          <span aria-hidden="true" className="absolute bottom-3 right-4 text-5xl leading-none">
            {slide.emoji}
          </span>
        </div>

        <div className="flex flex-col gap-3 p-6">
          <h2 className="text-title font-black text-ink">{t(slide.titleKey)}</h2>
          <p className="text-sm font-semibold leading-relaxed text-ink/70">
            {t(slide.bodyKey)}
          </p>

          <div className="mt-1 flex items-center justify-center gap-2">
            {SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={t("tutorial.step", { n: i + 1, total })}
                aria-current={i === index ? "step" : undefined}
                className={`h-2.5 w-2.5 rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  i === index ? "bg-brand-500" : "bg-brand-100"
                }`}
              />
            ))}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div>
              {!isFirst && (
                <button
                  type="button"
                  onClick={back}
                  className="min-h-11 rounded-2xl px-4 py-2 text-sm font-extrabold text-ink/60 transition hover:bg-ink/5 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  {t("tutorial.back")}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!isLast && (
                <button
                  type="button"
                  onClick={skip}
                  className="min-h-11 rounded-2xl px-4 py-2 text-sm font-extrabold text-ink/60 transition hover:bg-ink/5 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  {t("tutorial.skip")}
                </button>
              )}
              <button
                ref={primaryRef}
                type="button"
                onClick={isLast ? finish : next}
                className="min-h-11 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-5 py-2 text-sm font-extrabold text-white shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                {isLast ? t("tutorial.start") : t("tutorial.next")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
