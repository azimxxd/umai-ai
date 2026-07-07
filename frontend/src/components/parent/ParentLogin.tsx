"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { ApiError } from "@/lib/api";
import { parentLogin } from "@/lib/parentApi";
import { setParentNick, setParentToken } from "@/lib/parentAuth";

export default function ParentLogin({ onSuccess }: { onSuccess: () => void }) {
  const [nick, setNick] = useState("");
  const [parentCode, setParentCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const canSubmit = nick.trim().length >= 3 && parentCode.trim().length >= 6 && !busy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError("");
    try {
      const res = await parentLogin(nick.trim(), parentCode.trim());
      setParentToken(res.token);
      setParentNick(res.nick);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Что-то пошло не так. Попробуйте ещё раз.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-50/40 p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-1 text-center">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-extrabold text-brand-600 shadow-clay-soft">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            Взрослая зона
          </div>
          <h1 className="text-title font-black text-ink">Родительский кабинет</h1>
          <p className="text-sm font-semibold text-ink/60">
            Вход по никнейму ребёнка и родительскому коду
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex w-full flex-col gap-4 rounded-blob bg-white p-6 shadow-clay-soft"
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink/60">Ник ребёнка</span>
            <input
              value={nick}
              onChange={(e) => setNick(e.target.value)}
              autoCapitalize="off"
              autoComplete="off"
              maxLength={20}
              placeholder="Ник ребёнка"
              aria-label="Ник ребёнка"
              disabled={busy}
              className="rounded-2xl border-2 border-brand-100 bg-brand-50/30 px-4 py-2.5 text-base font-semibold text-ink placeholder-ink/60 focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink/60">Родительский код</span>
            <input
              type="password"
              value={parentCode}
              onChange={(e) => setParentCode(e.target.value)}
              autoComplete="off"
              maxLength={32}
              placeholder="Родительский код"
              aria-label="Родительский код"
              disabled={busy}
              className="rounded-2xl border-2 border-brand-100 bg-brand-50/30 px-4 py-2.5 text-base font-semibold text-ink placeholder-ink/60 focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 px-4 py-2.5 text-center text-sm font-semibold text-rose-600"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="mt-1 rounded-2xl bg-brand-500 px-4 py-3 text-sm font-extrabold text-white shadow-clay-soft transition hover:bg-brand-600 disabled:opacity-50"
          >
            {busy ? "Входим…" : "Войти"}
          </button>
        </form>

        <Link
          href="/login"
          className="text-utility font-semibold text-ink/60 underline-offset-4 hover:underline"
        >
          ← Вернуться к входу ученика
        </Link>
      </div>
    </main>
  );
}
