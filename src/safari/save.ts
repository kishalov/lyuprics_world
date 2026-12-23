/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — СОХРАНЕНИЕ И ЗАДАНИЯ
   Всё хранится в браузере (localStorage), как и в «Охоте за вещичками».
   ===================================================================== */

import { BOARDS, BUFFS, CHARACTERS, LEVELS, levelReward, type BuffId, type Mission } from "./content";
import type { RunStats } from "./engine";

const KEY = "lyupriki:safari";

export interface SafariSave {
  v: 1;
  coins: number;
  best: number;
  bestDistance: number;
  runs: number;
  /** уровень заданий: 1…LEVELS.length+1 (последний — все задания выполнены) */
  level: number;
  /** выполненные задания текущего уровня */
  done: string[];
  /** накопленный прогресс заданий «за всё время» */
  totals: Partial<Record<string, number>>;
  /** открытые персонажи и выбранный */
  chars: string[];
  char: string;
  /** купленные бафы (штук) и какие взять в следующий забег */
  buffs: Partial<Record<BuffId, number>>;
  equip: Partial<Record<BuffId, boolean>>;
  /** купленные доски и надетая (косметика) */
  boards: string[];
  board: string;
  sound: boolean;
}

export const EMPTY_SAFARI: SafariSave = {
  v: 1,
  coins: 0,
  best: 0,
  bestDistance: 0,
  runs: 0,
  level: 1,
  done: [],
  totals: {},
  chars: [CHARACTERS[0].id],
  char: CHARACTERS[0].id,
  buffs: {},
  equip: {},
  boards: [BOARDS[0].id],
  board: BOARDS[0].id,
  sound: true,
};

export function loadSafari(): SafariSave {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || raw.v !== 1) return { ...EMPTY_SAFARI };
    const s: SafariSave = { ...EMPTY_SAFARI, ...raw };
    s.chars = s.chars.filter((id) => CHARACTERS.some((c) => c.id === id));
    if (!s.chars.length) s.chars = [CHARACTERS[0].id];
    if (!s.chars.includes(s.char)) s.char = s.chars[0];
    s.boards = (s.boards || []).filter((id) => BOARDS.some((b) => b.id === id));
    if (!s.boards.includes(BOARDS[0].id)) s.boards = [BOARDS[0].id, ...s.boards];
    if (!s.boards.includes(s.board)) s.board = BOARDS[0].id;
    return s;
  } catch {
    return { ...EMPTY_SAFARI };
  }
}

export function writeSafari(s: SafariSave) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* приватный режим — играем без сохранения */
  }
}

export const currentMissions = (s: SafariSave): Mission[] => LEVELS[s.level - 1] || [];

/** значение забега для вида задания */
const runValue = (m: Mission, r: RunStats) =>
  ({ distance: r.distance, flips: r.flips, coins: r.coins, combo: r.maxCombo, perfect: r.perfect, air: r.bestAir, score: r.score, rocks: r.rocks })[m.kind];

/** прогресс задания: сколько из n (для «за всё время» — накоплено, для «за забег» — лучший забег не храним, показываем 0/1) */
export const missionProgress = (s: SafariSave, m: Mission) => (s.done.includes(m.id) ? m.n : m.scope === "total" ? Math.min(m.n, s.totals[m.id] || 0) : 0);

export interface RunResult {
  save: SafariSave;
  /** задания, выполненные в этом забеге */
  completed: Mission[];
  /** новый уровень, если все три выполнены */
  levelUp: number | null;
  reward: number;
}

/** Итоги забега: монетки, рекорды, задания, уровень. Дзен-забеги ничего не считают. */
export function applyRun(prev: SafariSave, r: RunStats, used: Partial<Record<BuffId, boolean>>, zen: boolean): RunResult {
  const s: SafariSave = { ...prev, buffs: { ...prev.buffs }, totals: { ...prev.totals }, done: [...prev.done] };
  // потраченные бафы (щит — только если сработал: это решает экран и передаёт в used)
  for (const b of BUFFS) if (used[b.id]) s.buffs[b.id] = Math.max(0, (s.buffs[b.id] || 0) - 1);
  if (zen) return { save: s, completed: [], levelUp: null, reward: 0 };

  s.runs++;
  s.coins += r.coins;
  s.best = Math.max(s.best, Math.round(r.score));
  s.bestDistance = Math.max(s.bestDistance, Math.round(r.distance));

  const completed: Mission[] = [];
  for (const m of currentMissions(s)) {
    if (s.done.includes(m.id)) continue;
    const v = runValue(m, r);
    let ok: boolean;
    if (m.scope === "total") {
      s.totals[m.id] = (s.totals[m.id] || 0) + v;
      ok = (s.totals[m.id] || 0) >= m.n;
    } else ok = v >= m.n;
    if (ok) {
      s.done.push(m.id);
      completed.push(m);
    }
  }
  let levelUp: number | null = null;
  let reward = 0;
  const ms = currentMissions(s);
  if (ms.length && ms.every((m) => s.done.includes(m.id))) {
    reward = levelReward(s.level);
    s.coins += reward;
    s.level++;
    s.done = [];
    levelUp = s.level;
  }
  return { save: s, completed, levelUp, reward };
}
