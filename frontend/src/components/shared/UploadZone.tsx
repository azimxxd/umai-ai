"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Images, Upload } from "@/components/icons";
import { isNative, takePhoto } from "@/lib/platform";
import { useLang } from "@/lib/i18n";

const secondaryButton =
  "button-md flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-ink transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-60";

export default function UploadZone({
  previewUrl,
  onFile,
  disabled,
  autoOpenPick,
  compact,
}: {
  previewUrl: string | null;
  onFile: (f: File | undefined) => void;
  disabled?: boolean;
  /** When true, open the native file picker once on mount (deep-link support). */
  autoOpenPick?: boolean;
  /** Phone layout: the screen already has a camera button, so the empty state is one quiet row. */
  compact?: boolean;
}) {
  const { t } = useLang();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const native = isNative();

  const openedRef = useRef(false);
  useEffect(() => {
    if (autoOpenPick && !openedRef.current) {
      openedRef.current = true;
      inputRef.current?.click();
    }
  }, [autoOpenPick]);

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(e) => onFile(e.target.files?.[0])}
    />
  );

  const preview = previewUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={previewUrl}
      alt={t("upload.preview.alt")}
      className="max-h-[55vh] rounded-2xl object-contain"
    />
  ) : null;

  if (native) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-3xl border-2 border-dashed border-slate-300 bg-white p-6 text-center">
        {fileInput}
        {preview ?? (
          <div className="flex flex-col items-center gap-2">
            <p className="heading-6 text-ink">{t("upload.native.title")}</p>
            <p className="caption-5 text-ink/60">{t("upload.formats")}</p>
            <p className="caption-5 text-ink/50">{t("upload.singlePageTip")}</p>
          </div>
        )}
        <div className="flex w-full gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={async () => {
              const photo = await takePhoto();
              if (photo) onFile(photo);
            }}
            className={secondaryButton}
          >
            <Camera className="h-5 w-5 text-brand-600" aria-hidden="true" />
            {t("upload.camera")}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className={secondaryButton}
          >
            <Images className="h-5 w-5 text-brand-600" aria-hidden="true" />
            {t("upload.gallery")}
          </button>
        </div>
      </div>
    );
  }

  if (compact && !previewUrl) {
    return (
      <>
        {fileInput}
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className={`${secondaryButton} flex-none`}
        >
          <Images className="h-5 w-5 text-brand-600" aria-hidden="true" />
          {t("upload.gallery")}
        </button>
      </>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t("upload.aria")}
      aria-disabled={disabled || undefined}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (!disabled) onFile(e.dataTransfer.files[0]);
      }}
      className={`flex flex-1 cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed p-6 text-center transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
        isDragOver
          ? "border-brand-500 bg-brand-50"
          : "border-slate-300 bg-white hover:border-brand-300 hover:bg-brand-50/60"
      }`}
    >
      {fileInput}
      {preview ?? (
        <div className="flex flex-col items-center gap-2">
          <div className="mb-2 rounded-2xl bg-brand-50 p-4">
            <Upload className="h-7 w-7 text-brand-600" aria-hidden="true" />
          </div>
          <p className="heading-6 text-ink">{t("upload.drop.title")}</p>
          <p className="body-6 text-ink/60">{t("upload.drop.hint")}</p>
          <p className="caption-5 text-ink/50">{t("upload.formats")}</p>
          <p className="caption-5 text-ink/50">{t("upload.singlePageTip")}</p>
        </div>
      )}
    </div>
  );
}
