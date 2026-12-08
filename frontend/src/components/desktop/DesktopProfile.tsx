"use client";

import DesktopShell from "@/components/desktop/DesktopShell";
import ProfileContent from "@/components/shared/ProfileContent";

export default function DesktopProfile() {
  return (
    <DesktopShell>
      <div className="mx-auto max-w-6xl p-8">
        <ProfileContent wide />
      </div>
    </DesktopShell>
  );
}
