/** Durable pending writes. Each operation belongs to one child account. */
import type { UserProfile, Stats, HistoryEntry } from "./profile";
import type { ReadingSessionPayload } from "./reading";

type OperationData =
  | { kind: "profile"; payload: UserProfile }
  | { kind: "stats"; payload: Stats }
  | { kind: "history"; payload: HistoryEntry }
  | { kind: "reading"; payload: ReadingSessionPayload };
export type PendingOperation = OperationData & { id: string; owner: string };
export const GUEST_OWNER = "guest";
const KEY = "umai.outbox.v1";
let revision = 0;
export function queueRevision(): number { return revision; }

export function readOutbox(): PendingOperation[] {
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(item =>
    item && typeof item.id === "string" && typeof item.owner === "string" &&
    ["profile", "stats", "history", "reading"].includes(item.kind) &&
    item.payload && typeof item.payload === "object"
  )) throw new Error("Не удалось прочитать сохранённые изменения.");
  return parsed as PendingOperation[];
}

function writeOutbox(entries: PendingOperation[]): void {
  window.localStorage.setItem(KEY, JSON.stringify(entries));
}

export function enqueue(owner: string, data: OperationData): PendingOperation {
  const operation = { ...data, owner, id: crypto.randomUUID() } as PendingOperation;
  const entries = readOutbox();
  const retained = entries.filter(entry => {
    if (entry.owner !== owner || entry.kind !== data.kind) return true;
    if (data.kind === "profile" || data.kind === "stats") return false;
    return !(entry.kind === "history" && data.kind === "history" && entry.payload.id === data.payload.id);
  });
  writeOutbox([...retained, operation]);
  revision += 1;
  return operation;
}

export function acknowledge(id: string): void {
  writeOutbox(readOutbox().filter(entry => entry.id !== id));
}

export function claimGuestOperations(owner: string): void {
  writeOutbox(readOutbox().map(entry => entry.owner === GUEST_OWNER ? { ...entry, owner } : entry));
  revision += 1;
}
