"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Sparkles, UserRound } from "lucide-react";
import { AVATARS } from "@/lib/profile";
import { clearGuest, setGuest, setToken } from "@/lib/auth";
import { login, register, recover, type AuthResponse } from "@/lib/authApi";
import { ApiError } from "@/lib/api";
import { mergeOnFirstLogin } from "@/lib/sync";
import { useLang } from "@/lib/i18n";
import PinPad from "@/components/shared/PinPad";
import LangSwitch from "@/components/shared/LangSwitch";
import Avatar from "@/components/shared/Avatar";

type Mode = "login" | "register" | "recover";

export default function DesktopLogin() {
  const router = useRouter();
  const { t } = useLang();
  const [mode, setMode] = useState<Mode>("login");
  const [nick, setNick] = useState("");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [parentCode, setParentCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (!shake) return;
    const t = setTimeout(() => setShake(false), 400);
    return () => clearTimeout(t);
  }, [shake]);

  const resetPin = () => setPin("");

  const onSuccess = async (data: AuthResponse) => {
    setToken(data.token);
    clearGuest();
    await mergeOnFirstLogin();
    router.push("/");
  };

  const runAuth = async (fn: () => Promise<AuthResponse>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await fn();
      await onSuccess(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : t("login.error.generic"),
      );
      setShake(true);
      resetPin();
    } finally {
      setBusy(false);
    }
  };

  const onPinChange = (v: string) => {
    setPin(v);
    if (v.length === 4 && !busy) {
      if (mode === "login") {
        void runAuth(() => login(nick.trim(), v));
      } else if (mode === "register") {
        void runAuth(() =>
          register({
            nick: nick.trim(),
            pin: v,
            parent_code: parentCode.trim() || undefined,
            name: name.trim() || undefined,
            avatar,
          }),
        );
      } else {
        void runAuth(() => recover(nick.trim(), parentCode.trim(), v));
      }
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    resetPin();
  };

  const canType = nick.trim().length > 0 && (mode !== "recover" || parentCode.trim().length > 0);

  return (
    <main className="bg-confetti flex min-h-screen items-center justify-center p-8">
      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <LangSwitch className="self-end" />
        <div className="flex flex-col items-center gap-2">
          <div className="animate-float flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-sunny-400 to-sunny-500 shadow-clay-sunny">
            <Sparkles className="h-8 w-8 text-ink" aria-hidden="true" />
          </div>
          <h1 className="text-center text-2xl font-black text-ink">
            {mode === "login" && t("login.title.login")}
            {mode === "register" && t("login.title.register")}
            {mode === "recover" && t("login.title.recover")}
          </h1>
        </div>

        <div
          className={`flex w-full flex-col gap-5 rounded-blob bg-white p-8 shadow-clay-soft ${
            shake ? "animate-wiggle" : ""
          }`}
        >
          {/* Nick */}
          <label className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-sm font-extrabold text-ink/60">
              <UserRound className="h-4 w-4" aria-hidden="true" />
              {t("login.nick.label")}
            </span>
            <input
              value={nick}
              onChange={(e) => setNick(e.target.value)}
              autoCapitalize="off"
              autoComplete="off"
              maxLength={20}
              placeholder={t("login.nick.label")}
              aria-label={t("login.nick.label")}
              disabled={busy}
              className="rounded-2xl border-2 border-brand-100 bg-brand-50/40 px-4 py-3 text-center text-2xl font-black text-ink placeholder-ink/30 focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
            />
          </label>

          {mode === "register" && (
            <>
              <label className="flex flex-col gap-2">
                <span className="text-sm font-extrabold text-ink/60">
                  {t("login.name.label")}
                </span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={24}
                  placeholder={t("login.name.placeholder")}
                  aria-label={t("login.name.placeholder")}
                  disabled={busy}
                  className="rounded-2xl border-2 border-brand-100 bg-brand-50/40 px-4 py-3 text-center text-lg font-extrabold text-ink placeholder-ink/30 focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
                />
              </label>

              <div
                role="radiogroup"
                aria-label={t("login.avatar.aria")}
                className="flex flex-wrap justify-center gap-2.5"
              >
                {AVATARS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={avatar === a}
                    aria-label={t("login.avatar.aria.one", { a })}
                    onClick={() => setAvatar(a)}
                    disabled={busy}
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60 ${
                      avatar === a
                        ? "bg-gradient-to-br from-brand-400 to-brand-600 shadow-clay"
                        : "bg-brand-50 hover:bg-brand-100"
                    }`}
                  >
                    <Avatar avatar={a} className="h-full w-full" alt="" />
                  </button>
                ))}
              </div>

              <label className="flex flex-col gap-2">
                <span className="text-sm font-extrabold text-ink/60">
                  {t("login.parentCode.register.label")}
                </span>
                <input
                  value={parentCode}
                  onChange={(e) => setParentCode(e.target.value)}
                  maxLength={20}
                  placeholder={t("login.parentCode.placeholder")}
                  aria-label={t("login.parentCode.recover.label")}
                  disabled={busy}
                  className="rounded-2xl border-2 border-brand-100 bg-brand-50/40 px-4 py-3 text-center text-lg font-extrabold text-ink placeholder-ink/30 focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
                />
                <span className="text-center text-xs font-semibold text-ink/60">
                  {t("login.parentCode.hint")}
                </span>
              </label>
            </>
          )}

          {mode === "recover" && (
            <label className="flex flex-col gap-2">
              <span className="flex items-center gap-1.5 text-sm font-extrabold text-ink/60">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                {t("login.parentCode.recover.label")}
              </span>
              <input
                value={parentCode}
                onChange={(e) => setParentCode(e.target.value)}
                maxLength={20}
                placeholder={t("login.parentCode.recover.label")}
                aria-label={t("login.parentCode.recover.label")}
                disabled={busy}
                className="rounded-2xl border-2 border-brand-100 bg-brand-50/40 px-4 py-3 text-center text-lg font-extrabold text-ink placeholder-ink/30 focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
              />
            </label>
          )}

          {/* PIN */}
          <div className="flex flex-col items-center gap-2">
            <span className="text-sm font-extrabold text-ink/60">
              {mode === "recover" ? t("login.pin.newLabel") : t("login.pin.label")}
            </span>
            <PinPad value={pin} onChange={onPinChange} disabled={busy || !canType} />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-gradient-to-br from-rose-100 to-rose-50 px-4 py-3 text-center text-sm font-extrabold text-rose-600 shadow-clay-soft"
            >
              {error}
            </div>
          )}

          {busy && (
            <p className="text-center text-sm font-bold text-ink/60" aria-live="polite">
              {t("login.busy")}
            </p>
          )}
        </div>

        {/* Mode switch links */}
        <div className="flex flex-col items-center gap-2 text-sm font-extrabold">
          {mode === "login" && (
            <>
              <button
                type="button"
                onClick={() => switchMode("recover")}
                className="text-brand-500 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                {t("login.link.forgotPin")}
              </button>
              <button
                type="button"
                onClick={() => switchMode("register")}
                className="text-brand-500 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                {t("login.link.register")}
              </button>
            </>
          )}
          {mode !== "login" && (
            <button
              type="button"
              onClick={() => switchMode("login")}
              className="text-brand-500 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              {t("login.link.backToLogin")}
            </button>
          )}
        </div>

        {/* Guest escape */}
        <button
          type="button"
          onClick={() => {
            setGuest();
            router.push("/");
          }}
          className="rounded-2xl bg-white/70 px-5 py-2.5 text-sm font-extrabold text-ink/60 shadow-clay-soft transition hover:bg-white focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          {t("login.guest")}
        </button>
        <a
          href="/parent"
          className="mt-3 block text-center text-xs font-bold text-ink/60 underline-offset-2 transition hover:text-ink/60 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          {t("login.parentLink")}
        </a>
      </div>
    </main>
  );
}
