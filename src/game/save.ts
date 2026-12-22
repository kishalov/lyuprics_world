/* =====================================================================
   ИГРА: сохранение в браузере — монетки, коллекция, детекторы, рекорд.
   Пока всё живёт в localStorage; позже сюда можно добавить синхронизацию
   с сервером (вход, общий рейтинг) — остальной код этого не заметит.
   ===================================================================== */

import { DETECTOR_RENAMES, DETECTORS, getDetector, getItem } from "./items";

const renamed = (id: string) => DETECTOR_RENAMES[id] || id;

export interface Save {
  v: 1;
  coins: number;
  best: number;
  games: number;
  /** id вещички → сколько раз поймана */
  collection: Record<string, number>;
  /** когда поймана впервые */
  firstAt: Record<string, number>;
  owned: string[];
  detector: string;
}

const KEY = "lyupriki:game";

export const EMPTY: Save = { v: 1, coins: 0, best: 0, games: 0, collection: {}, firstAt: {}, owned: [DETECTORS[0].id], detector: DETECTORS[0].id };

export function loadSave(): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null") as Partial<Save> | null;
    if (!raw || raw.v !== 1) return { ...EMPTY };
    const owned = [...new Set([DETECTORS[0].id, ...(raw.owned || []).map(renamed).filter((id) => DETECTORS.some((d) => d.id === id))])];
    const collection: Record<string, number> = {};
    for (const [id, n] of Object.entries(raw.collection || {})) if (getItem(id) && n > 0) collection[id] = Math.floor(n);
    return {
      v: 1,
      coins: Math.max(0, Math.floor(raw.coins || 0)),
      best: Math.max(0, Math.floor(raw.best || 0)),
      games: Math.max(0, Math.floor(raw.games || 0)),
      collection,
      firstAt: raw.firstAt || {},
      owned,
      detector: owned.includes(renamed(raw.detector || "")) ? getDetector(renamed(raw.detector!)).id : DETECTORS[0].id,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function writeSave(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

/** Итог игры — в общее сохранение */
export function addRun(s: Save, run: { score: number; coins: number; caught: Record<string, number> }): Save {
  const collection = { ...s.collection };
  const firstAt = { ...s.firstAt };
  for (const [id, n] of Object.entries(run.caught)) {
    if (!collection[id]) firstAt[id] = Date.now();
    collection[id] = (collection[id] || 0) + n;
  }
  return { ...s, coins: s.coins + run.coins, best: Math.max(s.best, run.score), games: s.games + 1, collection, firstAt };
}
