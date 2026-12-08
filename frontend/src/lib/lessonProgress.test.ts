import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearToken, setToken } from "./auth";
import { getLessonProgress, saveLessonProgress } from "./lessonProgress";

function makeFakeJwt(sub: string): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(JSON.stringify({ sub }));
  return `${header}.${payload}.sig`;
}

describe("lessonProgress", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("merges partial updates and dispatches profile-updated only on completion", () => {
    const events: string[] = [];
    window.addEventListener("umai:profile-updated", () => events.push("updated"));

    saveLessonProgress("lesson-1", { readDone: true, answers: { 0: "A" } });
    expect(events).toHaveLength(0);

    const updated = saveLessonProgress("lesson-1", {
      drillDone: true,
      completedAt: "2026-12-08T12:00:00Z",
      correctCount: 1,
      totalCount: 1,
    });

    expect(updated.readDone).toBe(true);
    expect(updated.drillDone).toBe(true);
    expect(updated.answers).toEqual({ 0: "A" });
    expect(events).toHaveLength(1);
    expect(getLessonProgress("lesson-1")?.completedAt).toBe("2026-12-08T12:00:00Z");
  });

  it("isolates progress across different child accounts", () => {
    saveLessonProgress("shared-lesson", { readDone: true });
    expect(getLessonProgress("shared-lesson")?.readDone).toBe(true);

    setToken(makeFakeJwt("42"));
    expect(getLessonProgress("shared-lesson")).toBeNull();

    saveLessonProgress("shared-lesson", { drillDone: true });
    expect(getLessonProgress("shared-lesson")?.drillDone).toBe(true);

    clearToken();
    expect(getLessonProgress("shared-lesson")?.readDone).toBe(true);
    expect(getLessonProgress("shared-lesson")?.drillDone).toBeUndefined();
  });

  it("caps stored entries to 50 lessons and evicts oldest untouched one", () => {
    for (let i = 0; i < 50; i += 1) {
      saveLessonProgress(`id-${i}`, { readDone: true });
    }
    // Touch id-0 so id-1 becomes the oldest untouched entry.
    saveLessonProgress("id-0", { drillDone: true });
    saveLessonProgress("id-50", { readDone: true });

    expect(getLessonProgress("id-0")?.drillDone).toBe(true);
    expect(getLessonProgress("id-1")).toBeNull();
    expect(getLessonProgress("id-50")?.readDone).toBe(true);
  });
});
