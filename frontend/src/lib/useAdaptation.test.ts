import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ADAPT_TEXT_LIMIT, type AdaptationResponse } from "./api";
import { recordAdaptation } from "./profile";
import { setAdaptMode, useAdaptation } from "./useAdaptation";

vi.mock("./auth", () => ({ getToken: () => "token" }));
vi.mock("./profile", () => ({ getHistory: () => [], recordAdaptation: vi.fn() }));
vi.mock("./useProfileSync", () => ({ useProfileTick: () => 0 }));

const fetchPage = vi.fn<typeof fetch>();
const photo = new File(["page"], "page.png", { type: "image/png" });
const recognized = { text: "Страница 15", language: "ru", suspicious_words: ["15"] };
const lesson: AdaptationResponse = {
  id: "lesson",
  simplified_text: "Страница 16",
  key_terms: [],
  flashcards: [],
  language: "kk",
  audio_url: "",
};

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const response = new Promise<Response>((resolveResponse) => { resolve = resolveResponse; });
  fetchPage.mockReturnValueOnce(response);
  return resolve;
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchPage.mockReset();
  vi.stubGlobal("fetch", fetchPage);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = () => "blob:page";
    static revokeObjectURL = vi.fn();
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

test("a late recognition response cannot replace the newer review", async () => {
  const resolveFirst = deferredResponse();
  fetchPage.mockResolvedValueOnce(Response.json(recognized));
  const { result } = renderHook(useAdaptation);
  act(() => result.current.acceptFile(photo));

  let first!: Promise<void>;
  act(() => { first = result.current.recognize(); });
  expect(result.current.status).toBe("recognizing");
  await act(() => result.current.recognize());
  expect(result.current.status).toBe("review");

  await act(async () => {
    resolveFirst(Response.json({ ...recognized, text: "Старая страница" }));
    await first;
  });

  expect(result.current.review).toEqual(recognized);
  expect(recordAdaptation).not.toHaveBeenCalled();
});

test("confirmation submits edited text and language, and keeps the draft for a retry", async () => {
  fetchPage
    .mockResolvedValueOnce(Response.json(recognized))
    .mockResolvedValueOnce(Response.json({ detail: "Попробуйте позже" }, { status: 429 }))
    .mockResolvedValueOnce(Response.json(lesson));
  setAdaptMode("learn_to_read");
  const { result } = renderHook(useAdaptation);
  act(() => result.current.acceptFile(photo));
  await act(() => result.current.recognize());
  const [recognizeUrl, recognizeRequest] = fetchPage.mock.calls[0];
  expect(recognizeUrl).toMatch(/\/api\/recognize$/);
  expect((recognizeRequest?.body as FormData).get("file")).toBe(photo);
  expect(recordAdaptation).not.toHaveBeenCalled();

  act(() => result.current.setReviewText("  \n"));
  await act(() => result.current.confirmReview());
  act(() => result.current.setReviewText("а".repeat(ADAPT_TEXT_LIMIT + 1)));
  await act(() => result.current.confirmReview());
  expect(fetchPage).toHaveBeenCalledTimes(1);

  act(() => {
    result.current.setReviewText("Страница 16");
    result.current.setReviewLanguage("kk");
  });
  await act(() => result.current.confirmReview());
  expect(result.current.status).toBe("error");
  expect(result.current.error).toBe("Попробуйте позже");
  expect(result.current.review).toMatchObject({ text: "Страница 16", language: "kk" });

  await act(() => result.current.confirmReview());
  const [adaptUrl, adaptRequest] = fetchPage.mock.calls[2];
  expect(adaptUrl).toMatch(/\/api\/adapt$/);
  expect((adaptRequest?.headers as Headers).get("Authorization")).toBe("Bearer token");
  expect(Object.fromEntries(adaptRequest?.body as FormData)).toEqual({
    text: "Страница 16", language: "kk", mode: "learn_to_read",
  });
  expect(result.current.status).toBe("success");
  expect(result.current.result).toEqual(lesson);
  expect(recordAdaptation).toHaveBeenCalledExactlyOnceWith(lesson);
});

test("a 404 from recognition falls back to uploading the image", async () => {
  fetchPage
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json(lesson));
  const { result } = renderHook(useAdaptation);
  act(() => result.current.acceptFile(photo));
  await act(() => result.current.recognize());

  const [adaptUrl, adaptRequest] = fetchPage.mock.calls[1];
  expect(adaptUrl).toMatch(/\/api\/adapt$/);
  expect(Object.fromEntries(adaptRequest?.body as FormData)).toEqual({ file: photo });
  expect(result.current.status).toBe("success");
  expect(result.current.review).toBeNull();
});

test("reset ignores a pending 404 without starting the image fallback", async () => {
  const resolve = deferredResponse();
  const { result } = renderHook(useAdaptation);
  act(() => result.current.acceptFile(photo));
  let pending!: Promise<void>;
  act(() => { pending = result.current.recognize(); });
  act(() => result.current.reset());

  await act(async () => {
    resolve(new Response(null, { status: 404 }));
    await pending;
  });

  expect(fetchPage).toHaveBeenCalledTimes(1);
  expect(result.current.status).toBe("idle");
  expect(result.current.file).toBeNull();
});

test("choosing a replacement photo drops the pending recognition", async () => {
  const resolve = deferredResponse();
  const { result } = renderHook(useAdaptation);
  act(() => result.current.acceptFile(photo));
  let pending!: Promise<void>;
  act(() => { pending = result.current.recognize(); });

  const replacement = new File(["next page"], "next.png", { type: "image/png" });
  act(() => result.current.acceptFile(replacement));
  await act(async () => {
    resolve(Response.json(recognized));
    await pending;
  });

  expect(result.current.status).toBe("idle");
  expect(result.current.file).toBe(replacement);
  expect(result.current.review).toBeNull();
});

test("restoring history prevents a pending lesson from updating the result or history", async () => {
  fetchPage.mockResolvedValueOnce(Response.json(recognized));
  const resolve = deferredResponse();
  const { result } = renderHook(useAdaptation);
  act(() => result.current.acceptFile(photo));
  await act(() => result.current.recognize());
  let pending!: Promise<void>;
  act(() => { pending = result.current.confirmReview(); });
  expect(result.current.status).toBe("loading");

  const savedLesson = { ...lesson, id: "saved-lesson" };
  act(() => result.current.restore({
    id: savedLesson.id, date: "2026-12-08", language: "kk", preview: "", result: savedLesson,
  }));
  await act(async () => {
    resolve(Response.json(lesson));
    await pending;
  });

  expect(result.current.status).toBe("success");
  expect(result.current.result).toBe(savedLesson);
  expect(recordAdaptation).not.toHaveBeenCalled();
});
