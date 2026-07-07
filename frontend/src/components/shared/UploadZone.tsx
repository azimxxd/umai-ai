"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImageIcon, Images, Upload } from "lucide-react";
import { isNative, takePhoto } from "@/lib/platform";

export default function UploadZone({
  previewUrl,
  onFile,
  disabled,
  autoOpenPick,
}: {
  previewUrl: string | null;
  onFile: (f: File | undefined) => void;
  disabled?: boolean;
  /** When true, open the native file picker once on mount (deep-link support). */
  autoOpenPick?: boolean;
}) {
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

  if (native) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-blob border-4 border-dashed border-brand-200 bg-white p-8 text-center shadow-clay-soft">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0])}
        />

        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="Предпросмотр загруженной страницы учебника"
            className="max-h-[55vh] rounded-2xl object-contain shadow-clay-soft"
          />
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="animate-float rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-5 shadow-clay">
              <Upload className="h-9 w-9 text-white" aria-hidden="true" />
            </div>
            <p className="text-lg font-extrabold text-ink">
              Загрузи скан страницы учебника
            </p>
            <p className="flex items-center gap-1 rounded-full bg-sunny-100 px-3 py-1 text-xs font-bold text-ink/60">
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              PNG, JPEG до 10 МБ
            </p>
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
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-4 py-3 text-sm font-extrabold text-white shadow-clay transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            Сфотографировать
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-extrabold text-ink/70 shadow-clay-soft transition hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Images className="h-4 w-4" aria-hidden="true" />
            Выбрать из галереи
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Зона загрузки: перетащите изображение или нажмите для выбора"
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        onFile(e.dataTransfer.files[0]);
      }}
      className={`flex flex-1 cursor-pointer flex-col items-center justify-center rounded-blob border-4 border-dashed p-8 text-center shadow-clay-soft transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
        isDragOver
          ? "border-brand-400 bg-brand-50"
          : "border-brand-200 bg-white hover:border-brand-400 hover:bg-brand-50/60"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />

      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={previewUrl}
          alt="Предпросмотр загруженной страницы учебника"
          className="max-h-[55vh] rounded-2xl object-contain shadow-clay-soft"
        />
      ) : (
        <div className="flex flex-col items-center gap-3">
          <div className="animate-float rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-5 shadow-clay">
            <Upload className="h-9 w-9 text-white" aria-hidden="true" />
          </div>
          <p className="text-lg font-extrabold text-ink">
            Перетащи скан страницы сюда
          </p>
          <p className="text-sm font-semibold text-ink/60">
            или нажми, чтобы выбрать файл
          </p>
          <p className="flex items-center gap-1 rounded-full bg-sunny-100 px-3 py-1 text-xs font-bold text-ink/60">
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            PNG, JPEG до 10 МБ
          </p>
        </div>
      )}
    </div>
  );
}
