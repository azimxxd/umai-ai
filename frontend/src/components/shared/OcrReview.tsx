"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { Search } from "@/components/icons";
import { ADAPT_TEXT_LIMIT, type PageLanguage, type RecognitionResponse } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { trimTextToLimit } from "@/lib/trimText";

const languages: PageLanguage[] = ["ru", "kk"];
const controlClass =
  "min-h-12 transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] enabled:active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none";

export function OcrReviewSkeleton() {
  const { t } = useLang();

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <p role="status" className="heading-6 text-ink">{t("review.recognizing")}</p>
      <div aria-hidden="true" className="min-h-48 space-y-4 rounded-2xl border border-slate-200 bg-paper p-4 motion-safe:animate-pulse">
        <div className="h-4 w-full rounded-full bg-brand-50" />
        <div className="h-4 w-11/12 rounded-full bg-brand-50" />
        <div className="h-4 w-4/5 rounded-full bg-brand-50" />
        <div className="h-4 w-1/2 rounded-full bg-brand-50" />
      </div>
    </div>
  );
}

export default function OcrReview({
  review,
  previewUrl,
  error,
  onTextChange,
  onLanguageChange,
  onConfirm,
  onRetake,
}: {
  review: RecognitionResponse;
  previewUrl: string | null;
  error: string;
  onTextChange: (text: string) => void;
  onLanguageChange: (language: PageLanguage) => void;
  onConfirm: () => void;
  onRetake: () => void;
}) {
  const { t } = useLang();
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const photoDialogRef = useRef<HTMLDialogElement>(null);
  const { text, language, suspicious_words: suspiciousWords } = review;
  const tooLong = text.length > ADAPT_TEXT_LIMIT;
  const showCount = text.length >= ADAPT_TEXT_LIMIT * 0.9;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    const fitTextArea = () => {
      editor.style.height = "auto";
      const borderHeight = editor.offsetHeight - editor.clientHeight;
      editor.style.height = `${editor.scrollHeight + borderHeight}px`;
    };

    fitTextArea();
    window.addEventListener("resize", fitTextArea);
    return () => window.removeEventListener("resize", fitTextArea);
  }, [text]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm();
      }}
      className="flex min-w-0 flex-col gap-4 p-4 sm:p-6"
    >
      <div className="space-y-2">
        <h2 ref={headingRef} tabIndex={-1} className="heading-6 text-balance text-ink focus:outline-none">
          {t("review.title")}
        </h2>
        <p id={`${id}-instructions`} className="body-3 text-pretty text-ink/80">{t("review.instructions")}</p>
        {suspiciousWords.length > 0 && (
          <div className="space-y-2">
            <p id={`${id}-suspicious`} className="body-4 text-ink/80">{t("review.suspicious")}</p>
            <ul aria-labelledby={`${id}-suspicious`} className="flex flex-wrap gap-2">
              {suspiciousWords.map((word, index) => (
                <li key={`${word}-${index}`} lang={language} className="caption-1 min-w-0 rounded-full bg-brand-50 px-3 py-1 text-ink [overflow-wrap:anywhere]">
                  {word}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {error && <p role="alert" className="body-4 rounded-xl border border-slate-200 bg-paper p-3 text-ink">{error}</p>}

      <fieldset className="min-w-0">
        <legend className="title-4 mb-2 text-ink">{t("review.language")}</legend>
        <div className="inline-flex max-w-full gap-1 rounded-2xl border border-slate-200 bg-paper p-1">
          {languages.map((option) => (
            <button
              key={option}
              type="button"
              lang={option}
              aria-pressed={language === option}
              onClick={() => onLanguageChange(option)}
              className={`${controlClass} button-sm rounded-xl border px-3 py-2 text-ink ${
                language === option
                  ? "border-brand-300 bg-brand-50 hover:bg-brand-100"
                  : "border-transparent hover:bg-brand-50"
              }`}
            >
              {t(`workspace.language.${option}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-start gap-3">
        {previewUrl && (
          <>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={t("review.enlarge")}
              onClick={() => photoDialogRef.current?.showModal()}
              className={`${controlClass} relative w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-paper hover:border-brand-300 sm:w-28`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="" className="max-h-32 w-full object-contain" />
              <span aria-hidden="true" className="absolute bottom-1 right-1 rounded-lg bg-white p-1 text-ink shadow-clay-soft">
                <Search className="h-4 w-4" />
              </span>
            </button>
            <dialog
              ref={photoDialogRef}
              aria-label={t("upload.preview.alt")}
              className="m-auto w-11/12 max-w-2xl rounded-3xl bg-white p-4 text-ink shadow-clay-soft backdrop:bg-black/60"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt={t("upload.preview.alt")} className="max-h-[70vh] w-full object-contain" />
              <button
                type="button"
                onClick={() => photoDialogRef.current?.close()}
                className={`${controlClass} button-md mt-4 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 hover:border-brand-200 hover:bg-brand-50`}
              >
                {t("review.closePhoto")}
              </button>
            </dialog>
          </>
        )}
        <div className="min-w-0 flex-[1_1_12rem] space-y-2">
          <label htmlFor={`${id}-text`} className="sr-only">{t("review.text")}</label>
          <textarea
            id={`${id}-text`}
            ref={editorRef}
            rows={5}
            lang={language}
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
            aria-describedby={`${id}-instructions${tooLong ? ` ${id}-limit` : ""}`}
            aria-invalid={tooLong || undefined}
            className="block min-h-48 w-full resize-none overflow-hidden rounded-2xl border border-slate-200 bg-paper p-4 font-sans text-lg leading-7 text-ink hover:border-brand-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          />
          {showCount && (
            <p className="caption-2 text-right tabular-nums text-ink/70">
              {t("review.count", { count: text.length, limit: ADAPT_TEXT_LIMIT })}
            </p>
          )}
          {tooLong && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-200 bg-brand-50/70 p-3">
              <p id={`${id}-limit`} className="body-4 text-ink">
                {t("review.tooLong", { limit: ADAPT_TEXT_LIMIT })}
              </p>
              <button
                type="button"
                onClick={() => onTextChange(trimTextToLimit(text, ADAPT_TEXT_LIMIT))}
                className={`${controlClass} button-sm rounded-xl border border-brand-300 bg-white px-3 py-2 text-ink hover:bg-brand-50`}
              >
                {t("review.trimToLimit", { limit: ADAPT_TEXT_LIMIT })}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!text.trim() || tooLong}
          className={`${controlClass} button-md flex-[1_1_auto] rounded-2xl bg-brand-500 px-3 py-2 text-white enabled:hover:bg-brand-600`}
        >
          {t("review.confirm")}
        </button>
        <button
          type="button"
          onClick={onRetake}
          className={`${controlClass} button-md flex-[1_1_auto] rounded-2xl border border-slate-200 bg-white px-3 py-2 text-ink hover:border-brand-200 hover:bg-brand-50`}
        >
          {t("review.retake")}
        </button>
      </div>
    </form>
  );
}
