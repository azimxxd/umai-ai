"use client";
import { useEffect, useState } from "react";
import { getSyncState, SYNC_EVENT, type SyncState } from "@/lib/sync";
import { useLang } from "@/lib/i18n";
import { getToken } from "@/lib/auth";

export default function SyncStatus() {
  const [state, setState] = useState<SyncState>(getSyncState);
  const { t } = useLang();
  useEffect(() => {
    const update = () => setState(getSyncState());
    window.addEventListener(SYNC_EVENT, update);
    return () => window.removeEventListener(SYNC_EVENT, update);
  }, []);
  if (state === "saved") return null;
  return <p role={state === "error" ? "alert" : "status"}
    className="bg-sunny-100 px-4 py-3 text-center text-sm font-semibold text-ink print:hidden">
    {t(state === "pending" ? "sync.pending" : "sync.error")}
    {state === "pending" && !getToken() && (
      <a href="/login" className="ml-2 font-bold underline">{t("sync.signIn")}</a>
    )}
  </p>;
}
