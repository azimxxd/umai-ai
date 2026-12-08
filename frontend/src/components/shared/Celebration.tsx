"use client";

import { useEffect, useState } from "react";
import { Sparkles, Star } from "@/components/icons";
import { getSettings } from "@/lib/settings";

export default function Celebration({ active = true }: { active?: boolean }) {
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    setReduceMotion(getSettings().reduceMotion);
  }, []);

  if (!active || reduceMotion) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden" aria-hidden="true">
      {[12, 24, 38, 62, 76, 88].map((position, index) => {
        const Icon = index % 2 === 0 ? Star : Sparkles;
        return (
          <span
            key={position}
            className="celebration-piece absolute top-8 text-sunny-500"
            style={{ left: `${position}%`, animationDelay: `${(index % 3) * 40}ms` }}
          >
            <Icon className="h-4 w-4" />
          </span>
        );
      })}
      <style jsx>{`
        .celebration-piece {
          animation: celebration 400ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes celebration {
          from { transform: translateY(16px) scale(0.6); opacity: 0; }
          35% { opacity: 1; }
          to { transform: translateY(-24px) scale(1); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
