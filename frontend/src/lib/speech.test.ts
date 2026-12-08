import { afterEach, expect, test, vi } from "vitest";
import { matchWords, startRecognition } from "./speech";

afterEach(() => vi.unstubAllGlobals());

test("different short words are not treated as correctly read", () => {
  expect(matchWords(["дом", "кот", "бар"], ["том", "код", "бер"])).toEqual([false, false, false]);
  expect(matchWords(["Дом", "ёлка", "күн"], ["дом", "елка", "күн"])).toEqual([true, true, true]);
});

test("a finalized chunk does not include interim guesses from the same event", () => {
  let instance: { onresult: ((event: unknown) => void) | null };
  class Recognition {
    onresult = null;
    start() { instance = this; }
    stop() {}
  }
  vi.stubGlobal("SpeechRecognition", undefined);
  window.SpeechRecognition = Recognition as unknown as typeof window.SpeechRecognition;
  const onResult = vi.fn();
  const handle = startRecognition({ lang: "ru", onResult, onError: vi.fn(), onEnd: vi.fn() });
  instance!.onresult!({ resultIndex: 0, results: [
    Object.assign([{ transcript: "дом" }], { isFinal: true }),
    Object.assign([{ transcript: "кот" }], { isFinal: false }),
  ] });
  expect(onResult.mock.calls).toEqual([[ ["дом"], true ], [ ["дом", "кот"], false ]]);
  handle!.stop();
  delete window.SpeechRecognition;
});
