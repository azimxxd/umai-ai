"use client";

import { useEffect, useRef } from "react";
import { Volume2 } from "lucide-react";
import { API_URL } from "@/lib/api";
import { recordListen } from "@/lib/profile";

export default function AudioBar({ audioUrl }: { audioUrl: string }) {
  const listenCountedRef = useRef(false);

  useEffect(() => {
    listenCountedRef.current = false;
  }, [audioUrl]);

  return (
    <div className="m-4 flex items-center gap-3 rounded-blob bg-gradient-to-r from-brand-500 to-brand-700 px-5 py-4 shadow-clay">
      <div className="animate-wiggle rounded-2xl bg-white/25 p-2">
        <Volume2 className="h-5 w-5 text-white" aria-hidden="true" />
      </div>
      <audio
        controls
        preload="none"
        src={`${API_URL}${audioUrl}`}
        className="w-full"
        aria-label="Озвучка адаптированного текста"
        onPlay={() => {
          if (!listenCountedRef.current) {
            listenCountedRef.current = true;
            recordListen();
          }
        }}
      >
        Ваш браузер не поддерживает аудио.
      </audio>
    </div>
  );
}
