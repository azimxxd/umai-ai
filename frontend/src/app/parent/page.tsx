"use client";

import { useEffect, useState } from "react";
import { isParentAuthed } from "@/lib/parentAuth";
import ParentLogin from "@/components/parent/ParentLogin";
import ParentDashboard from "@/components/parent/ParentDashboard";

export default function ParentPage() {
  // Client-only auth check: avoids SSR/localStorage mismatch on static export.
  const [mounted, setMounted] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    setMounted(true);
    setAuthed(isParentAuthed());
  }, []);

  if (!mounted) {
    return (
      <main aria-busy="true" className="mx-auto w-full max-w-sm space-y-4 px-4 py-8">
        <div aria-hidden="true" className="mx-auto h-8 w-48 rounded-lg bg-brand-100" />
        <div aria-hidden="true" className="h-48 rounded-blob bg-white" />
      </main>
    );
  }

  return authed ? (
    <ParentDashboard onLogout={() => setAuthed(false)} />
  ) : (
    <ParentLogin onSuccess={() => setAuthed(true)} />
  );
}
