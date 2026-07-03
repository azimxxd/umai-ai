"use client";

import { useDevice } from "@/lib/useDevice";
import MobileCards from "@/components/mobile/MobileCards";

export default function Page() {
  const device = useDevice();
  if (!device) return <div className="min-h-screen" aria-busy="true" />;
  if (device === "mobile") return <MobileCards />;
  // Desktop variant of this screen isn't in this phase — reuse the mobile
  // layout centred in a wider container.
  return (
    <div className="mx-auto max-w-3xl">
      <MobileCards />
    </div>
  );
}
