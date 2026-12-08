"use client";

import { useEffect, useRef } from "react";
import { Volume2 } from "@/components/icons";
import { API_URL } from "@/lib/api";
import { recordListen } from "@/lib/profile";
import { useLang } from "@/lib/i18n";

export default function AudioBar({ audioUrl }: { audioUrl: string }) {
  const listenCountedRef = useRef(false);
  const { t } = useLang();

  useEffect(() => {
    listenCountedRef.current = false;
  }, [audioUrl]);

  return (
    <div className="m-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-paper px-4 py-3">
      <div className="shrink-0 rounded-xl bg-sky-50 p-2">
        <Volume2 className="h-5 w-5 text-sky-500" aria-hidden="true" />
      </div>
      <audio
        controls
        preload="none"
        src={`${API_URL}${audioUrl}`}
        className="w-full"
        aria-label={t("audio.aria")}
        onPlay={() => {
          if (!listenCountedRef.current) {
            listenCountedRef.current = true;
            recordListen();
          }
        }}
      >
        {t("audio.unsupported")}
      </audio>
    </div>
  );
}
