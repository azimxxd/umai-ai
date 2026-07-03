"use client";

import { useDevice } from "@/lib/useDevice";
import MobileProfile from "@/components/mobile/MobileProfile";
import DesktopProfile from "@/components/desktop/DesktopProfile";

export default function Page() {
  const device = useDevice();
  if (!device) return <div className="min-h-screen" aria-busy="true" />;
  return device === "mobile" ? <MobileProfile /> : <DesktopProfile />;
}
