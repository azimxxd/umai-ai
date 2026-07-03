"use client";

import { useEffect } from "react";

/**
 * Registers the manual service worker (public/sw.js) in production only.
 * Dev is skipped because HMR and SW caching fight each other; registering
 * during `next dev` causes stale-bundle bugs that are confusing to debug.
 */
export default function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Registration failure (e.g. unsupported context) is non-fatal —
      // the app works fine without offline/install support.
    });
  }, []);

  return null;
}
