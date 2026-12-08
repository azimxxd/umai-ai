import { afterEach, beforeEach, expect, test, vi } from "vitest";
let ApiError: typeof import("./api")["ApiError"];

vi.mock("./authApi", () => ({
  getMe: vi.fn(), getStats: vi.fn(), getHistoryRemote: vi.fn(),
  putMe: vi.fn(), putStats: vi.fn(), postHistory: vi.fn(), postReadingSessionRemote: vi.fn(),
}));
let sync: typeof import("./sync");
let remote: typeof import("./authApi");
let outbox: typeof import("./outbox");
const stats = { adapted: 5, flipped: 2, listened: 1 };
const entry = { id: "page-id", date: "2026-10-12", language: "ru", preview: "Страница", result: {
  id: "page-id", simplified_text: "Страница", key_terms: [], flashcards: [], language: "ru", audio_url: "",
} };
function login(owner = "1") {
  window.localStorage.setItem("umai.token", `header.${btoa(JSON.stringify({ sub: owner }))}.signature`);
}

beforeEach(async () => {
  vi.resetModules(); vi.resetAllMocks();
  ApiError = (await import("./api")).ApiError;
  window.localStorage.clear();
  remote = await import("./authApi");
  sync = await import("./sync");
  outbox = await import("./outbox");
  vi.mocked(remote.getMe).mockResolvedValue({ name: "Server", avatar: "🦊" });
  vi.mocked(remote.getStats).mockResolvedValue({ adapted: 1, flipped: 0, listened: 0 });
  vi.mocked(remote.getHistoryRemote).mockResolvedValue([]);
  login();
});
afterEach(() => vi.restoreAllMocks());

test("failed push survives reload and is delivered before pulling server data", async () => {
  window.localStorage.setItem("umai.stats", JSON.stringify(stats));
  vi.mocked(remote.putStats).mockRejectedValue(new ApiError("Offline", 0));
  sync.syncPushStats(stats);
  await sync.flushOutbox();
  await sync.syncFromServer();
  expect(remote.getStats).not.toHaveBeenCalled();
  expect(JSON.parse(window.localStorage.getItem("umai.stats")!).adapted).toBe(5);
  expect(outbox.readOutbox()).toHaveLength(1);

  // Simulate an app reload: only durable storage survives module reset.
  vi.resetModules();
  sync = await import("./sync"); outbox = await import("./outbox");
  vi.mocked(remote.putStats).mockResolvedValue(stats);
  vi.mocked(remote.getStats).mockResolvedValue(stats);
  await sync.syncFromServer();
  expect(outbox.readOutbox()).toHaveLength(0);
  expect(remote.putStats).toHaveBeenLastCalledWith(stats);
  expect(JSON.parse(window.localStorage.getItem("umai.stats")!).adapted).toBe(5);
});

test("a new local change during a pull prevents stale overwrite", async () => {
  let resolveProfile!: (value: { name: string; avatar: string }) => void;
  vi.mocked(remote.getMe).mockReturnValue(new Promise(resolve => { resolveProfile = resolve; }));
  const pulling = sync.syncFromServer();
  await vi.waitFor(() => expect(remote.getMe).toHaveBeenCalled());
  window.localStorage.setItem("umai.stats", JSON.stringify(stats));
  vi.mocked(remote.putStats).mockResolvedValue(stats);
  sync.syncPushStats(stats);
  await sync.flushOutbox();
  resolveProfile({ name: "Server", avatar: "🦊" });
  await pulling;
  expect(JSON.parse(window.localStorage.getItem("umai.stats")!).adapted).toBe(5);
});

test("pending writes cannot be sent under another child's token", async () => {
  vi.mocked(remote.postHistory).mockRejectedValue(new ApiError("Offline", 0));
  sync.syncPushHistory(entry);
  await sync.flushOutbox();
  const count = vi.mocked(remote.postHistory).mock.calls.length;
  login("2");
  vi.mocked(remote.postHistory).mockResolvedValue([entry]);
  await sync.flushOutbox();
  expect(remote.postHistory).toHaveBeenCalledTimes(count);
  expect(outbox.readOutbox()[0].owner).toBe("1");
  login("1"); await sync.flushOutbox();
  expect(outbox.readOutbox()).toEqual([]);
});

test("reading retries reuse a stable client ID after a lost response", async () => {
  const payload = { text_id: "page-id", word_count: 10, correct_words: 8, missed_words: [], duration_ms: 60000,
    assessment_source: "speech" as const, language: "ru" as const, text_level: "easy" as const };
  vi.mocked(remote.postReadingSessionRemote).mockRejectedValueOnce(new ApiError("Offline", 0));
  await expect(sync.saveReadingSession(payload)).rejects.toBeInstanceOf(sync.PendingSyncError);
  const first = vi.mocked(remote.postReadingSessionRemote).mock.calls[0][0];
  expect(first.client_id).toBeTruthy();
  vi.mocked(remote.postReadingSessionRemote).mockResolvedValue({ ...payload, id: 1, user_id: 1, trial_number: 1, wcpm: 8, created_at: "2026-10-12" });
  await sync.flushOutbox();
  expect(remote.postReadingSessionRemote).toHaveBeenLastCalledWith(first);
  expect(outbox.readOutbox()).toEqual([]);
});

test("expired authentication retains changes for the next login", async () => {
  vi.mocked(remote.postHistory).mockRejectedValue(new ApiError("Sign in", 401));
  sync.syncPushHistory(entry); await sync.flushOutbox();
  expect(window.localStorage.getItem("umai.token")).toBeNull();
  expect(outbox.readOutbox()).toHaveLength(1);
  login(); vi.mocked(remote.postHistory).mockResolvedValue([entry]);
  await sync.flushOutbox();
  expect(outbox.readOutbox()).toEqual([]);
});

test("storage failure is visible and does not pull over local changes", async () => {
  const original = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "umai.outbox.v1") throw new DOMException("Quota", "QuotaExceededError");
    original.call(this, key, value);
  });
  sync.syncPushStats(stats);
  expect(sync.getSyncState()).toBe("error");
  await sync.syncFromServer();
  expect(remote.getStats).not.toHaveBeenCalled();
});
