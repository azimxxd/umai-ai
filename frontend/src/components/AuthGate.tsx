"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isAuthed, isGuest } from "@/lib/auth";
import { startSyncRetry, syncFromServer } from "@/lib/sync";
import SyncStatus from "@/components/shared/SyncStatus";
import { applySettings } from "@/lib/settings";
import { useLang } from "@/lib/i18n";

export default function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const syncedOnceRef = useRef(false);
  const { lang } = useLang();

  useEffect(() => {
    setMounted(true);
    applySettings();
    return startSyncRetry();
  }, []);

  // Keep <html lang> in sync with the chosen UI language (event-based, same
  // mechanism as useLang everywhere else) — screen readers and browser
  // spell-check/translate need this, not just the visible RU/KZ strings.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const isPublicPath =
    pathname === "/login" ||
    pathname === "/privacy" ||
    pathname === "/parent" ||
    pathname.startsWith("/parent/");
  const allowed = mounted && (isAuthed() || isGuest());

  // Side effects live here, not in render: redirect unauthenticated visitors,
  // and pull server state once per app load for logged-in users.
  useEffect(() => {
    if (!mounted || isPublicPath) return;
    if (!isAuthed() && !isGuest()) {
      router.replace("/login");
      return;
    }
    if (isAuthed() && !syncedOnceRef.current) {
      syncedOnceRef.current = true;
      void syncFromServer();
    }
  }, [mounted, isPublicPath, pathname, router]);

  // Login page and the parent cabinet render their own screen regardless
  // of the (child) auth state.
  if (isPublicPath) {
    return <>{children}</>;
  }

  if (!mounted || !allowed) {
    return <div className="min-h-screen" aria-busy="true" />;
  }

  return <><SyncStatus />{children}</>;
}
