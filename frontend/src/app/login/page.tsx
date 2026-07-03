"use client";

import { useDevice } from "@/lib/useDevice";
import MobileLogin from "@/components/mobile/MobileLogin";
import DesktopLogin from "@/components/desktop/DesktopLogin";

export default function Page() {
  const device = useDevice();
  if (!device) return <div className="min-h-screen" aria-busy="true" />;
  return device === "mobile" ? <MobileLogin /> : <DesktopLogin />;
}
