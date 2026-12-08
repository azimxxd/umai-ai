"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import PinPad from "@/components/shared/PinPad";

const focusRing = "focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300";
const button = `button-sm flex min-h-12 items-center justify-center rounded-2xl px-4 transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

/**
 * Inline "delete account" panel. The child confirms with their PIN, a parent
 * by typing the child's nickname. No modal: it opens in place.
 */
export default function DeleteAccount({
  confirmWith,
  nick,
  onDelete,
  onDeleted,
  className = "",
}: {
  confirmWith: "pin" | "nick";
  nick?: string;
  onDelete: (value: string) => Promise<void>;
  onDeleted: () => void;
  className?: string;
}) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ready = confirmWith === "pin" ? value.length === 4 : value.trim().toLowerCase() === (nick ?? "").toLowerCase();

  const submit = async (input = value) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onDelete(confirmWith === "pin" ? input : input.trim());
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError && err.status !== 0 ? err.message : t("account.delete.error"));
      if (confirmWith === "pin") setValue("");
      setBusy(false);
    }
  };

  const close = () => {
    setOpen(false);
    setValue("");
    setError("");
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${button} self-start border border-coral-300 bg-white text-coral-600 hover:bg-coral-50 ${className}`}
      >
        {t("account.delete.open")}
      </button>
    );
  }

  return (
    <div className={`flex flex-col gap-4 rounded-2xl border border-coral-300 bg-coral-50 p-5 ${className}`}>
      <div className="flex flex-col gap-1">
        <p className="heading-6 text-coral-600">{t("account.delete.title")}</p>
        <p className="body-4 text-ink/80">{t("account.delete.body")}</p>
      </div>

      {confirmWith === "pin" ? (
        <div className="flex flex-col items-center gap-3">
          <span className="body-4 text-ink/70">{t("account.delete.pinLabel")}</span>
          <PinPad
            value={value}
            onChange={(v) => {
              setValue(v);
              if (v.length === 4) void submit(v);
            }}
            disabled={busy}
          />
        </div>
      ) : (
        <label className="flex flex-col gap-2">
          <span className="body-4 text-ink/70">{t("account.delete.nickLabel", { nick: nick ?? "" })}</span>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoCapitalize="off"
            autoComplete="off"
            disabled={busy}
            className="min-h-12 rounded-2xl border border-slate-200 bg-white px-4 text-ink focus:border-coral-400 focus:outline-none focus:ring-4 focus:ring-coral-100"
          />
        </label>
      )}

      {error && (
        <p role="alert" className="body-4 font-semibold text-coral-600">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        {confirmWith === "nick" && (
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!ready || busy}
            className={`${button} bg-coral-600 text-white hover:bg-coral-500`}
          >
            {busy ? t("account.delete.busy") : t("account.delete.confirm")}
          </button>
        )}
        <button
          type="button"
          onClick={close}
          disabled={busy}
          className={`${button} border border-slate-200 bg-white text-ink hover:bg-slate-50`}
        >
          {t("account.delete.cancel")}
        </button>
        {busy && confirmWith === "pin" && (
          <span className="body-4 self-center text-ink/70" aria-live="polite">{t("account.delete.busy")}</span>
        )}
      </div>
    </div>
  );
}
