/* =====================================================================
   ИГРА «ЛОВИ ВЕЩИЧКИ»: правила. Чистая логика без React и экрана —
   её легко менять и проверять.

   Как в «Ну, погоди!»: искатель стоит посередине и подставляет чемодан
   к одному из четырёх облачков — два ниже по краям, два выше ближе к
   середине. Из облачков падают вещички, шагами, как в электронных играх.
   На последнем шаге чемодан должен быть у этого облачка — тогда вещичка
   поймана. Не успел — разбилась, минус жизнь.
   Чем дальше, тем быстрее шаги, чаще вещички и выше шанс редких.
   ===================================================================== */

import { ITEMS, RARITIES, type Detector, type GameItem, type Rarity } from "./items";

/** 0 — слева сверху, 1 — слева снизу, 2 — справа сверху, 3 — справа снизу */
export type Spot = 0 | 1 | 2 | 3;
export const SPOTS: Spot[] = [0, 1, 2, 3];
export const isLeft = (s: Spot) => s === 0 || s === 1;
export const isUp = (s: Spot) => s === 0 || s === 2;
/** сколько шагов летит вещичка от облачка до чемодана */
export const STEPS = 5;
export const LIVES = 3;
/** сколько поймать, чтобы перейти на следующий уровень */
export const PER_LEVEL = 8;

/* ---------- бонусы ---------- */
export type Bonus = "magnet";
/** магнит: сколько длится, мс — зависит от скорости игры.
    В начале, когда вещички падают медленно, — MAGNET_MAX_MS, на самой высокой скорости — MAGNET_MIN_MS, между ними — плавно. */
export const MAGNET_MAX_MS = 10000;
export const MAGNET_MIN_MS = 3000;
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
  /** из какого облачка и к какому месту чемодана летит */
  spot: Spot;
  /** 0 … STEPS-1 — где на пути */
  step: number;
  /** магнит перетянул её к другому месту — для плавного полёта на экране */
  pulled?: boolean;
}

export type GameEvent =
  | { t: "spawn"; spot: Spot }
  | { t: "catch"; item: GameItem; spot: Spot; first: boolean; magnet: boolean }
  | { t: "bonus"; bonus: Bonus; spot: Spot }
  | { t: "miss"; item: GameItem; spot: Spot }
  | { t: "level"; level: number }
  | { t: "over" };

export interface GameState {
  phase: "play" | "over";
  /** куда поднят чемодан */
  pos: Spot;
  falling: Falling[];
  score: number;
  coins: number;
  lives: number;
  level: number;
  caughtTotal: number;
  /** пойманное за эту игру: id → сколько */
  caught: Record<string, number>;
  /** что разбилось последним — для картинки на экране */
  broken: { item: GameItem; spot: Spot; tick: number } | null;
  /** когда последний раз поймал — для радостной позы */
  caughtAt: number;
  /** когда из какого облачка последний раз что-то выпало — облачко «пыхает» */
  puffAt: Record<Spot, number>;
  /** игровое время, мс (на паузе не идёт) */
  time: number;
  /** до какого момента игрового времени работает магнит */
  magnetUntil: number;
  /** на сколько включён последний пойманный магнит, мс — для полоски */
  magnetFor: number;
  /** шаг, когда последний раз выпал магнит */
  lastMagnetTick: number;
  tick: number;
  sinceSpawn: number;
  lastSpot: Spot | -1;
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
    falling: [],
    score: 0,
    coins: 0,
    lives: LIVES,
    level: 1,
    caughtTotal: 0,
    caught: {},
    broken: null,
    caughtAt: -9,
    puffAt: { 0: -9, 1: -9, 2: -9, 3: -9 },
    time: 0,
    magnetUntil: 0,
    magnetFor: 0,
    lastMagnetTick: -99,
    tick: 0,
    sinceSpawn: 99,
    lastSpot: -1,
    uid: 1,
    detector,
    known: new Set(known),
    events: [],
  };
}

/** Длительность шага, мс: с 650 до 210 */
const STEP_SLOW = 650; // шаг на 1-м уровне, мс
const STEP_FAST = 210; // самый быстрый шаг, мс
export const stepMs = (s: GameState) => Math.max(STEP_FAST, STEP_SLOW - (s.level - 1) * 42);
/** Сколько будет работать магнит, если поймать его сейчас, мс (округлено до полсекунды) */
export const magnetDuration = (s: GameState) => {
  const k = (stepMs(s) - STEP_FAST) / (STEP_SLOW - STEP_FAST); // 1 — медленно, 0 — быстрее некуда
  return Math.round((MAGNET_MIN_MS + k * (MAGNET_MAX_MS - MAGNET_MIN_MS)) / 500) * 500;
};
/** Сколько вещичек сразу может лететь */
const maxFalling = (level: number) => Math.min(4, 1 + Math.floor((level + 1) / 2));
/** Через сколько шагов появляется новая */
const spawnGap = (level: number) => Math.max(2, 4 - Math.floor(level / 3));

