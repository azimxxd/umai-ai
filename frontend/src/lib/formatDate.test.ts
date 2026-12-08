import { describe, expect, it } from "vitest";
import { formatLocalizedDate } from "./formatDate";

describe("formatLocalizedDate", () => {
  it("formats Kazakh dates without Chromium M12 fallback", () => {
    expect(formatLocalizedDate("2026-12-08T12:00:00Z", "kk")).toBe("8 желтоқсан");
    expect(
      formatLocalizedDate("2026-12-08T12:00:00Z", "kk", { shortMonth: true }),
    ).toBe("8 жел.");
    expect(
      formatLocalizedDate("2026-12-08T12:00:00Z", "kk", { withYear: true }),
    ).toBe("8 желтоқсан 2026 ж.");
  });

  it("formats Russian dates cleanly", () => {
    expect(formatLocalizedDate("2026-12-08T12:00:00Z", "ru")).toBe("8 декабря");
    expect(
      formatLocalizedDate("2026-12-08T12:00:00Z", "ru", { withYear: true }),
    ).toBe("8 декабря 2026 г.");
  });
});
