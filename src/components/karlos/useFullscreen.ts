"use client";
/* Полноэкранный режим. Где браузер умеет — настоящий, где нет или
   отказал — игра просто растягивается на всё окно (класс full). */

import { useCallback, useEffect, useState, type RefObject } from "react";

type El = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type Doc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };

const current = () => document.fullscreenElement || (document as Doc).webkitFullscreenElement || null;

export function useFullscreen(ref: RefObject<HTMLElement | null>, playing: boolean) {
  const [full, setFull] = useState(false);
  /** умеет ли браузер: на iPhone — нет, но там игра и так во всё окно */
  const [native, setNative] = useState(false);

  useEffect(() => {
    const el = document.documentElement as El;
    setNative(!!(el.requestFullscreen || el.webkitRequestFullscreen));
    // вышли клавишей Esc или жестом
    const change = () => setFull(!!current());
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("webkitfullscreenchange", change);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("webkitfullscreenchange", change);
    };
  }, []);

  const toggle = useCallback(async () => {
    const d = document as Doc;
    const el = ref.current as El | null;
    if (!el) return;
    if (full) {
      setFull(false);
      try {
        if (current()) await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
      } catch {
        /* уже вышли */
      }
      return;
    }
    setFull(true);
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
      else await el.webkitRequestFullscreen?.();
    } catch {
      /* не разрешили — остаётся растянутое окно */
    }
  }, [full, ref]);

  // вышли из игры — вышли и из полного экрана
  useEffect(() => {
    if (playing) return;
    setFull(false);
    const d = document as Doc;
    if (current()) void Promise.resolve(d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.()).catch(() => {});
  }, [playing]);

  useEffect(() => {
    document.documentElement.classList.toggle("karlos-full", full);
    return () => document.documentElement.classList.remove("karlos-full");
  }, [full]);

  return { full, native, toggle };
}
