"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

export type Device = "mobile" | "desktop" | null;

const MEDIA_QUERY = "(max-width: 1023px)";

export function useDevice(): Device {
  const [device, setDevice] = useState<Device>(null);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      setDevice("mobile");
      return;
    }

    const mql = window.matchMedia(MEDIA_QUERY);
    setDevice(mql.matches ? "mobile" : "desktop");

    const handleChange = (e: MediaQueryListEvent) => {
      setDevice(e.matches ? "mobile" : "desktop");
    };

    mql.addEventListener("change", handleChange);
    return () => {
      mql.removeEventListener("change", handleChange);
    };
  }, []);

  return device;
}
