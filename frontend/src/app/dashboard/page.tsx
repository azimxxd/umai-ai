"use client";

import { useDevice } from "@/lib/useDevice";
import MobileWorkspace from "@/components/mobile/MobileWorkspace";
import DesktopWorkspace from "@/components/desktop/DesktopWorkspace";

export default function Page() {
  const device = useDevice();
  if (!device) return <div className="min-h-screen" aria-busy="true" />;
  return device === "mobile" ? <MobileWorkspace /> : <DesktopWorkspace />;
}
