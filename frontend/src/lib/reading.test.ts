import { afterEach, describe, expect, it } from "vitest";
import type { KeyTerm } from "./api";
import {
  buildWords,
  cleanWordToken,
  findMatchingKeyTerm,
  getReadingSettings,
  normalizeDisplayText,
  normalizeQuizOption,
  splitReadableParagraphs,
} from "./reading";

describe("cleanWordToken & findMatchingKeyTerm", () => {
  const terms: KeyTerm[] = [
    { term: "Осадки", explanation: "Вода, которая падает с неба" },
    { term: "Звезды", explanation: "Далёкие огни в небе" },
    { term: "Круговорот воды на земле", explanation: "Движение воды" },
    { term: "Пар", explanation: "Лёгкий газ из воды" },
    { term: "Кітап", explanation: "Оқулық" },
    { term: "Температура", explanation: "Насколько тепло или холодно" },
  ];

  it("strips punctuation around words", () => {
    expect(cleanWordToken("«Осадков»!")).toBe("Осадков");
    expect(cleanWordToken("өзендердегі,")).toBe("өзендердегі");
  });

  it("matches Russian inflection, ё/е folding, and Kazakh voicing", () => {
    expect(findMatchingKeyTerm("осадков,", terms)?.term).toBe("Осадки");
    expect(findMatchingKeyTerm("звёзды", terms)?.term).toBe("Звезды");
    expect(findMatchingKeyTerm("кітабым", terms)?.term).toBe("Кітап");
    expect(findMatchingKeyTerm("пар.", terms)?.term).toBe("Пар");
  });

  it("avoids false positives on short prepositions and prefix traps", () => {
    expect(findMatchingKeyTerm("на", terms)).toBeNull();
    expect(findMatchingKeyTerm("тем", terms)).toBeNull();
    expect(findMatchingKeyTerm("параграф", terms)).toBeNull();
  });
});

describe("getReadingSettings", () => {
  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("theme-dark");
  });

  it("defaults to dark theme when app dark mode is active and nothing is saved", () => {
    expect(getReadingSettings().theme).toBe("warm");
    document.documentElement.classList.add("theme-dark");
    expect(getReadingSettings().theme).toBe("dark");
  });
});

describe("normalizeDisplayText & splitReadableParagraphs", () => {
  it("converts double-escaped \\n sequences into real newlines", () => {
    const raw = "Атқа міну тараған.\\nБотай қонысында.\\r\\n\\nБабаларымыз\\tүйретті.";
    expect(normalizeDisplayText(raw)).toBe(
      "Атқа міну тараған.\nБотай қонысында.\n\nБабаларымыз үйретті.",
    );
  });

  it("groups degenerate one-sentence-per-line dumps into 3-sentence paragraphs", () => {
    const lines = [
      "Бірінші сөйлем.",
      "Екінші сөйлем.",
      "Үшінші сөйлем.",
      "Төртінші сөйлем.",
      "Бесінші сөйлем.",
      "Алтыншы сөйлем.",
    ].join("\\n");
    expect(splitReadableParagraphs(lines)).toEqual([
      "Бірінші сөйлем. Екінші сөйлем. Үшінші сөйлем.",
      "Төртінші сөйлем. Бесінші сөйлем. Алтыншы сөйлем.",
    ]);
  });

  it("preserves explicit blank-line paragraphs", () => {
    const text = "Первый абзац.\n\nВторой абзац.";
    expect(splitReadableParagraphs(text)).toEqual([
      "Первый абзац.",
      "Второй абзац.",
    ]);
  });
});

describe("buildWords alignment", () => {
  it("stays synced across literal \\n phantom tokens, em-dashes, quotes, and hyphenated Kazakh words", () => {
    const text = "«Ботай» — көне қоныс.\\nКөшпенділер ер-тұрман ойлап тапты.";
    const timings = [
      { word: "Ботай", start_ms: 100, end_ms: 400 },
      { word: "көне", start_ms: 450, end_ms: 700 },
      { word: "қоныс", start_ms: 750, end_ms: 1100 },
      { word: "n", start_ms: 1120, end_ms: 1200 }, // legacy phantom from literal \n
      { word: "Көшпенділер", start_ms: 1300, end_ms: 1900 },
      { word: "ер", start_ms: 1950, end_ms: 2100 },
      { word: "тұрман", start_ms: 2100, end_ms: 2500 },
      { word: "ойлап", start_ms: 2550, end_ms: 2850 },
      { word: "тапты", start_ms: 2900, end_ms: 3250 },
    ];
    const nonSpace = buildWords(text, timings).filter((w) => !w.isSpace);
    expect(nonSpace).toEqual([
      { text: "«Ботай»", isSpace: false, start: 100, end: 400 },
      { text: "—", isSpace: false, start: -1, end: -1 },
      { text: "көне", isSpace: false, start: 450, end: 700 },
      { text: "қоныс.", isSpace: false, start: 750, end: 1100 },
      { text: "Көшпенділер", isSpace: false, start: 1300, end: 1900 },
      { text: "ер-тұрман", isSpace: false, start: 1950, end: 2500 },
      { text: "ойлап", isSpace: false, start: 2550, end: 2850 },
      { text: "тапты.", isSpace: false, start: 2900, end: 3250 },
    ]);
  });

  it("spans multi-word spoken numbers without shifting following words", () => {
    const text = "В 1991 году начался урок.";
    const timings = [
      { word: "В", start_ms: 0, end_ms: 100 },
      { word: "тысяча", start_ms: 120, end_ms: 400 },
      { word: "девятьсот", start_ms: 410, end_ms: 750 },
      { word: "девяносто", start_ms: 760, end_ms: 1100 },
      { word: "первом", start_ms: 1110, end_ms: 1400 },
      { word: "году", start_ms: 1450, end_ms: 1700 },
      { word: "начался", start_ms: 1750, end_ms: 2100 },
      { word: "урок", start_ms: 2150, end_ms: 2500 },
    ];
    const nonSpace = buildWords(text, timings).filter((w) => !w.isSpace);
    expect(nonSpace.find((w) => w.text === "1991")).toEqual({
      text: "1991",
      isSpace: false,
      start: 120,
      end: 1400,
    });
    expect(nonSpace.find((w) => w.text === "году")?.start).toBe(1450);
    expect(nonSpace.find((w) => w.text === "урок.")?.start).toBe(2150);
  });
});

describe("normalizeQuizOption", () => {
  it("ignores outer punctuation, quotes, casing, and ё/е differences", () => {
    expect(normalizeQuizOption(" «Ботай.» ")).toBe("ботай");
    expect(normalizeQuizOption("Ботай")).toBe("ботай");
    expect(normalizeQuizOption("Жёлтый (цвет)! ")).toBe("желтый (цвет");
    expect(normalizeQuizOption("Желтый   (цвет)")).toBe("желтый   (цвет".replace(/\s+/g, " "));
  });
});
