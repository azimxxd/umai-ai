import { afterEach, describe, expect, it } from "vitest";
import type { KeyTerm } from "./api";
import { cleanWordToken, findMatchingKeyTerm, getReadingSettings } from "./reading";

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
