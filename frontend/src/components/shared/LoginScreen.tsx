"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, UserRound } from "@/components/icons";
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

export default function LoginScreen({ compact = false }: { compact?: boolean }) {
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
  const [consent, setConsent] = useState(false);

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
            consent,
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

  const canType =
    nick.trim().length > 0 &&
    (mode !== "recover" || parentCode.trim().length > 0) &&
    (mode !== "register" || consent);

  const title =
    mode === "login"
      ? t("login.title.login")
      : mode === "register"
        ? t("login.title.register")
        : t("login.title.recover");

  return (
    <main
      className={`flex min-h-screen flex-col items-center bg-paper ${
        compact ? "gap-6 p-4 pb-10" : "justify-center gap-8 p-8"
      }`}
    >
      <div className={`flex w-full flex-col gap-6 ${compact ? "max-w-sm" : "max-w-md"}`}>
        <div className="flex items-center justify-between">
          <p className="heading-5 tracking-tight" aria-label="Umai.AI">
            <span className="text-ink">Umai</span>
            <span className="text-brand-500">.AI</span>
          </p>
          <LangSwitch />
        </div>

        <div
          className={`flex w-full flex-col gap-6 rounded-3xl bg-white shadow-clay-soft ${
            compact ? "p-6" : "p-8"
          } ${shake ? "animate-wiggle" : ""}`}
        >
          <h1 className={`${compact ? "heading-5" : "heading-4"} text-center text-ink`}>{title}</h1>

          <Field icon={<UserRound className="h-4 w-4" aria-hidden="true" />} label={t("login.nick.label")}>
            <input
              value={nick}
              onChange={(e) => setNick(e.target.value)}
              autoCapitalize="off"
              autoComplete="off"
              maxLength={20}
              disabled={busy}
              className={`${inputClass} text-xl`}
            />
          </Field>

          {mode === "register" && (
            <>
              <Field label={t("login.name.label")}>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={24}
                  placeholder={t("login.name.placeholder")}
                  disabled={busy}
                  className={inputClass}
                />
              </Field>

              <div
                role="radiogroup"
                aria-label={t("login.avatar.aria")}
                className="flex flex-wrap justify-center gap-2"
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
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl transition active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60 ${
                      avatar === a
                        ? "bg-brand-50 ring-2 ring-brand-500"
                        : "bg-slate-50 hover:bg-brand-50"
                    }`}
                  >
                    <Avatar avatar={a} className="h-full w-full" alt="" />
                  </button>
                ))}
              </div>

              <Field label={t("login.parentCode.register.label")} hint={t("login.parentCode.hint")}>
                <input
                  value={parentCode}
                  onChange={(e) => setParentCode(e.target.value)}
                  maxLength={20}
                  placeholder={t("login.parentCode.placeholder")}
                  disabled={busy}
                  className={inputClass}
                />
              </Field>

              <div className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4">
                <input
                  id="consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  disabled={busy}
                  className="mt-1 h-5 w-5 shrink-0 accent-brand-500"
                />
                <div className="flex flex-col gap-1">
                  <label htmlFor="consent" className="body-4 text-ink">
                    {t("privacy.consent.label")}
                  </label>
                  <Link href="/privacy" className="caption-5 font-semibold text-brand-600 underline underline-offset-2">
                    {t("privacy.consent.link")}
                  </Link>
                </div>
              </div>
            </>
          )}

          {mode === "recover" && (
            <Field
              icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
              label={t("login.parentCode.recover.label")}
            >
              <input
                value={parentCode}
                onChange={(e) => setParentCode(e.target.value)}
                maxLength={20}
                disabled={busy}
                className={inputClass}
              />
            </Field>
          )}

          <div className="flex flex-col items-center gap-3">
            <span className="body-4 text-ink/70">
              {mode === "recover" ? t("login.pin.newLabel") : t("login.pin.label")}
            </span>
            <PinPad value={pin} onChange={onPinChange} disabled={busy || !canType} />
            {!canType && !busy && (
              <p className="caption-5 text-ink/60">
                {nick.trim().length > 0 && mode === "register" && !consent
                  ? t("privacy.consent.needed")
                  : t("login.pin.needNick")}
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-coral-50 px-4 py-3 text-center text-sm font-semibold text-coral-600"
            >
              {error}
            </div>
          )}

          {busy && (
            <p className="text-center text-sm font-semibold text-ink/60" aria-live="polite">
              {t("login.busy")}
            </p>
          )}
        </div>

        <div className="flex flex-col items-center gap-1">
          {mode === "login" ? (
            <>
              <button type="button" onClick={() => switchMode("register")} className={linkClass}>
                {t("login.link.register")}
              </button>
              <button type="button" onClick={() => switchMode("recover")} className={linkClass}>
                {t("login.link.forgotPin")}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => switchMode("login")} className={linkClass}>
              {t("login.link.backToLogin")}
            </button>
          )}
        </div>

        <div className="flex items-center justify-center gap-4 border-t border-slate-200 pt-6">
          <button
            type="button"
            onClick={() => {
              setGuest();
              router.push("/");
            }}
            className="button-md min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-ink transition hover:bg-slate-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            {t("login.guest")}
          </button>
          <a href="/parent" className={`${linkClass} text-ink/60 hover:text-ink`}>
            {t("login.parentLink")}
          </a>
        </div>
      </div>
    </main>
  );
}

const inputClass =
  "min-h-12 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center text-lg font-semibold text-ink placeholder:text-ink/30 transition hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:opacity-60";

const linkClass =
  "min-h-11 rounded-lg px-2 text-sm font-semibold text-brand-600 underline-offset-4 transition hover:text-brand-700 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300";

function Field({
  label,
  hint,
  icon,
  children,
}: {
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="body-4 flex items-center gap-2 text-ink/70">
        {icon}
        {label}
      </span>
      {children}
      {hint && <span className="caption-5 text-center text-ink/60">{hint}</span>}
    </label>
  );
}
