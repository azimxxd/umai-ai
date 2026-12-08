"use client";

import { useDevice } from "@/lib/useDevice";
import MobileCards from "@/components/mobile/MobileCards";
import DesktopShell from "@/components/desktop/DesktopShell";

export default function Page() {
  const device = useDevice();
  if (!device) {
    return (
      <main aria-busy="true" className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6">
        <div aria-hidden="true" className="h-8 w-24 rounded-lg bg-brand-100" />
        <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-24 rounded-2xl bg-white" />
          ))}
        </div>
      </main>
    );
  }
  if (device === "mobile") return <MobileCards />;
  return (
    <DesktopShell>
      <div className="mx-auto max-w-6xl">
        <MobileCards hideNav />
      </div>
    </DesktopShell>
  );
}
