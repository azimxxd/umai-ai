"use client";

/**
 * Shared voice-answer hook for the speech exercises.
 *
 * Wraps `startRecognition` + `matchWords` (see lib/speech.ts). A match is
 * "ok" if ANY word in `accept` is recognized in the spoken transcript. When
 * SpeechRecognition is unavailable, `supported` is false and the screen falls
 * back to `confirmSelf(ok)` self-assessment (as TwisterGame does).
 *
 * The dev mock `window.__umaiMockSpeech(text)` is honored automatically —
 * startRecognition feeds mock text through the same onResult path.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  matchWords,
  speechSupported,
  startRecognition,
  type RecognitionHandle,
} from "./speech";
import type { Lang } from "./i18n";

export interface VoiceAnswerResult {
  ok: boolean;
  /** Joined recognized transcript (mic path only). */
  spoken?: string;
  /** True when produced via self-assessment fallback. */
  self?: boolean;
}

export interface UseVoiceAnswerOptions {
  /** Any one of these words counts as a correct answer. */
  accept: string[];
  lang: Lang;
}

export interface UseVoiceAnswer {
  /** False when the browser has no SpeechRecognition — use confirmSelf. */
  supported: boolean;
  listening: boolean;
  start: () => void;
  stop: () => void;
  /** Self-assessment fallback: records an ok/retry result without the mic. */
  confirmSelf: (ok: boolean) => void;
  result: VoiceAnswerResult | null;
  /** Optional error message from recognition (mic denied, etc.). */
  error: string | null;
  /** Clears result/error, e.g. when advancing to the next item. */
  reset: () => void;
}

export function useVoiceAnswer(opts: UseVoiceAnswerOptions): UseVoiceAnswer {
  const { accept, lang } = opts;
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<VoiceAnswerResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRef = useRef<RecognitionHandle | null>(null);
  const sessionRef = useRef(0);
  // Keep the latest accept list without re-creating start() each render.
  const acceptRef = useRef<string[]>(accept);
  acceptRef.current = accept;

  const supported = useMemo(() => speechSupported(), []);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    handleRef.current?.stop();
    handleRef.current = null;
    setListening(false);
  }, []);

  const start = useCallback(() => {
    stop();
    if (!speechSupported()) return;
    setResult(null);
    setError(null);
    setListening(true);
    const session = sessionRef.current;

    const handle = startRecognition({
      lang,
      onResult: (words, final) => {
        if (sessionRef.current !== session || !final) return;
        // ok if ANY accepted word matched somewhere in the transcript.
        const flags = matchWords(acceptRef.current, words);
        const ok = flags.some(Boolean);
        setResult({ ok, spoken: words.join(" ") });
        stop();
      },
      onError: (message) => {
        if (sessionRef.current !== session) return;
        setError(message);
        stop();
      },
      onEnd: () => {
        if (sessionRef.current === session) stop();
      },
    });

    if (sessionRef.current === session) handleRef.current = handle;
    else handle?.stop();
    if (!handle) setListening(false);
  }, [lang, stop]);

  const confirmSelf = useCallback((ok: boolean) => {
    stop();
    setResult({ ok, self: true });
  }, [stop]);

  const reset = useCallback(() => {
    stop();
    setResult(null);
    setError(null);
  }, [stop]);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      handleRef.current?.stop();
      handleRef.current = null;
    };
  }, [lang]);

  return {
    supported,
    listening,
    start,
    stop,
    confirmSelf,
    result,
    error,
    reset,
  };
}
