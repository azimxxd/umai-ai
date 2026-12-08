import { describe, expect, it } from "vitest";
import { trimTextToLimit } from "./trimText";

describe("trimTextToLimit", () => {
  it("returns original text unchanged when within limit", () => {
    expect(trimTextToLimit("Короткий текст.", 100)).toBe("Короткий текст.");
  });

  it("prefers paragraph breaks near the limit", () => {
    const first = "Первый абзац учебника о природе Казахстана. ".repeat(3).trim();
    const second = "Второй абзац, который не помещается целиком в лимит.";
    const combined = `${first}\n\n${second}`;
    const trimmed = trimTextToLimit(combined, first.length + 12);
    expect(trimmed).toBe(first);
    expect(trimmed.length).toBeLessThanOrEqual(first.length + 12);
  });

  it("falls back to sentence boundaries cleanly", () => {
    const s1 = "Ботай қонысы Солтүстік Қазақстанда орналасқан. ";
    const s2 = "Археологтар онда жылқы сүйектерін тапты. ";
    const s3 = "Бұл өте ұзақ үшінші сөйлем.";
    const trimmed = trimTextToLimit(s1 + s2 + s3, (s1 + s2).length + 5);
    expect(trimmed).toBe((s1 + s2).trimEnd());
  });
});
