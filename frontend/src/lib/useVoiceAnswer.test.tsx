import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useVoiceAnswer } from "./useVoiceAnswer";

const speech = vi.hoisted(() => ({ calls: [] as Array<{
  opts: { onResult: (words: string[], final: boolean) => void; onError: (message: string) => void; onEnd: () => void };
  stop: ReturnType<typeof vi.fn>;
}> }));
vi.mock("./speech", async importOriginal => ({
  ...await importOriginal<typeof import("./speech")>(),
  speechSupported: () => true,
  startRecognition: (opts: typeof speech.calls[number]["opts"]) => {
    const handle = { stop: vi.fn() };
    speech.calls.push({ opts, ...handle });
    return handle;
  },
}));
beforeEach(() => { speech.calls = []; });
afterEach(cleanup);

test("answer stops the microphone and stale callbacks cannot grade the next item", () => {
  const { result, rerender } = renderHook(({ accept }) => useVoiceAnswer({ accept, lang: "ru" }),
    { initialProps: { accept: ["дом"] } });
  act(() => result.current.start());
  const first = speech.calls[0];
  act(() => first.opts.onResult(["дом"], true));
  expect(first.stop).toHaveBeenCalledOnce();
  expect(result.current.listening).toBe(false);
  rerender({ accept: ["кот"] });
  act(() => { result.current.reset(); result.current.start(); });
  act(() => first.opts.onResult(["кот"], true));
  expect(result.current.result).toBeNull();
  expect(result.current.listening).toBe(true);
});

test("reset, error, and unmount each stop their own recognition", () => {
  const { result, unmount } = renderHook(() => useVoiceAnswer({ accept: ["дом"], lang: "ru" }));
  act(() => result.current.start());
  act(() => result.current.reset());
  expect(speech.calls[0].stop).toHaveBeenCalledOnce();
  act(() => result.current.start());
  act(() => speech.calls[1].opts.onError("Нет микрофона"));
  expect(speech.calls[1].stop).toHaveBeenCalledOnce();
  act(() => result.current.start());
  unmount();
  expect(speech.calls[2].stop).toHaveBeenCalledOnce();
});
