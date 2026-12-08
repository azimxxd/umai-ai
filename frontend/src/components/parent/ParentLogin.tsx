"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "@/components/icons";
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
    <main className="flex min-h-screen items-center justify-center px-4 py-8">
      <div className="flex w-full max-w-sm flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-1 text-center">
          <div className="mb-2 grid h-12 w-12 place-items-center rounded-xl bg-brand-100 text-brand-700">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="heading-4 text-ink">Родительский кабинет</h1>
          <p className="body-6 text-ink/70">
            Вход по никнейму ребёнка и родительскому коду
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex w-full flex-col gap-4 rounded-blob bg-white p-4 sm:p-6 shadow-clay-soft"
        >
          <label className="flex flex-col gap-2">
            <span className="body-6 text-ink/70">Ник ребёнка</span>
            <input
              value={nick}
              onChange={(e) => setNick(e.target.value)}
              autoCapitalize="off"
              autoComplete="off"
              maxLength={20}
              disabled={busy}
              className="min-h-12 rounded-xl border border-brand-200 bg-white px-3 py-2 body-3 text-ink hover:border-brand-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60"
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="body-6 text-ink/70">Родительский код</span>
            <input
              type="password"
              value={parentCode}
              onChange={(e) => setParentCode(e.target.value)}
              autoComplete="off"
              maxLength={32}
              disabled={busy}
              className="min-h-12 rounded-xl border border-brand-200 bg-white px-3 py-2 body-3 text-ink hover:border-brand-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-coral-50 px-4 py-3 text-center body-4 text-coral-600"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="min-h-12 rounded-xl bg-brand-500 px-4 py-2 button-md text-white motion-safe:transition-transform enabled:hover:bg-brand-600 motion-safe:enabled:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Входим…" : "Войти"}
          </button>
        </form>

        <Link
          href="/login"
          className="flex min-h-12 items-center gap-2 rounded-xl px-3 button-sm text-brand-700 motion-safe:transition-transform hover:bg-brand-50 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Вернуться к входу ученика
        </Link>
      </div>
    </main>
  );
}
