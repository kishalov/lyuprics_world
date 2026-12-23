/* =====================================================================
   СЕМИК И ЖИВОЙ САД — ЯДРО ИГРЫ
   Состояние и правила без React, рисования и звука: step() двигает мир,
   а всё заметное складывает в events — их разбирают экран и звук.
   ===================================================================== */

import { getBiome, type Biome } from "./config/biomes";
import { getLevel, type Level } from "./config/levels";
import { getCreature } from "./config/creatures";
import { isRaining, newCreature, stepCreature, tame, touchesGround, type Creature } from "./creatures";
import { EMPTY, GARDEN, TRAIL, at, enclosed, inside, newGrid, type Grid } from "./grid";
import { nextRandom } from "./random";

export const DT = 1 / 60;

export type Dir = "up" | "down" | "left" | "right";
export const DIRS: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** Что хочет игрок: dir — держит направление, tap — короткое нажатие (один шаг) */
export interface Input {
  dir: Dir | null;
  tap: Dir | null;
}

export const WALK = {
  /** клеток в секунду: по пустой земле и по саду */
  speed: 6.2,
  gardenSpeed: 8,
  /** под дождём медленнее */
  rainSlow: 0.45,
  /** сколько секунд Семик возвращается в сад, если ростки пропали */
  back: 0.6,
};

export type GameEvent =
  | { t: "sprout"; cell: number; n: number }
  | { t: "rewind"; cell: number }
  | { t: "bloom"; cells: number[]; x: number; y: number }
  | { t: "tame"; id: string; x: number; y: number }
  | { t: "wilt"; cells: number[]; by: string }
  | { t: "wet"; x: number; y: number }
  | { t: "land"; x: number; y: number; tamed: boolean }
  | { t: "rain"; x: number; y: number; tamed: boolean }
  | { t: "gust" }
  | { t: "play"; x: number; y: number }
  | { t: "win"; percent: number };

export interface Semik {
  /** клетка, из которой идёт, и куда */
  x: number;
  y: number;
  tx: number;
  ty: number;
  /** 0…1 — сколько прошёл до соседней клетки */
  p: number;
  moving: boolean;
  entered: boolean;
  dir: Dir;
  /** последняя безопасная клетка сада */
  safe: number;
  /** возвращается в сад: сколько секунд осталось */
  back: number;
  backX: number;
  backY: number;
}

export interface GameState {
  level: Level;
  biome: Biome;
  seed: number;
  rnd: number;
  grid: Grid;
  semik: Semik;
  trail: number[];
  creatures: Creature[];
  wind: { x: number; y: number; gust: number; next: number; angle: number };
  time: number;
  planted: number;
  /** уровень пройден; percent — сколько было озеленено в этот момент */
  won: boolean;
  wonPercent: number;
  events: GameEvent[];
  wetAt: number;
}

export const percent = (s: GameState) => s.planted / s.grid.cells.length;
/** процент для показа: 90 появляется, только когда уровень действительно пройден */
export const shownPercent = (s: GameState) => (s.won ? s.wonPercent : Math.floor(percent(s) * 100));
export const tamedCount = (s: GameState) => s.creatures.filter((c) => c.tamed).length;

/** Где Семик сейчас (в клетках, центр) */
export function semikPos(s: GameState) {
  const m = s.semik;
  if (m.back > 0) {
    const k = 1 - m.back / WALK.back;
    const e = k * k * (3 - 2 * k);
    return { x: m.backX + (m.x + 0.5 - m.backX) * e, y: m.backY + (m.y + 0.5 - m.backY) * e, lift: Math.sin(k * Math.PI) };
  }
  return { x: m.x + 0.5 + (m.tx - m.x) * m.p, y: m.y + 0.5 + (m.ty - m.y) * m.p, lift: 0 };
}

const START = { w: 5, h: 4 };
const SPAWN_GAP = 6;

function blank(level: Level, seed: number, w: number, h: number): GameState {
  return {
    level,
    biome: getBiome(level.biome),
    seed,
    rnd: seed,
    grid: newGrid(w, h),
    semik: { x: 0, y: 0, tx: 0, ty: 0, p: 0, moving: false, entered: true, dir: "down", safe: 0, back: 0, backX: 0, backY: 0 },
    trail: [],
    creatures: [],
    wind: { x: 0, y: 0, gust: 0, next: 5, angle: 0 },
    time: 0,
    planted: 0,
    won: false,
    wonPercent: 0,
    events: [],
    wetAt: -9,
  };
}

function placeSemik(s: GameState, cell: number) {
  const x = cell % s.grid.w;
  const y = (cell / s.grid.w) | 0;
  Object.assign(s.semik, { x, y, tx: x, ty: y, p: 0, moving: false, entered: true, safe: cell, back: 0 });
}

const recount = (s: GameState) => {
  s.planted = s.grid.cells.reduce((n, c) => n + (c === GARDEN ? 1 : 0), 0);
};

