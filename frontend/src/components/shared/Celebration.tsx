"use client";

/** Shared "instant, visual" reward burst for activity finish screens
 * (QuizGame, PracticeGame). Consistent look everywhere so a child learns
 * one signal for "you did it" instead of a different animation per game.
 * Respects both the app's own "Меньше анимаций" setting (skips rendering
 * entirely) and the OS-level prefers-reduced-motion (CSS fallback). */
import { useEffect, useMemo, useState } from "react";
import { getSettings } from "@/lib/settings";

const EMOJI = ["⭐", "✨", "🎉", "🎊"];
const PIECE_COUNT = 18;

export default function Celebration({ active = true }: { active?: boolean }) {
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    setReduceMotion(getSettings().reduceMotion);
  }, []);

  const pieces = useMemo(
    () =>
      Array.from({ length: PIECE_COUNT }, (_, i) => ({
        id: i,
        left: Math.round(Math.random() * 100),
        delay: Math.round(Math.random() * 300),
        duration: 1300 + Math.round(Math.random() * 900),
        emoji: EMOJI[i % EMOJI.length],
        size: 15 + Math.round(Math.random() * 13),
      })),
    [],
  );

  if (!active || reduceMotion) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {pieces.map((p) => (
        <span
          key={p.id}
          className="umai-celebration-piece"
          style={{
            left: `${p.left}%`,
            fontSize: `${p.size}px`,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
          }}
        >
          {p.emoji}
        </span>
      ))}
      <style jsx>{`
        .umai-celebration-piece {
          position: absolute;
          top: -10%;
          animation-name: umai-celebration-fall;
          animation-timing-function: ease-in;
          animation-fill-mode: forwards;
        }
        @keyframes umai-celebration-fall {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(420px) rotate(340deg);
            opacity: 0;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .umai-celebration-piece {
            animation: none;
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
