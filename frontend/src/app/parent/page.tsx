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

  if (!mounted) return null;

  return authed ? (
    <ParentDashboard onLogout={() => setAuthed(false)} />
  ) : (
    <ParentLogin onSuccess={() => setAuthed(true)} />
  );
}