export function newGame(levelId: string, opt: { seed?: number; portrait?: boolean } = {}): GameState {
  const level = getLevel(levelId);
  const seed = opt.seed ?? (Math.random() * 2 ** 31) | 0;
  const { w, h } = opt.portrait ? { w: level.size.h, h: level.size.w } : level.size;
  const s = blank(level, seed, w, h);

  // первый кусочек сада — внизу посередине
  const x0 = Math.round((w - START.w) / 2);
  const y0 = h - START.h - 2;
  for (let y = y0; y < y0 + START.h; y++) for (let x = x0; x < x0 + START.w; x++) s.grid.cells[at(s.grid, x, y)] = GARDEN;
  recount(s);
  const cx = x0 + (START.w >> 1);
  const cy = y0 + (START.h >> 1);
  placeSemik(s, at(s.grid, cx, cy));

  for (const [id, n] of Object.entries(level.creatures))
    for (let k = 0; k < n; k++) {
      let x = 0;
      let y = 0;
      // подальше от сада и друг от друга
      for (let tries = 0; tries < 60; tries++) {
        x = 1.5 + nextRandom(s) * (w - 3);
        y = 1.5 + nextRandom(s) * (h - 3);
        if (Math.hypot(x - cx, y - cy) > SPAWN_GAP && s.creatures.every((c) => Math.hypot(c.x - x, c.y - y) > 4 - tries / 20)) break;
      }
      s.creatures.push(newCreature(s, id, x, y));
    }
  return s;
}

/* ---------- Семик ---------- */

function closeContour(s: GameState) {
  const m = s.semik;
  const cells = [...s.trail];
  for (const c of cells) s.grid.cells[c] = GARDEN;
  s.trail = [];
  const more = enclosed(s.grid);
  for (const c of more) s.grid.cells[c] = GARDEN;
  cells.push(...more);
  s.planted += cells.length;
  s.events.push({ t: "bloom", cells, x: m.tx, y: m.ty });

  // кто оказался внутри — становится другом
  const fresh = new Set(cells);
  for (const c of s.creatures) if (!c.tamed && fresh.has(at(s.grid, Math.floor(c.x), Math.floor(c.y)))) tame(s, c);
  if (percent(s) >= s.level.goal - 1e-9) win(s);
}

/** Поляна почти вся в цвету — остаток дорастает сам, последние жители приходят в сад */
function win(s: GameState) {
  if (s.won) return;
  s.wonPercent = Math.floor(percent(s) * 100 + 1e-6);
  s.won = true;
  const rest: number[] = [];
  s.grid.cells.forEach((c, i) => {
    if (c !== GARDEN) rest.push(i);
  });
  for (const i of rest) s.grid.cells[i] = GARDEN;
  s.planted = s.grid.cells.length;
  if (rest.length) s.events.push({ t: "bloom", cells: rest, x: s.semik.tx, y: s.semik.ty });
  for (const c of s.creatures) if (!c.tamed) tame(s, c);
  s.events.push({ t: "win", percent: s.wonPercent });
}

/** Ростки пропали: сад цел, Семик прыгает обратно на последнее безопасное место */
function wilt(s: GameState, by: string) {
  const p = semikPos(s);
  const cells = s.trail;
  for (const c of cells) s.grid.cells[c] = EMPTY;
  s.trail = [];
  const safe = s.semik.safe;
  placeSemik(s, safe);
  Object.assign(s.semik, { back: WALK.back, backX: p.x, backY: p.y });
  s.events.push({ t: "wilt", cells, by });
}

function enter(s: GameState) {
  const m = s.semik;
  const cell = at(s.grid, m.tx, m.ty);
  const what = s.grid.cells[cell];
  m.entered = true;
  if (what === GARDEN) {
    if (s.trail.length) closeContour(s);
    m.safe = cell;
  } else if (what === EMPTY) {
    s.grid.cells[cell] = TRAIL;
    s.trail.push(cell);
    s.events.push({ t: "sprout", cell, n: s.trail.length });
  } else if (cell === s.trail[s.trail.length - 2]) {
    // шаг назад по своей дорожке — просто сматываем её
    const last = s.trail.pop()!;
    s.grid.cells[last] = EMPTY;
    s.events.push({ t: "rewind", cell: last });
  } else {
    // пересёк собственную дорожку — это тоже замкнутый контур
    closeContour(s);
    m.safe = cell;
  }
}

function tryMove(s: GameState, d: Dir) {
  const m = s.semik;
  m.dir = d;
  const x = m.x + DIRS[d][0];
  const y = m.y + DIRS[d][1];
  if (!inside(s.grid, x, y)) return false;
  if (s.grid.cells[at(s.grid, x, y)] === EMPTY && isRaining(s, x, y) && !isRaining(s, m.x, m.y)) {
    if (s.time - s.wetAt > 0.6) {
      s.wetAt = s.time;
      s.events.push({ t: "wet", x: x + 0.5, y: y + 0.5 });
    }
    return false;
  }
  m.tx = x;
  m.ty = y;
  m.moving = true;
  m.entered = false;
  return true;
}

