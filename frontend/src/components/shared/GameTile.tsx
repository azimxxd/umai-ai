"use client";

import Link from "next/link";
import { Lock, type LucideIcon } from "lucide-react";

export interface GameTileProps {
  href: string;
  label: string;
  icon: LucideIcon;
  gradient: string;
  textClass: string;
  iconClass?: string;
  subtitle?: string;
  subtitleClass?: string;
  disabled?: boolean;
  disabledLabel?: string;
}

export default function GameTile({
  href,
  label,
  icon: Icon,
  gradient,
  textClass,
  iconClass = "bg-white/25",
  subtitle,
  subtitleClass = "text-white/90",
  disabled = false,
  disabledLabel,
}: GameTileProps) {
  const content = (
    <>
      <span className={`inline-flex w-fit rounded-2xl p-2.5 ${iconClass}`}>
        <Icon className={`h-6 w-6 ${textClass}`} aria-hidden="true" />
      </span>
      <span className="flex flex-col gap-1">
        <span className={`block text-label font-extrabold leading-tight ${textClass}`}>
          {label}
        </span>
        {subtitle && (
          <span className={`block text-utility font-bold leading-snug ${subtitleClass}`}>
            {subtitle}
          </span>
        )}
      </span>
      {disabled && disabledLabel && (
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-white/60 px-2.5 py-1 text-utility font-extrabold text-ink/60">
          <Lock className="h-3 w-3" aria-hidden="true" />
          {disabledLabel}
        </span>
      )}
    </>
  );

  const className = `flex min-h-[9rem] flex-col justify-between gap-3 rounded-blob bg-gradient-to-br p-5 shadow-clay-soft transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${gradient}`;

  if (disabled) {
    return (
      <div aria-disabled="true" className={`${className} cursor-not-allowed opacity-80`}>
        {content}
      </div>
    );
  }

  return (
    <Link href={href} className={`${className} hover:scale-[1.03]`}>
      {content}
    </Link>
  );
}
