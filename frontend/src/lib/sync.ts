/** Queue first, deliver in order, then pull without overwriting pending work. */
import { ApiError } from "./api";
import { clearToken, getAccountId, getToken } from "./auth";
import { getHistoryRemote, getMe, getStats as getStatsRemote, postHistory,
  putMe, putStats, postReadingSessionRemote } from "./authApi";
import { acknowledge, claimGuestOperations, enqueue, GUEST_OWNER,
  queueRevision, readOutbox } from "./outbox";
import type { HistoryEntry, Stats, UserProfile } from "./profile";
import type { ReadingSession, ReadingSessionPayload } from "./reading";

const EVENT_NAME = "umai:profile-updated";
export const SYNC_EVENT = "umai:sync-status";
export type SyncState = "saved" | "pending" | "error";
let state: SyncState = "saved";
let activeFlush: Promise<Map<string, ReadingSession>> | null = null;
export function getSyncState(): SyncState { return state; }

function report(next: SyncState): void {
  state = next;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SYNC_EVENT));
}

export class PendingSyncError extends Error {
  constructor() {
    super("Попытка сохранена на устройстве. Отправим её, когда восстановится соединение и вход.");
  }
}

function queue(data: Parameters<typeof enqueue>[1]): ReturnType<typeof enqueue> | null {
  if (typeof window === "undefined") return null;
  try {
    const operation = enqueue(getAccountId() ?? GUEST_OWNER, data);
    report("pending");
    return operation;
  } catch {
    report("error");
    return null;
  }
}

async function deliver(): Promise<Map<string, ReadingSession>> {
  const results = new Map<string, ReadingSession>();
  const owner = getAccountId();
  if (!owner) return results;
  try {
    while (getAccountId() === owner && getToken()) {
      const operation = readOutbox().find(entry => entry.owner === owner);
      if (!operation) break;
      switch (operation.kind) {
        case "profile": await putMe(operation.payload); break;
        case "stats": await putStats(operation.payload); break;
        case "history": await postHistory(operation.payload); break;
        case "reading": results.set(operation.id, await postReadingSessionRemote(operation.payload)); break;
      }
      acknowledge(operation.id);
    }
    if (getAccountId() === owner) report("saved");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) clearToken();
    report(error instanceof ApiError && (error.status === 0 || error.status === 401 || error.status === 429 || error.status >= 500)
      ? "pending" : "error");
  }
  return results;
}

export function flushOutbox(): Promise<Map<string, ReadingSession>> {
  if (activeFlush) return activeFlush;
  activeFlush = (async () => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return navigator.locks.request("umai-outbox", deliver);
    }
    return deliver();
  })().finally(() => { activeFlush = null; });
  return activeFlush;
}

export function syncPushProfile(payload: UserProfile): void {
  if (queue({ kind: "profile", payload })) void flushOutbox();
}
export function syncPushStats(payload: Stats): void {
  if (queue({ kind: "stats", payload })) void flushOutbox();
}
export function syncPushHistory(payload: HistoryEntry): void {
  if (queue({ kind: "history", payload })) void flushOutbox();
}

export async function saveReadingSession(payload: ReadingSessionPayload): Promise<ReadingSession> {
  if (!getAccountId()) throw new ApiError("Требуется вход, чтобы сохранить чтение.", 401);
  const operation = queue({ kind: "reading", payload: { ...payload, client_id: payload.client_id ?? crypto.randomUUID() } });
  if (!operation) throw new Error("Не удалось сохранить попытку на устройстве. Освободите место и попробуйте ещё раз.");
  const results = await flushOutbox();
  const saved = results.get(operation.id);
  if (!saved) throw new PendingSyncError();
  return saved;
}

export async function syncFromServer(): Promise<void> {
  const owner = getAccountId();
  if (!owner || state === "error") return;
  await flushOutbox();
  try {
    if (getAccountId() !== owner || readOutbox().some(entry => entry.owner === owner)) return;
    const revision = queueRevision();
    const [profile, stats, history] = await Promise.all([getMe(), getStatsRemote(), getHistoryRemote()]);
    if (getSyncState() === "error" || getAccountId() !== owner || revision !== queueRevision() || readOutbox().some(entry => entry.owner === owner)) return;
    window.localStorage.setItem("umai.profile", JSON.stringify(profile));
    window.localStorage.setItem("umai.stats", JSON.stringify(stats));
    window.localStorage.setItem("umai.history", JSON.stringify(history));
    window.localStorage.setItem("umai.synced", new Date().toISOString());
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) clearToken();
  }
}

export async function mergeOnFirstLogin(): Promise<void> {
  const owner = getAccountId();
  if (!owner) return;
  try {
    if (window.localStorage.getItem("umai.dirty") === "1" && !readOutbox().some(entry => entry.owner === GUEST_OWNER)) {
      enqueue(GUEST_OWNER, { kind: "profile", payload: JSON.parse(window.localStorage.getItem("umai.profile") ?? '{"name":"Ученик","avatar":"🦊"}') });
      enqueue(GUEST_OWNER, { kind: "stats", payload: JSON.parse(window.localStorage.getItem("umai.stats") ?? '{"adapted":0,"flipped":0,"listened":0}') });
      const history: HistoryEntry[] = JSON.parse(window.localStorage.getItem("umai.history") ?? "[]");
      for (const payload of [...history].reverse()) enqueue(GUEST_OWNER, { kind: "history", payload });
    }
    claimGuestOperations(owner);
    window.localStorage.removeItem("umai.dirty");
    await syncFromServer();
  } catch {
    report("error");
  }
}

export function startSyncRetry(): () => void {
  try {
    const owner = getAccountId() ?? GUEST_OWNER;
    if (readOutbox().some(entry => entry.owner === owner)) report("pending");
  } catch { report("error"); }
  const retry = () => {
    if (state === "pending" && getAccountId()) void syncFromServer();
  };
  const refresh = () => { void syncFromServer(); };
  window.addEventListener("online", refresh);
  const interval = setInterval(retry, 15000);
  return () => { window.removeEventListener("online", refresh); clearInterval(interval); };
}