function stepSemik(s: GameState, input: Input, dt: number) {
  const m = s.semik;
  if (m.back > 0) {
    m.back = Math.max(0, m.back - dt);
    input.tap = null;
    return;
  }
  const want = () => {
    const d = input.tap || input.dir;
    input.tap = null;
    return d;
  };
  if (!m.moving) {
    const d = want();
    if (!d || !tryMove(s, d)) return;
  }
  const cell = s.grid.cells[at(s.grid, m.x, m.y)];
  let v = cell === GARDEN ? WALK.gardenSpeed : WALK.speed;
  if (cell !== GARDEN && isRaining(s, m.x, m.y)) v *= WALK.rainSlow;
  m.p += v * dt;
  if (!m.entered && m.p >= 0.5) enter(s);
  if (m.p >= 1) {
    const over = m.p - 1;
    m.x = m.tx;
    m.y = m.ty;
    m.p = 0;
    m.moving = false;
    const d = want();
    if (d && tryMove(s, d)) m.p = over;
  }
}

/* ---------- ветер ---------- */

function stepWind(s: GameState, dt: number) {
  const g = s.biome.gusts;
  const w = s.wind;
  if (!g) return;
  w.next -= dt;
  if (w.next <= 0 && w.gust <= 0) {
    w.gust = g.last;
    w.next = g.every * (0.7 + nextRandom(s) * 0.6) + g.last;
    // дует в основном вбок
    w.angle = (nextRandom(s) < 0.5 ? 0 : Math.PI) + (nextRandom(s) - 0.5) * 1.1;
    s.events.push({ t: "gust" });
  }
  w.gust = Math.max(0, w.gust - dt);
  const k = w.gust > 0 ? Math.sin((w.gust / g.last) * Math.PI) * g.power : 0;
  w.x = Math.cos(w.angle) * k;
  w.y = Math.sin(w.angle) * k;
}

/* ---------- шаг мира ---------- */

export function step(s: GameState, input: Input, dt = DT) {
  s.time += dt;
  stepWind(s, dt);
  stepSemik(s, input, dt);
  for (const c of s.creatures) {
    stepCreature(s, c, dt);
    if (!touchesGround(c)) continue;
    const cell = at(s.grid, Math.floor(c.x), Math.floor(c.y));
    if (s.grid.cells[cell] === TRAIL) wilt(s, c.id);
    else if (s.grid.cells[cell] === GARDEN) tame(s, c); // приземлился в уже выросший сад
  }
}

/* ---------- снимок для сохранения ---------- */

export interface Snapshot {
  level: string;
  seed: number;
  w: number;
  h: number;
  /** клетки сада по 4 в шестнадцатеричной цифре */
  garden: string;
  safe: number;
  creatures: [id: string, x: number, y: number, tamed: 0 | 1][];
  won?: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Незавершённая дорожка не сохраняется: Семик проснётся в саду */
export function snapshot(s: GameState): Snapshot {
  let garden = "";
  const c = s.grid.cells;
  for (let i = 0; i < c.length; i += 4) {
    let n = 0;
    for (let k = 0; k < 4; k++) if (c[i + k] === GARDEN) n |= 1 << k;
    garden += n.toString(16);
  }
  return {
    level: s.level.id,
    seed: s.seed,
    w: s.grid.w,
    h: s.grid.h,
    garden,
    safe: s.semik.safe,
    creatures: s.creatures.map((k) => [k.id, round(k.x), round(k.y), k.tamed ? 1 : 0]),
    ...(s.won ? { won: s.wonPercent } : {}),
  };
}

export function restore(d: Snapshot): GameState | null {
  const level = getLevel(d.level);
  const n = d.w * d.h;
  if (level.id !== d.level || !(n > 0 && n < 10000) || d.garden?.length !== Math.ceil(n / 4)) return null;
  const s = blank(level, d.seed | 0, d.w, d.h);
  for (let i = 0; i < n; i++) if (parseInt(d.garden[i >> 2], 16) & (1 << (i & 3))) s.grid.cells[i] = GARDEN;
  recount(s);
  if (!s.planted) return null;
  placeSemik(s, s.grid.cells[d.safe] === GARDEN ? d.safe : s.grid.cells.indexOf(GARDEN));
  s.rnd = (d.seed + s.planted * 7919) | 0;
  for (const [id, x, y, tamed] of d.creatures || []) {
    if (getCreature(id).id !== id || !inside(s.grid, Math.floor(x), Math.floor(y))) continue;
    const c = newCreature(s, id, x, y);
    if (tamed) {
      c.tamed = true;
      c.mode = c.kind === "hopper" ? "rest" : "walk";
    }
    s.creatures.push(c);
  }
  if (d.won) {
    s.won = true;
    s.wonPercent = d.won;
  }
  return s;
}
