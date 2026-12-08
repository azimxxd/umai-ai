"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "@/components/icons";
import { useLang } from "@/lib/i18n";
import { isNative } from "@/lib/platform";

const DISMISSED_KEY = "umai.installHintDismissed";

/** Minimal shape of the non-standard `beforeinstallprompt` event. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    // iOS Safari legacy flag.
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function dismiss(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // storage full/blocked — hint just won't persist dismissal this session
  }
}

/**
 * Small dismissible banner nudging mobile-web visitors to install the PWA.
 * Hidden entirely inside the Capacitor native app (already "installed"),
 * when already running standalone, or once the user has dismissed it.
 */
export default function InstallHint() {
  const { t } = useLang();
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isNative() || isStandalone() || isDismissed()) return;

    if (isIos()) {
      // iOS Safari never fires beforeinstallprompt — show static instructions.
      setIosHint(true);
      setVisible(true);
      return;
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  if (!visible) return null;

  const handleDismiss = () => {
    dismiss();
    setVisible(false);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    dismiss();
    setVisible(false);
  };

  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-clay-soft"
    >
      <span className="inline-flex shrink-0 rounded-xl bg-brand-100 p-2 text-brand-600">
        <Download className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink">
          {t("install.title")}
        </p>
        {iosHint ? (
          <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-ink/60">
            <Share className="h-3.5 w-3.5" aria-hidden="true" />
            {t("install.ios")}
          </p>
        ) : (
          <button
            type="button"
            onClick={handleInstall}
            className="mt-1 text-xs font-bold text-brand-600 underline underline-offset-2"
          >
            {t("install.cta")}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={t("install.dismiss")}
        className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full p-2 text-ink/60 transition hover:bg-ink/5 hover:text-ink/70"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
