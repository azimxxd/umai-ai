"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ADAPT_TEXT_LIMIT,
  ApiError,
  adaptImage,
  adaptText,
  recognizePage,
  type AdaptationResponse,
  type AdaptMode,
  type PageLanguage,
  type RecognitionResponse,
} from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLang, type Lang } from "@/lib/i18n";
import { loadDemo } from "@/lib/demo";
import {
  getHistory,
  recordAdaptation,
  type HistoryEntry,
} from "@/lib/profile";
import { useProfileTick } from "@/lib/useProfileSync";

export type Status = "idle" | "recognizing" | "review" | "loading" | "success" | "error";

const ADAPT_MODE_KEY = "umai.adaptMode";
const DEFAULT_ADAPT_MODE: AdaptMode = "understand";

function isAdaptMode(v: unknown): v is AdaptMode {
  return v === "understand" || v === "learn_to_read";
}

/** SSR-safe read of the persisted adaptation mode. Falls back to
 * "understand" on the server, when unset, or on any storage error. */
export function getAdaptMode(): AdaptMode {
  if (typeof window === "undefined") return DEFAULT_ADAPT_MODE;
  try {
    const raw = window.localStorage.getItem(ADAPT_MODE_KEY);
    return isAdaptMode(raw) ? raw : DEFAULT_ADAPT_MODE;
  } catch {
    return DEFAULT_ADAPT_MODE;
  }
}

export function setAdaptMode(mode: AdaptMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ADAPT_MODE_KEY, mode);
  } catch {
    // storage full/blocked — mode choice is best-effort, never throw
  }
}

export function useAdaptation() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [review, setReview] = useState<RecognitionResponse | null>(null);
  const [result, setResult] = useState<AdaptationResponse | null>(null);
  const [error, setError] = useState<string>("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const requestId = useRef(0);
  const tick = useProfileTick();
  const { t } = useLang();

  useEffect(() => {
    setHistory(getHistory());
  }, [tick]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const acceptFile = useCallback(
    (candidate: File | undefined) => {
      if (!candidate) return;
      requestId.current += 1;
      setReview(null);
      setResult(null);
      if (!candidate.type.startsWith("image/")) {
        setError(t("review.error.image"));
        setStatus("error");
        return;
      }
      setFile(candidate);
      setPreviewUrl(URL.createObjectURL(candidate));
      setError("");
      setStatus("idle");
    },
    [t],
  );

  function showError(err: unknown) {
    setError(err instanceof Error ? err.message : t("review.error.unknown"));
    setStatus("error");
  }

  async function buildLesson(id: number, load: () => Promise<AdaptationResponse>) {
    setStatus("loading");
    setError("");
    try {
      const data = await load();
      if (id !== requestId.current) return;
      recordAdaptation(data);
      setHistory(getHistory());
      setReview(null);
      setResult(data);
      setStatus("success");
    } catch (err) {
      if (id === requestId.current) showError(err);
    }
  }

  async function recognize() {
    if (!file) return;
    const id = ++requestId.current;
    const token = getToken() ?? undefined;
    setStatus("recognizing");
    setReview(null);
    setResult(null);
    setError("");

    try {
      const data = await recognizePage(file, token);
      if (id !== requestId.current) return;
      setReview(data);
      setStatus("review");
    } catch (err) {
      if (id !== requestId.current) return;
      if (err instanceof ApiError && err.status === 404) {
        await buildLesson(id, () => adaptImage(file, token, getAdaptMode()));
      } else {
        showError(err);
      }
    }
  }

  function setReviewText(text: string) {
    setReview((draft) => draft && { ...draft, text });
  }

  function setReviewLanguage(language: PageLanguage) {
    setReview((draft) => draft && { ...draft, language });
  }

  async function confirmReview() {
    if (!review || !review.text.trim() || review.text.length > ADAPT_TEXT_LIMIT) return;
    const id = ++requestId.current;
    await buildLesson(id, () => (
      adaptText(review.text, review.language, getToken() ?? undefined, getAdaptMode())
    ));
  }

  /** Build the lesson again from the same text (after the AI was unavailable). */
  async function retryLesson() {
    if (!result?.corrected_source) return;
    const language: PageLanguage = result.language === "kk" ? "kk" : "ru";
    const text = result.corrected_source.slice(0, ADAPT_TEXT_LIMIT);
    const id = ++requestId.current;
    await buildLesson(id, () => adaptText(text, language, getToken() ?? undefined, getAdaptMode()));
  }

  /** Adapt text pasted directly from a PDF, WhatsApp chat, or e-textbook. */
  async function submitPastedText(rawText: string, language: PageLanguage) {
    const trimmed = rawText.trim();
    if (!trimmed || trimmed.length > ADAPT_TEXT_LIMIT) return;
    const id = ++requestId.current;
    setFile(null);
    setPreviewUrl(null);
    setReview(null);
    await buildLesson(id, () =>
      adaptText(trimmed, language, getToken() ?? undefined, getAdaptMode()),
    );
  }

  /** Show the example lesson without recording it as the child's own page. */
  const openDemo = useCallback(async (lang: Lang) => {
    const id = ++requestId.current;
    setStatus("loading");
    setReview(null);
    setResult(null);
    setError("");
    try {
      const data = await loadDemo(lang);
      if (id !== requestId.current) return;
      setFile(null);
      setPreviewUrl(null);
      setResult(data);
      setStatus("success");
    } catch {
      if (id !== requestId.current) return;
      setError(t("review.error.unknown"));
      setStatus("error");
    }
  }, [t]);

  const reset = useCallback(() => {
    requestId.current += 1;
    setFile(null);
    setPreviewUrl(null);
    setReview(null);
    setResult(null);
    setError("");
    setStatus("idle");
  }, []);

  const restore = useCallback((h: HistoryEntry) => {
    requestId.current += 1;
    setReview(null);
    setError("");
    setResult(h.result);
    setStatus("success");
  }, []);

  return {
    file,
    previewUrl,
    status,
    review,
    result,
    error,
    history,
    acceptFile,
    recognize,
    setReviewText,
    setReviewLanguage,
    confirmReview,
    reset,
    restore,
    openDemo,
    submitPastedText,
    retryLesson,
  };
}
