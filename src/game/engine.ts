/* =====================================================================
   ИГРА «ЛОВИ ВЕЩИЧКИ»: правила. Чистая логика без React и экрана —
   её легко менять и проверять.

   Искатель ходит по земле влево-вправо между LANES местами. В небе то тут,
   то там появляются облачка; из облачка падает вещичка — шагами, как в
   электронных играх. Когда она долетает до земли, искатель должен стоять
   под ней — тогда вещичка в сачке. Не успел — разбилась, минус жизнь.
   Чем дальше, тем быстрее шаги, чаще облачка и выше шанс редких вещичек.
   ===================================================================== */

import { ITEMS, RARITIES, type Detector, type GameItem, type Rarity } from "./items";

/** сколько мест по горизонтали */
export const LANES = 5;
/** сколько шагов падает вещичка от облачка до сачка */
export const STEPS = 6;
export const LIVES = 3;
/** сколько поймать, чтобы перейти на следующий уровень */
export const PER_LEVEL = 8;
/** сколько мест искатель точно успевает пройти за один шаг игры — от этого зависит, где можно появиться следующей вещичке */
const REACH = 2;

/* ---------- бонусы ---------- */
export type Bonus = "magnet";
/** магнит: сколько длится, мс игрового времени */
export const MAGNET_MS = 3000;
/** шанс, что из облачка выпадет магнит, а не вещичка */
const MAGNET_CHANCE = 0.025;
/** магнит не появляется в самом начале и не чаще, чем раз в столько шагов */
const MAGNET_FROM_TICK = 12;
const MAGNET_COOLDOWN = 25;

export interface Falling {
  uid: number;
  /** вещичка — или null, если падает бонус */
  item: GameItem | null;
  bonus: Bonus | null;
  lane: number;
  /** 0 … STEPS-1 — высота падения */
  step: number;
}

/** Облачко в небе: появляется на шаг раньше вещички и тает через пару шагов после */
export interface Cloud {
  uid: number;
  lane: number;
  /** шаг игры, когда появилось */
  born: number;
  /** что из него выпадет (пока не выпало): вещичка или бонус */
  item: GameItem | null;
  bonus: Bonus | null;
}

export type GameEvent =
  | { t: "spawn"; lane: number }
  | { t: "catch"; item: GameItem; lane: number; first: boolean; magnet: boolean }
  | { t: "bonus"; bonus: Bonus; lane: number }
  | { t: "miss"; item: GameItem; lane: number }
  | { t: "level"; level: number }
  | { t: "over" };

export interface GameState {
  phase: "play" | "over";
  /** где стоит искатель: 0 … LANES-1 */
  pos: number;
  /** куда смотрит — для рисунка */
  facing: -1 | 1;
  falling: Falling[];
  clouds: Cloud[];
  score: number;
  coins: number;
  lives: number;
  level: number;
  caughtTotal: number;
  /** пойманное за эту игру: id → сколько */
  caught: Record<string, number>;
  /** что разбилось последним — для картинки на экране */
  broken: { item: GameItem; lane: number; tick: number } | null;
  /** когда последний раз поймал — для радостной позы */
  caughtAt: number;
  /** игровое время, мс (на паузе не идёт) */
  time: number;
  /** до какого момента игрового времени работает магнит */
  magnetUntil: number;
  /** шаг, когда последний раз выпал магнит */
  lastMagnetTick: number;
  tick: number;
  sinceSpawn: number;
  lastLane: number;
  uid: number;
  detector: Detector;
  /** что уже есть в коллекции — чтобы отметить «новая вещичка!» */
  known: Set<string>;
  events: GameEvent[];
}

export function newGame(detector: Detector, known: Iterable<string>): GameState {
  const mid = Math.floor(LANES / 2);
  return {
    phase: "play",
    pos: mid,
    facing: 1,
    falling: [],
    clouds: [],
    score: 0,
    coins: 0,
    lives: LIVES,
    level: 1,
    caughtTotal: 0,
    caught: {},
    broken: null,
    caughtAt: -9,
    time: 0,
    magnetUntil: 0,
    lastMagnetTick: -99,
    tick: 0,
    sinceSpawn: 99,
    lastLane: mid,
    uid: 1,
    detector,
    known: new Set(known),
    events: [],
  };
}

/** Длительность шага, мс: с 600 до 200 */
export const stepMs = (s: GameState) => Math.max(200, 600 - (s.level - 1) * 40);
/** Сколько вещичек сразу может быть в воздухе */
const maxFalling = (level: number) => Math.min(5, 1 + Math.floor((level + 1) / 2));
/** Через сколько шагов может появиться следующее облачко */
const spawnGap = (level: number) => Math.max(1, 3 - Math.floor(level / 3));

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

/** Работает ли магнит */
export const magnetOn = (s: GameState) => s.time < s.magnetUntil;
/** Сколько магниту осталось, 0…1 */
export const magnetLeft = (s: GameState) => Math.max(0, Math.min(1, (s.magnetUntil - s.time) / MAGNET_MS));

