"use client";

import { useDevice } from "@/lib/useDevice";
import MobileCards from "@/components/mobile/MobileCards";
import DesktopShell from "@/components/desktop/DesktopShell";

export default function Page() {
  const device = useDevice();
  if (!device) return <div className="min-h-screen" aria-busy="true" />;
  if (device === "mobile") return <MobileCards />;
  // Desktop variant of this screen isn't in this phase — reuse the mobile
  // tile layout inside the desktop chrome (sidebar nav instead of the
  // mobile BottomNav, which would otherwise float over desktop content).
  return (
    <DesktopShell>
      <div className="mx-auto max-w-3xl">
        <MobileCards hideNav />
      </div>
    </DesktopShell>
  );
}
