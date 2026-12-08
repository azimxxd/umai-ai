type SpeechLang = "ru" | "kk";

interface UmaiSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      length: number;
      [index: number]: { transcript: string };
    };
  };
}

interface UmaiSpeechRecognitionErrorEvent {
  error: string;
}

interface UmaiSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: UmaiSpeechRecognitionEvent) => void) | null;
  onerror: ((event: UmaiSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type UmaiSpeechRecognitionConstructor = new () => UmaiSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: UmaiSpeechRecognitionConstructor;
    webkitSpeechRecognition?: UmaiSpeechRecognitionConstructor;
    __umaiMockSpeech?: (text: string) => void;
  }
}

export interface RecognitionHandle {
  stop(): void;
}

const LOOK_AHEAD = 2;
const MAX_RESTARTS = 3;
const LETTERS_ONLY = /[^a-zа-яәғқңөұүіһ]+/gi;
const LANGS: Record<SpeechLang, string> = { ru: "ru-RU", kk: "kk-KZ" };

let activeMock: ((text: string) => void) | null = null;

/** DEV preview hook: feeds final speech text into the active session, if any. */
if (typeof window !== "undefined") {
  window.__umaiMockSpeech = (text: string): void => {
    activeMock?.(text);
  };
}

function getRecognitionCtor(): UmaiSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

/** True when SpeechRecognition is available in this browser. */
export function speechSupported(): boolean {
  return getRecognitionCtor() !== null;
}

/** lowercase, ё->е, keep only russian/kazakh/latin letters. */
export function normalizeWord(w: string): string {
  return w.toLocaleLowerCase("ru-RU").replace(/ё/g, "е").replace(LETTERS_ONLY, "");
}

function wordsFromText(text: string): string[] {
  return text
    .split(/\s+/)
    .map(normalizeWord)
    .filter((word) => word.length > 0);
}

function distanceWithin(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  if (a === b) return true;

  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  const current = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    let rowMin = current[0];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > limit) return false;
    for (let j = 0; j <= b.length; j += 1) previous[j] = current[j];
  }

  return previous[b.length] <= limit;
}

/** Per-target flags with greedy spoken-word consumption. */
export function matchWords(target: string[], spoken: string[]): boolean[] {
  const normalizedTarget = target.map(normalizeWord);
  const normalizedSpoken = spoken.map(normalizeWord).filter((word) => word.length > 0);
  let cursor = 0;

  return normalizedTarget.map((word) => {
    if (word.length === 0) return false;

    const end = Math.min(normalizedSpoken.length, cursor + LOOK_AHEAD + 1);
    for (let i = cursor; i < end; i += 1) {
      const limit = word.length <= 4 ? 0 : word.length >= 8 ? 2 : 1;
      if (distanceWithin(word, normalizedSpoken[i], limit)) {
        cursor = i + 1;
        return true;
      }
    }

    return false;
  });
}

function errorMessage(error: string): string {
  if (error === "not-allowed" || error === "service-not-allowed") {
    return "Нет доступа к микрофону. Разрешите доступ в браузере.";
  }
  if (error === "audio-capture") return "Микрофон не найден или недоступен.";
  if (error === "aborted") return "Распознавание речи остановлено.";
  if (error === "language-not-supported") return "Этот язык распознавания не поддерживается браузером.";
  return "Не удалось распознать речь. Попробуйте еще раз.";
}

/** Start continuous speech recognition with interim results. */
export function startRecognition(opts: {
  lang: SpeechLang;
  onResult: (words: string[], final: boolean) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): RecognitionHandle | null {
  const Recognition = getRecognitionCtor();
  if (!Recognition) return null;

  let recognition: UmaiSpeechRecognition | null = null;
  let stopped = false;
  let restarts = 0;
  let retryableEnd = false;
  let finalWords: string[] = [];

  const publish = (interimWords: string[], final: boolean): void => {
    opts.onResult([...finalWords, ...interimWords], final);
  };

  const start = (): void => {
    recognition = new Recognition();
    recognition.lang = LANGS[opts.lang];
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      const interimParts: string[] = [];
      let finalLanded = false;

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalWords = [...finalWords, ...wordsFromText(transcript)];
          finalLanded = true;
        } else {
          interimParts.push(transcript);
        }
      }

      if (finalLanded) publish([], true);
      if (interimParts.length) publish(wordsFromText(interimParts.join(" ")), false);
    };

    recognition.onerror = (event) => {
      retryableEnd = event.error === "no-speech" || event.error === "network";
      if (!retryableEnd && !stopped) opts.onError(errorMessage(event.error));
    };

    recognition.onend = () => {
      const shouldRestart = !stopped && retryableEnd && restarts < MAX_RESTARTS;
      retryableEnd = false;
      if (shouldRestart) {
        restarts += 1;
        start();
        return;
      }
      if (!stopped) opts.onEnd();
    };

    try {
      recognition.start();
    } catch (error) {
      stopped = true;
      activeMock = null;
      console.warn("Speech recognition failed to start", error);
      opts.onError("Не удалось запустить распознавание речи.");
      opts.onEnd();
    }
  };

  activeMock = (text: string): void => {
    if (stopped) return;
    finalWords = [...finalWords, ...wordsFromText(text)];
    publish([], true);
  };

  start();

  return {
    stop(): void {
      if (stopped) return;
      stopped = true;
      activeMock = null;
      recognition?.stop();
    },
  };
}
