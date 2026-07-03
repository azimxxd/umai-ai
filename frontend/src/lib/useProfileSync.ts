"use client";

import { useEffect, useState } from "react";

const EVENT_NAME = "umai:profile-updated";

/** Bumps a counter whenever a server sync repopulates localStorage, so
 * components re-read getProfile/getStats/getHistory after login/sync. */
export function useProfileTick(): number {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const handler = () => setTick((t) => t + 1);
    window.addEventListener(EVENT_NAME, handler);
    return () => {
      window.removeEventListener(EVENT_NAME, handler);
    };
  }, []);

  return tick;
}
