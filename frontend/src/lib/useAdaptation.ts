"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adaptImage, type AdaptationResponse } from "@/lib/api";
import { getToken } from "@/lib/auth";
import {
  getHistory,
  recordAdaptation,
  type HistoryEntry,
} from "@/lib/profile";
import { useProfileTick } from "@/lib/useProfileSync";

export type Status = "idle" | "loading" | "success" | "error";

export function useAdaptation() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<AdaptationResponse | null>(null);
  const [error, setError] = useState<string>("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const tick = useProfileTick();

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
      if (!candidate.type.startsWith("image/")) {
        setError("Можно загружать только изображения (PNG, JPEG).");
        setStatus("error");
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFile(candidate);
      setPreviewUrl(URL.createObjectURL(candidate));
      setResult(null);
      setError("");
      setStatus("idle");
    },
    [previewUrl],
  );

  const adapt = useCallback(async () => {
    if (!file) return;
    setStatus("loading");
    setError("");
    try {
      const token = getToken();
      const data = token ? await adaptImage(file, token) : await adaptImage(file);
      setResult(data);
      setStatus("success");
      recordAdaptation(data);
      setHistory(getHistory());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Неизвестная ошибка.");
      setStatus("error");
    }
  }, [file]);

  const reset = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError("");
    setStatus("idle");
  }, [previewUrl]);

  const restore = useCallback((h: HistoryEntry) => {
    setResult(h.result);
    setStatus("success");
  }, []);

  return {
    file,
    previewUrl,
    status,
    result,
    error,
    history,
    acceptFile,
    adapt,
    reset,
    restore,
  };
}
