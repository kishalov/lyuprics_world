/* =====================================================================
   СЕМИК И ЖИВОЙ САД — СОХРАНЕНИЕ
   Всё хранится в браузере (localStorage). Формат меняется — увеличьте
   VERSION и добавьте шаг в MIGRATIONS: старые сады не потеряются.
   ===================================================================== */

import { CREATURES } from "./config/creatures";
import { LEVELS } from "./config/levels";
import type { Snapshot } from "./engine";

const KEY = "lyupriki:semik";
const VERSION = 2;

export type ControlMode = "stick" | "swipe";

export interface SemikSave {
  v: number;
  /** открытые и пройденные уровни */
  open: string[];
  done: string[];
  /** последний уровень, в котором играли */
  current: string;
  /** лучший процент озеленения */
  best: Record<string, number>;
  /** сады: и незавершённые, и выросшие (можно вернуться полюбоваться) */
  gardens: Record<string, Snapshot>;
  /** существо → сколько раз приручено (0 — только встречали) */
  friends: Record<string, number>;
  settings: { sound: boolean; volume: number; control: ControlMode };
}

export const EMPTY_SEMIK: SemikSave = {
  v: VERSION,
  open: [LEVELS[0].id],
  done: [],
  current: LEVELS[0].id,
  best: {},
  gardens: {},
  friends: {},
  settings: { sound: true, volume: 0.6, control: "swipe" },
};

/** из версии N в N+1 */
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  // управление пальцем по умолчанию — свайпы; в версии 1 джойстик записывался сам, без выбора игрока
  1: (raw) => ({ ...raw, v: 2, settings: { ...(raw.settings as object), control: "swipe" } }),
};

export function parseSemik(text: string | null): SemikSave {
  try {
    let raw = JSON.parse(text || "null");
    if (!raw || typeof raw.v !== "number") return structuredClone(EMPTY_SEMIK);
    while (raw.v < VERSION && MIGRATIONS[raw.v]) raw = MIGRATIONS[raw.v](raw);
    const s: SemikSave = { ...structuredClone(EMPTY_SEMIK), ...raw, settings: { ...EMPTY_SEMIK.settings, ...raw.settings } };
    const known = (id: string) => LEVELS.some((l) => l.id === id);
    s.done = s.done.filter(known);
    s.open = [...new Set([LEVELS[0].id, ...s.open.filter(known)])];
    // уровень, добавленный после пройденного, открывается сам
    LEVELS.forEach((l, i) => {
      const next = LEVELS[i + 1];
      if (next && s.done.includes(l.id) && !s.open.includes(next.id)) s.open.push(next.id);
    });
    if (!s.open.includes(s.current)) s.current = s.open[s.open.length - 1];
    s.friends = Object.fromEntries(Object.entries(s.friends).filter(([id]) => CREATURES.some((c) => c.id === id)));
    s.gardens = Object.fromEntries(Object.entries(s.gardens).filter(([id, g]) => known(id) && g?.garden));
    return s;
  } catch {
    return structuredClone(EMPTY_SEMIK);
  }
}

export function loadSemik(): SemikSave {
  try {
    return parseSemik(localStorage.getItem(KEY));
  } catch {
    return structuredClone(EMPTY_SEMIK);
  }
}

export function writeSemik(s: SemikSave) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* приватный режим — играем без сохранения */
  }
}

/* ---------- изменения ---------- */

/** запомнить сад как есть и лучший процент */
export function keepGarden(s: SemikSave, g: Snapshot, pct: number): SemikSave {
  return { ...s, current: g.level, gardens: { ...s.gardens, [g.level]: g }, best: { ...s.best, [g.level]: Math.max(s.best[g.level] || 0, pct) } };
}

export function meet(s: SemikSave, ids: string[]): SemikSave {
  const friends = { ...s.friends };
  for (const id of ids) friends[id] ??= 0;
  return { ...s, friends };
}

export const befriend = (s: SemikSave, id: string): SemikSave => ({ ...s, friends: { ...s.friends, [id]: (s.friends[id] || 0) + 1 } });

export const nextLevel = (id: string) => LEVELS[LEVELS.findIndex((l) => l.id === id) + 1];

export function finish(s: SemikSave, id: string): SemikSave {
  const next = nextLevel(id);
  return { ...s, done: [...new Set([...s.done, id])], open: [...new Set([...s.open, id, ...(next ? [next.id] : [])])] };
}
