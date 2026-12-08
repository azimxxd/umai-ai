"use client";

import BottomNav from "@/components/mobile/BottomNav";
import ProfileContent from "@/components/shared/ProfileContent";

export default function MobileProfile() {
  return (
    <>
      <main id="main" className="mx-auto min-h-screen max-w-2xl bg-paper px-4 pb-28 pt-6">
        <ProfileContent />
      </main>
      <BottomNav />
    </>
  );
}
