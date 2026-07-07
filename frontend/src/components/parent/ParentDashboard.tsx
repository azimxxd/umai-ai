"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { ApiError } from "@/lib/api";
import { localDay } from "@/lib/activity";
import {
  changeCode,
  changePin,
  getParentOverview,
  type ParentOverview,
} from "@/lib/parentApi";
import {
  clearParentNick,
  clearParentToken,
  getParentNick,
} from "@/lib/parentAuth";
import Avatar from "@/components/shared/Avatar";

const ACTIVITY_WINDOW_DAYS = 21;

/** Pure helper — does NOT read child localStorage (parent must not touch
 * the child's device-local activity state). Longest consecutive-day streak
 * ending on the last day present in `dates`. */
function streakFromDays(dates: string[]): number {
  const set = new Set(dates);
  if (set.size === 0) return 0;

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const today = localDay();
  let cursor = set.has(today) ? new Date(`${today}T00:00:00`) : null;

  if (!cursor) {
    const yesterday = localDay(new Date(Date.now() - MS_PER_DAY));
    if (set.has(yesterday)) cursor = new Date(`${yesterday}T00:00:00`);
  }
  if (!cursor) return 0;

  let streak = 0;
  while (set.has(localDay(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - MS_PER_DAY);
  }
  return streak;
}

/** Continuous day axis (oldest -> newest) for the bar chart. */
function buildDayAxis(days: number): string[] {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    out.push(localDay(new Date(Date.now() - i * MS_PER_DAY)));
  }
  return out;
}

function formatCreatedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function ParentDashboard({ onLogout }: { onLogout: () => void }) {
  const [overview, setOverview] = useState<ParentOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [pin, setPin] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMsg, setPinMsg] = useState("");
  const [pinErr, setPinErr] = useState("");

  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsg, setCodeMsg] = useState("");
  const [codeErr, setCodeErr] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await getParentOverview();
        if (!cancelled) setOverview(data);
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof ApiError
              ? err.message
              : "Не удалось загрузить данные кабинета.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = () => {
    clearParentToken();
    clearParentNick();
    onLogout();
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg("");
    setPinErr("");
    if (!/^\d{4}$/.test(pin)) {
      setPinErr("PIN должен состоять из 4 цифр.");
      return;
    }
    setPinBusy(true);
    try {
      await changePin(pin);
      setPinMsg(`Новый PIN установлен: ${pin}. Сообщите его ребёнку.`);
      setPin("");
    } catch (err) {
      setPinErr(err instanceof ApiError ? err.message : "Не удалось сменить PIN.");
    } finally {
      setPinBusy(false);
    }
  };

  const handleChangeCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeMsg("");
    setCodeErr("");
    if (!/^[A-Za-z0-9]{6,32}$/.test(code)) {
      setCodeErr("Код должен быть 6–32 символа (латиница/цифры).");
      return;
    }
    setCodeBusy(true);
    try {
      await changeCode(code);
      setCodeMsg("Родительский код обновлён.");
      setCode("");
    } catch (err) {
      setCodeErr(err instanceof ApiError ? err.message : "Не удалось сменить код.");
    } finally {
      setCodeBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-50/40 p-6">
        <p className="text-sm font-semibold text-ink/60" aria-live="polite">
          Загружаем данные…
        </p>
      </main>
    );
  }

  if (!overview) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-brand-50/40 p-6">
        <p className="text-sm font-semibold text-rose-600">
          {loadError || "Не удалось загрузить данные кабинета."}
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-2xl bg-white px-4 py-2 text-sm font-bold text-ink/60 shadow-clay-soft"
        >
          Выйти
        </button>
      </main>
    );
  }

  const axis = buildDayAxis(ACTIVITY_WINDOW_DAYS);
  const activeSet = new Set(overview.activity_dates);
  const streak = streakFromDays(overview.activity_dates);

  return (
    <main className="min-h-screen bg-brand-50/40 p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 rounded-blob bg-white p-5 shadow-clay-soft">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-3xl">
              <Avatar avatar={overview.avatar} className="h-full w-full" alt="" />
            </div>
            <div>
              <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-utility font-extrabold text-brand-600">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Взрослая зона
              </div>
              <p className="text-heading font-black text-ink">{overview.name}</p>
              <p className="text-sm font-semibold text-ink/60">@{overview.nick}</p>
              <p className="text-utility font-medium text-ink/60">
                Профиль создан: {formatCreatedAt(overview.created_at)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="shrink-0 rounded-2xl bg-brand-50 px-3 py-2 text-utility font-bold text-ink/60 transition hover:bg-brand-100"
          >
            Выйти
          </button>
        </div>

        {/* Активность */}
        <section className="flex flex-col gap-3 rounded-blob bg-white p-5 shadow-clay-soft">
          <div className="flex items-center justify-between">
            <h2 className="text-label font-extrabold text-ink/80">Активность</h2>
            <span className="text-utility font-semibold text-ink/60">
              Серия дней подряд: {streak}
            </span>
          </div>
          <div className="flex items-end gap-1" role="img" aria-label={`Активность за последние ${ACTIVITY_WINDOW_DAYS} дней`}>
            {axis.map((day) => {
              const active = activeSet.has(day);
              return (
                <div
                  key={day}
                  title={day}
                  className={`h-10 flex-1 rounded-md transition ${
                    active ? "bg-brand-400" : "bg-brand-100/70"
                  }`}
                  style={{ opacity: active ? 1 : 0.5 }}
                />
              );
            })}
          </div>
          <p className="text-utility font-medium text-ink/60">
            Всего адаптаций за всё время: {overview.history_count}
          </p>
        </section>

        {/* Статистика */}
        <section className="flex flex-col gap-3 rounded-blob bg-white p-5 shadow-clay-soft">
          <h2 className="text-label font-extrabold text-ink/80">Статистика</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-brand-50/60 py-3">
              <span className="text-2xl font-black text-ink">{overview.stats.adapted}</span>
              <span className="text-utility font-semibold text-ink/60">Адаптировано</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-brand-50/60 py-3">
              <span className="text-2xl font-black text-ink">{overview.stats.flipped}</span>
              <span className="text-utility font-semibold text-ink/60">Карточек</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-brand-50/60 py-3">
              <span className="text-2xl font-black text-ink">{overview.stats.listened}</span>
              <span className="text-utility font-semibold text-ink/60">Прослушано</span>
            </div>
          </div>
        </section>

        {/* Управление */}
        <section className="flex flex-col gap-4 rounded-blob bg-white p-5 shadow-clay-soft">
          <h2 className="text-label font-extrabold text-ink/80">Управление</h2>

          <form onSubmit={handleChangePin} className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-ink/60">Сменить PIN ребёнка</span>
            <div className="flex gap-2">
              <input
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                maxLength={4}
                placeholder="0000"
                aria-label="Новый PIN"
                disabled={pinBusy}
                className="w-28 rounded-2xl border-2 border-brand-100 bg-brand-50/30 px-3 py-2 text-center text-lg font-black tracking-widest text-ink focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={pinBusy || pin.length !== 4}
                className="rounded-2xl bg-brand-500 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-brand-600 disabled:opacity-50"
              >
                {pinBusy ? "Сохраняем…" : "Сохранить"}
              </button>
            </div>
            {pinMsg && <p className="text-sm font-semibold text-emerald-600">{pinMsg}</p>}
            {pinErr && <p className="text-sm font-semibold text-rose-600">{pinErr}</p>}
          </form>

          <form onSubmit={handleChangeCode} className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-ink/60">Сменить родительский код</span>
            <div className="flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={32}
                placeholder="Новый код"
                aria-label="Новый родительский код"
                disabled={codeBusy}
                className="flex-1 rounded-2xl border-2 border-brand-100 bg-brand-50/30 px-3 py-2 text-base font-semibold text-ink focus:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={codeBusy || code.trim().length < 6}
                className="rounded-2xl bg-brand-500 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-brand-600 disabled:opacity-50"
              >
                {codeBusy ? "Сохраняем…" : "Сохранить"}
              </button>
            </div>
            {codeMsg && <p className="text-sm font-semibold text-emerald-600">{codeMsg}</p>}
            {codeErr && <p className="text-sm font-semibold text-rose-600">{codeErr}</p>}
          </form>
        </section>
      </div>
    </main>
  );
}

// getParentNick is exported for reuse by app/parent/page.tsx if needed.
export { getParentNick };