/** Базовые шансы редкостей; с уровнем редкие становятся чаще */
const BASE: Record<Rarity, number> = { 1: 60, 2: 28, 3: 11, 4: 4, 5: 1.2 };
export function rarityWeights(detector: Detector, level: number): Record<Rarity, number> {
  const w = {} as Record<Rarity, number>;
  for (const r of [1, 2, 3, 4, 5] as Rarity[]) {
    if (r > detector.maxRarity) w[r] = 0;
    // самые редкие для этого детектора — чуть чаще, чтобы покупка ощущалась;
    // редкости ниже потолка — чаще настолько, насколько указано в boost детектора
    else
      w[r] =
        BASE[r] *
        (1 + (Math.min(level, 12) - 1) * 0.12 * (r - 1)) *
        (r === detector.maxRarity && r > 1 ? 1.6 : 1) *
        (detector.boost?.[r] ?? 1);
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
export const magnetLeft = (s: GameState) => Math.max(0, Math.min(1, (s.magnetUntil - s.time) / (s.magnetFor || MAGNET_MIN_MS)));

/** Поднять чемодан к облачку */
export function move(s: GameState, pos: Spot): GameState {
  if (s.phase !== "play" || s.pos === pos) return s;
  return { ...s, pos };
}

/** Один шаг игры */
export function step(s: GameState, rnd = Math.random): GameState {
  if (s.phase !== "play") return s;
  const events: GameEvent[] = [];
  let { score, coins, lives, level, caughtTotal, broken, caughtAt, uid, sinceSpawn, lastSpot, magnetUntil, magnetFor, lastMagnetTick } = s;
  const time = s.time + stepMs(s);
  /** магнит работал в этот шаг: всё летящее тянется к чемодану */
  const pulling = s.time < s.magnetUntil;
  const caught = { ...s.caught };
  const puffAt = { ...s.puffAt };
  const known = s.known;
  const falling: Falling[] = [];

  // 1. летящее — на шаг дальше; у чемодана — поймано или вдребезги
  for (const f of s.falling) {
    if (f.step < STEPS - 1) {
      // магнит: вещички на лету сворачивают к чемодану
      const redirect = pulling && f.item && f.spot !== s.pos;
      falling.push({ ...f, spot: redirect ? s.pos : f.spot, step: f.step + 1, pulled: f.pulled || !!redirect });
      continue;
    }
    if (f.bonus) {
      // бонус: поймал — включился; не поймал — просто пропал, жизнь не теряется
      if (f.spot === s.pos) {
        magnetFor = magnetDuration(s);
        magnetUntil = time + magnetFor;
        events.push({ t: "bonus", bonus: f.bonus, spot: f.spot });
      }
      continue;
    }
    if (!f.item) continue;
    if (f.spot === s.pos || pulling) {
      const rar = RARITIES[f.item.rarity];
      score += rar.points * level;
      coins += rar.coins;
      caughtTotal++;
      caughtAt = s.tick + 1;
      caught[f.item.id] = (caught[f.item.id] || 0) + 1;
      const first = !known.has(f.item.id);
      known.add(f.item.id);
      events.push({ t: "catch", item: f.item, spot: s.pos, first, magnet: pulling && f.spot !== s.pos });
      if (caughtTotal % PER_LEVEL === 0) {
        level++;
        events.push({ t: "level", level });
      }
    } else {
      lives--;
      broken = { item: f.item, spot: f.spot, tick: s.tick + 1 };
      events.push({ t: "miss", item: f.item, spot: f.spot });
    }
  }

  // 2. новая вещичка — из свободного облачка, по возможности не того же, что в прошлый раз
  sinceSpawn++;
  if (lives > 0 && falling.length < maxFalling(level) && sinceSpawn >= spawnGap(level)) {
    const free = SPOTS.filter((c) => !falling.some((f) => f.spot === c && f.step < 2));
    const options = free.length > 1 ? free.filter((c) => c !== lastSpot) : free;
    if (options.length) {
      const spot = options[Math.floor(rnd() * options.length)];
      // изредка вместо вещички — магнит (не пока он уже работает или летит)
      const magnetBusy = time < magnetUntil || falling.some((f) => f.bonus) || s.tick - lastMagnetTick < MAGNET_COOLDOWN || s.tick < MAGNET_FROM_TICK;
      const bonus: Bonus | null = !magnetBusy && rnd() < MAGNET_CHANCE ? "magnet" : null;
      if (bonus) lastMagnetTick = s.tick;
      falling.push({ uid: uid++, item: bonus ? null : rollItem(s.detector, level, rnd), bonus, spot, step: 0 });
      puffAt[spot] = s.tick + 1;
      events.push({ t: "spawn", spot });
      lastSpot = spot;
      sinceSpawn = 0;
    }
  }

  const over = lives <= 0;
  if (over) events.push({ t: "over" });
  return {
    ...s,
    phase: over ? "over" : "play",
    falling: over ? [] : falling,
    score,
    coins,
    lives: Math.max(0, lives),
    level,
    caughtTotal,
    caught,
    broken,
    caughtAt,
    puffAt,
    time,
    magnetUntil,
    magnetFor,
    lastMagnetTick,
    tick: s.tick + 1,
    sinceSpawn,
    lastSpot,
    uid,
    events,
  };
}