/** Шаг влево (-1) или вправо (+1) */
export function walk(s: GameState, dir: -1 | 1): GameState {
  if (s.phase !== "play") return s;
  const pos = Math.max(0, Math.min(LANES - 1, s.pos + dir));
  return pos === s.pos && s.facing === dir ? s : { ...s, pos, facing: dir };
}

/** Один шаг игры */
export function step(s: GameState, rnd = Math.random): GameState {
  if (s.phase !== "play") return s;
  const events: GameEvent[] = [];
  let { score, coins, lives, level, caughtTotal, broken, caughtAt, uid, sinceSpawn, lastLane, magnetUntil, lastMagnetTick } = s;
  const time = s.time + stepMs(s);
  /** магнит работал в этот шаг: всё падающее тянется к искателю и попадает в чемодан */
  const pulling = s.time < s.magnetUntil;
  const caught = { ...s.caught };
  const known = s.known;
  const falling: Falling[] = [];

  // 1. падающие вещички — на шаг ниже; у земли — в сачок или вдребезги
  for (const f of s.falling) {
    if (f.step < STEPS - 1) {
      // магнит: вещички на лету сдвигаются к искателю — до двух мест за шаг
      const d = s.pos - f.lane;
      const lane = pulling && f.item ? f.lane + Math.sign(d) * Math.min(2, Math.abs(d)) : f.lane;
      falling.push({ ...f, lane, step: f.step + 1 });
      continue;
    }
    if (f.bonus) {
      // бонус: поймал — включился; не поймал — просто пропал, жизнь не теряется
      if (f.lane === s.pos) {
        magnetUntil = time + MAGNET_MS;
        events.push({ t: "bonus", bonus: f.bonus, lane: f.lane });
      }
      continue;
    }
    if (!f.item) continue;
    if (f.lane === s.pos || pulling) {
      const rar = RARITIES[f.item.rarity];
      score += rar.points * level;
      coins += rar.coins;
      caughtTotal++;
      caughtAt = s.tick + 1;
      caught[f.item.id] = (caught[f.item.id] || 0) + 1;
      const first = !known.has(f.item.id);
      known.add(f.item.id);
      events.push({ t: "catch", item: f.item, lane: s.pos, first, magnet: pulling && f.lane !== s.pos });
      if (caughtTotal % PER_LEVEL === 0) {
        level++;
        events.push({ t: "level", level });
      }
    } else {
      lives--;
      broken = { item: f.item, lane: f.lane, tick: s.tick + 1 };
      events.push({ t: "miss", item: f.item, lane: f.lane });
    }
  }

  // 2. облачка: из прошлых выпадают вещички, старые тают
  const clouds: Cloud[] = [];
  for (const c of s.clouds) {
    if (c.item || c.bonus) {
      falling.push({ uid: uid++, item: c.item, bonus: c.bonus, lane: c.lane, step: 0 });
      clouds.push({ ...c, item: null, bonus: null });
    } else if (s.tick + 1 - c.born < 4) clouds.push(c);
  }

  // 3. новое облачко — там, куда искатель успеет дойти к приземлению
  sinceSpawn++;
  const inAir = falling.length + clouds.filter((c) => c.item || c.bonus).length;
  if (lives > 0 && inAir < maxFalling(level) && sinceSpawn >= spawnGap(level)) {
    const reach = REACH * sinceSpawn;
    const options = Array.from({ length: LANES }, (_, i) => i).filter(
      (l) => Math.abs(l - lastLane) <= reach && !clouds.some((c) => c.lane === l) && !falling.some((f) => f.lane === l && f.step < 2),
    );
    if (options.length) {
      const lane = options[Math.floor(rnd() * options.length)];
      // изредка вместо вещички — магнит (не пока он уже работает или летит)
      const magnetBusy = time < magnetUntil || falling.some((f) => f.bonus) || s.tick - lastMagnetTick < MAGNET_COOLDOWN || s.tick < MAGNET_FROM_TICK;
      const bonus: Bonus | null = !magnetBusy && rnd() < MAGNET_CHANCE ? "magnet" : null;
      if (bonus) lastMagnetTick = s.tick;
      clouds.push({ uid: uid++, lane, born: s.tick + 1, item: bonus ? null : rollItem(s.detector, level, rnd), bonus });
      events.push({ t: "spawn", lane });
      lastLane = lane;
      sinceSpawn = 0;
    }
  }

  const over = lives <= 0;
  if (over) events.push({ t: "over" });
  return {
    ...s,
    phase: over ? "over" : "play",
    falling: over ? [] : falling,
    clouds: over ? [] : clouds,
    score,
    coins,
    lives: Math.max(0, lives),
    level,
    caughtTotal,
    caught,
    broken,
    caughtAt,
    time,
    magnetUntil,
    lastMagnetTick,
    tick: s.tick + 1,
    sinceSpawn,
    lastLane,
    uid,
    events,
  };
}
