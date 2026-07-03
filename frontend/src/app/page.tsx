"use client";

import { useDevice } from "@/lib/useDevice";
import MobileHome from "@/components/mobile/MobileHome";
import DesktopHome from "@/components/desktop/DesktopHome";

export default function Page() {
  const device = useDevice();
  if (!device) return <div className="min-h-screen" aria-busy="true" />;
  return device === "mobile" ? <MobileHome /> : <DesktopHome />;
}
