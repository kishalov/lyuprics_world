/* =====================================================================
   ИГРА «ЛОВИ ВЕЩИЧКИ»: правила. Чистая логика без React и экрана —
   её легко менять и проверять.

   Как в «Ну, погоди!» и Game & Watch: четыре жёлоба (слева сверху,
   слева снизу, справа сверху, справа снизу). Вещички катятся по жёлобу
   шагами; на последнем шаге искатель должен стоять у этого жёлоба —
   тогда вещичка в сачке. Не успел — вещичка разбилась, минус жизнь.
   Чем дальше, тем быстрее шаги, чаще вещички и выше шанс редких.
   ===================================================================== */

import { ITEMS, RARITIES, type Detector, type GameItem, type Rarity } from "./items";

/** 0 — слева сверху, 1 — слева снизу, 2 — справа сверху, 3 — справа снизу */
export type Chute = 0 | 1 | 2 | 3;
export const STEPS = 5;
export const LIVES = 3;
/** сколько поймать, чтобы перейти на следующий уровень */
export const PER_LEVEL = 8;

export interface Rolling {
  uid: number;
  item: GameItem;
  chute: Chute;
  /** 0 … STEPS-1 — где на жёлобе */
  step: number;
}

export type GameEvent =
  | { t: "catch"; item: GameItem; chute: Chute; first: boolean }
  | { t: "miss"; item: GameItem; chute: Chute }
  | { t: "level"; level: number }
  | { t: "over" };

export interface GameState {
  phase: "play" | "over";
  pos: Chute;
  rolling: Rolling[];
  score: number;
  coins: number;
  lives: number;
  level: number;
  caughtTotal: number;
  /** пойманное за эту игру: id → сколько */
  caught: Record<string, number>;
  /** что разбилось последним — для картинки на экране */
  broken: { item: GameItem; chute: Chute; tick: number } | null;
  tick: number;
  sinceSpawn: number;
  lastChute: Chute | -1;
  uid: number;
  detector: Detector;
  /** что уже есть в коллекции — чтобы отметить «новая вещичка!» */
  known: Set<string>;
  events: GameEvent[];
}

export function newGame(detector: Detector, known: Iterable<string>): GameState {
  return {
    phase: "play",
    pos: 1,
    rolling: [],
    score: 0,
    coins: 0,
    lives: LIVES,
    level: 1,
    caughtTotal: 0,
    caught: {},
    broken: null,
    tick: 0,
    sinceSpawn: 99,
    lastChute: -1,
    uid: 1,
    detector,
    known: new Set(known),
    events: [],
  };
}

/** Длительность шага, мс: с 650 до 210 */
export const stepMs = (s: GameState) => Math.max(210, 650 - (s.level - 1) * 42);
/** Сколько вещичек сразу может катиться */
const maxRolling = (level: number) => Math.min(4, 1 + Math.floor((level + 1) / 2));
/** Через сколько шагов появляется новая */
const spawnGap = (level: number) => Math.max(2, 4 - Math.floor(level / 3));

/** Базовые шансы редкостей; с уровнем редкие становятся чаще */
const BASE: Record<Rarity, number> = { 1: 60, 2: 28, 3: 11, 4: 4, 5: 1.2 };
export function rarityWeights(detector: Detector, level: number): Record<Rarity, number> {
  const w = {} as Record<Rarity, number>;
  for (const r of [1, 2, 3, 4, 5] as Rarity[]) {
    if (r > detector.maxRarity) w[r] = 0;
    // самые редкие для этого детектора — чуть чаще, чтобы покупка ощущалась
    else w[r] = BASE[r] * (1 + (Math.min(level, 12) - 1) * 0.12 * (r - 1)) * (r === detector.maxRarity && r > 1 ? 1.6 : 1);
  }
  return w;
}

function pick<T>(list: T[], weight: (x: T) => number, rnd: () => number): T {
  const total = list.reduce((s, x) => s + weight(x), 0);
  let k = rnd() * total;
  for (const x of list) {
    k -= weight(x);
    if (k <= 0) return x;
  }
  return list[list.length - 1];
}

export function rollItem(detector: Detector, level: number, rnd = Math.random): GameItem {
  const w = rarityWeights(detector, level);
  const pool = ITEMS.filter((x) => w[x.rarity] > 0);
  // в пределах редкости все вещички равновероятны
  const count = (r: Rarity) => pool.filter((x) => x.rarity === r).length;
  return pick(pool, (x) => w[x.rarity] / count(x.rarity), rnd);
}

/** Искатель перешёл к жёлобу */
export function move(s: GameState, pos: Chute): GameState {
  if (s.phase !== "play" || s.pos === pos) return s;
  return { ...s, pos };
}

/** Один шаг игры */
export function step(s: GameState, rnd = Math.random): GameState {
  if (s.phase !== "play") return s;
  const events: GameEvent[] = [];
  let { score, coins, lives, level, caughtTotal, broken, uid, sinceSpawn, lastChute } = s;
  const caught = { ...s.caught };
  const known = s.known;
  const rolling: Rolling[] = [];

  for (const r of s.rolling) {
    if (r.step < STEPS - 1) {
      rolling.push({ ...r, step: r.step + 1 });
      continue;
    }
    // край жёлоба: в сачок или на землю
    if (r.chute === s.pos) {
      const rar = RARITIES[r.item.rarity];
      score += rar.points * level;
      coins += rar.coins;
      caughtTotal++;
      caught[r.item.id] = (caught[r.item.id] || 0) + 1;
      const first = !known.has(r.item.id);
      known.add(r.item.id);
      events.push({ t: "catch", item: r.item, chute: r.chute, first });
      if (caughtTotal % PER_LEVEL === 0) {
        level++;
        events.push({ t: "level", level });
      }
    } else {
      lives--;
      broken = { item: r.item, chute: r.chute, tick: s.tick };
      events.push({ t: "miss", item: r.item, chute: r.chute });
    }
  }

  // новая вещичка — на свободный жёлоб, по возможности не тот же, что в прошлый раз
  sinceSpawn++;
  if (lives > 0 && rolling.length < maxRolling(level) && sinceSpawn >= spawnGap(level)) {
    const free = ([0, 1, 2, 3] as Chute[]).filter((c) => !rolling.some((r) => r.chute === c && r.step < 2));
    const options = free.length > 1 ? free.filter((c) => c !== lastChute) : free;
    if (options.length) {
      const chute = options[Math.floor(rnd() * options.length)];
      rolling.push({ uid: uid++, item: rollItem(s.detector, level, rnd), chute, step: 0 });
      lastChute = chute;
      sinceSpawn = 0;
    }
  }

  const over = lives <= 0;
  if (over) events.push({ t: "over" });
  return {
    ...s,
    phase: over ? "over" : "play",
    rolling: over ? [] : rolling,
    score,
    coins,
    lives: Math.max(0, lives),
    level,
    caughtTotal,
    caught,
    broken,
    tick: s.tick + 1,
    sinceSpawn,
    lastChute,
    uid,
    events,
  };
}
