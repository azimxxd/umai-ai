"use client";

/**
 * Shared TTS playback hook with per-text caching.
 *
 * Extracts the `audioCacheRef` pattern used by WarmupGame/SoundPicker so the
 * new speech exercises reuse one implementation. Existing games are NOT
 * refactored onto this — they keep their inline copies for now.
 *
 * - `play(text)` resolves the audio URL (cached by text), then plays it.
 * - A newer `play()` cancels any in-flight request and stops prior audio
 *   (request-id guard, mirrors WarmupGame's voiceRequestRef).
 * - Errors are swallowed softly (state flags only) so the game never breaks.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API_URL } from "./api";
import { postTTS } from "./reading";
import type { Lang } from "./i18n";

export interface UseTtsAudio {
  /** Fetch (or reuse cached) audio for `text` and play it. */
  play: (text: string) => Promise<void>;
  /** True while audio is actively playing. */
  playing: boolean;
  /** True while a TTS request is in flight. */
  loading: boolean;
  /** Stop any current playback and cancel the in-flight request. */
  stop: () => void;
}

export function useTtsAudio(lang: Lang): UseTtsAudio {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());
  // Monotonic token: only the latest play() call is allowed to start audio.
  const requestRef = useRef(0);

  // Lazily create a single Audio element (browser only).
  const getAudio = useCallback((): HTMLAudioElement | null => {
    if (typeof window === "undefined") return null;
    if (!audioRef.current) {
      const el = new Audio();
      el.onplaying = () => setPlaying(true);
      el.onended = () => setPlaying(false);
      el.onpause = () => setPlaying(false);
      el.onerror = () => setPlaying(false);
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const stop = useCallback(() => {
    requestRef.current += 1;
    const el = audioRef.current;
    if (el) {
      el.pause();
      try {
        el.currentTime = 0;
      } catch {
        // some browsers throw when no src is loaded — safe to ignore
      }
    }
    setPlaying(false);
    setLoading(false);
  }, []);

  const play = useCallback(
    async (text: string): Promise<void> => {
      const trimmed = text.trim();
      if (!trimmed) return;

      // Bump the token so any earlier request/playback is superseded.
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;

      const el = getAudio();
      if (!el) return;
      el.pause();

      const cached = cacheRef.current.get(trimmed);
      if (cached) {
        el.src = cached;
        void el.play().catch(() => setPlaying(false));
        return;
      }

      setLoading(true);
      try {
        const result = await postTTS(trimmed, lang);
        // A newer play()/stop() ran while we awaited — abandon this one.
        if (requestId !== requestRef.current) return;
        const fullUrl = `${API_URL}${result.audio_url}`;
        cacheRef.current.set(trimmed, fullUrl);
        setLoading(false);
        el.src = fullUrl;
        void el.play().catch(() => setPlaying(false));
      } catch {
        // Soft failure: keep the game usable, no audio this time.
        if (requestId === requestRef.current) setLoading(false);
      }
    },
    [getAudio, lang],
  );

  // Tear down audio on unmount.
  useEffect(() => {
    return () => {
      requestRef.current += 1;
      const el = audioRef.current;
      if (el) {
        el.pause();
        el.removeAttribute("src");
      }
    };
  }, []);

  return useMemo(
    () => ({ play, playing, loading, stop }),
    [play, playing, loading, stop],
  );
}
