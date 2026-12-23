/* =====================================================================
   СЕМИК И ЖИВОЙ САД — ПОВАДКИ СУЩЕСТВ
   Дикие живут на пустой земле, приручённые — только в саду.
   Новый вид = новая функция в BEHAVIOR.
   ===================================================================== */

import { getCreature, type CreatureKind } from "./config/creatures";
import type { GameState } from "./engine";
import { GARDEN, at, inside } from "./grid";
import { nextRandom } from "./random";

export type CreatureMode = "walk" | "rest" | "crouch" | "jump" | "under" | "up" | "gather" | "rain";

export interface Creature {
  id: string;
  kind: CreatureKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tamed: boolean;
  mode: CreatureMode;
  /** сколько секунд ещё длится mode */
  t: number;
  /** сколько всего длится mode */
  full: number;
  /** прыжок: откуда и куда */
  jump?: { x0: number; y0: number; x1: number; y1: number };
  /** куда смотрит: 1 — вправо, -1 — влево */
  face: 1 | -1;
}

export const TUNE = {
  speed: { snail: 1, puff: 1.7, hopper: 0, mole: 1.7, cloud: 0.8 } as Record<CreatureKind, number>,
  tamedSpeed: 0.6,
  radius: 0.32,
  hop: { rest: [0.9, 1.7], crouch: 0.55, air: 0.6, far: 2.8 },
  mole: { under: [4, 7], up: 1.7 },
  cloud: { drift: [5, 8], gather: 1.5, rain: 4.5, radius: 2.4 },
} as const;

const between = (s: GameState, r: readonly [number, number] | readonly number[]) => r[0] + nextRandom(s) * (r[1] - r[0]);
const setMode = (c: Creature, mode: CreatureMode, t: number) => {
  c.mode = mode;
  c.t = c.full = t;
};

export function aim(s: GameState, c: Creature, angle = nextRandom(s) * Math.PI * 2) {
  const v = TUNE.speed[c.kind] * (getCreature(c.id).speed || 1) * s.level.pace * (c.tamed ? TUNE.tamedSpeed : 1);
  c.vx = Math.cos(angle) * v;
  c.vy = Math.sin(angle) * v;
}

/** можно ли существу быть в этой точке */
function allowed(s: GameState, c: Creature, x: number, y: number) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (!inside(s.grid, cx, cy)) return false;
  if (c.kind === "cloud") return true;
  return (s.grid.cells[at(s.grid, cx, cy)] === GARDEN) === c.tamed;
}

/** скользит и мягко отскакивает от границ; true — если повернул */
function glide(s: GameState, c: Creature, vx: number, vy: number, dt: number) {
  const r = TUNE.radius;
  let hit = false;
  if (allowed(s, c, c.x + vx * dt + Math.sign(vx) * r, c.y)) c.x += vx * dt;
  else if (allowed(s, c, c.x - Math.sign(vx) * r, c.y)) {
    c.vx = -c.vx;
    hit = true;
  }
  if (allowed(s, c, c.x, c.y + vy * dt + Math.sign(vy) * r)) c.y += vy * dt;
  else if (allowed(s, c, c.x, c.y - Math.sign(vy) * r)) {
    c.vy = -c.vy;
    hit = true;
  }
  if (hit) aim(s, c, Math.atan2(c.vy, c.vx) + (nextRandom(s) - 0.5) * 0.5);
  if (Math.abs(c.vx) > 0.15) c.face = c.vx > 0 ? 1 : -1;
  return hit;
}

/** приручённые гуляют, отдыхают и возятся с растениями */
function stroll(s: GameState, c: Creature, dt: number) {
  if (c.mode === "walk") glide(s, c, c.vx, c.vy, dt);
  if (c.t > 0) return;
  if (c.mode === "walk") {
    setMode(c, "rest", between(s, [1.4, 3]));
    s.events.push({ t: "play", x: c.x, y: c.y });
  } else {
    setMode(c, "walk", between(s, [2, 5]));
    aim(s, c);
  }
}

const BEHAVIOR: Record<CreatureKind, (s: GameState, c: Creature, dt: number) => void> = {
  snail(s, c, dt) {
    if (c.tamed) return stroll(s, c, dt);
    glide(s, c, c.vx, c.vy, dt);
  },

  puff(s, c, dt) {
    const k = c.tamed ? 0.25 : 1;
    if (c.tamed) stroll(s, c, dt);
    else if (c.t <= 0) {
      aim(s, c);
      setMode(c, "walk", between(s, [1.8, 3.6]));
    }
    glide(s, c, (c.tamed ? 0 : c.vx) + s.wind.x * k, (c.tamed ? 0 : c.vy) + s.wind.y * k, dt);
  },

  hopper(s, c) {
    if (c.mode === "jump" && c.jump) {
      const p = Math.min(1, 1 - c.t / c.full);
      c.x = c.jump.x0 + (c.jump.x1 - c.jump.x0) * p;
      c.y = c.jump.y0 + (c.jump.y1 - c.jump.y0) * p;
    }
    if (c.t > 0) return;
    if (c.mode === "jump") {
      c.jump = undefined;
      setMode(c, "rest", between(s, TUNE.hop.rest) * (c.tamed ? 1.8 : 1 / s.level.pace));
      s.events.push({ t: "land", x: c.x, y: c.y, tamed: c.tamed });
      if (c.tamed && nextRandom(s) < 0.3) s.events.push({ t: "play", x: c.x, y: c.y });
    } else if (c.mode === "crouch") {
      // ищем, куда прыгнуть: только на свою территорию
      const far = TUNE.hop.far * (c.tamed ? 0.6 : 1);
      for (let k = 0; k < 14; k++) {
        const a = nextRandom(s) * Math.PI * 2;
        const d = far * (0.5 + nextRandom(s) * 0.5) * (k < 8 ? 1 : 0.5);
        const x1 = c.x + Math.cos(a) * d;
        const y1 = c.y + Math.sin(a) * d;
        if (!allowed(s, c, x1, y1)) continue;
        c.jump = { x0: c.x, y0: c.y, x1, y1 };
        c.face = x1 >= c.x ? 1 : -1;
        return setMode(c, "jump", TUNE.hop.air);
      }
      setMode(c, "rest", 0.8);
    } else setMode(c, "crouch", TUNE.hop.crouch);
  },

  mole(s, c, dt) {
    if (c.tamed) return stroll(s, c, dt);
    if (c.mode === "under") glide(s, c, c.vx, c.vy, dt);
    if (c.t > 0) return;
    if (c.mode === "under") setMode(c, "up", TUNE.mole.up);
    else {
      setMode(c, "under", between(s, TUNE.mole.under));
      aim(s, c);
    }
  },

  cloud(s, c, dt) {
    const k = c.mode === "walk" ? 1 : 0.15;
    glide(s, c, c.vx * k, c.vy * k, dt);
    if (c.t > 0) return;
    if (c.mode === "walk") setMode(c, "gather", TUNE.cloud.gather);
    else if (c.mode === "gather") {
      setMode(c, "rain", TUNE.cloud.rain);
      s.events.push({ t: "rain", x: c.x, y: c.y, tamed: c.tamed });
    } else {
      setMode(c, "walk", between(s, TUNE.cloud.drift));
      aim(s, c);
    }
  },
};

export function newCreature(s: GameState, id: string, x: number, y: number): Creature {
  const kind = getCreature(id).kind;
  const c: Creature = { id, kind, x, y, vx: 0, vy: 0, tamed: false, mode: "walk", t: 1 + nextRandom(s) * 2, full: 3, face: 1 };
  if (kind === "mole") c.mode = "under";
  if (kind === "hopper") c.mode = "rest";
  // не строго вдоль осей — так путь интереснее
  aim(s, c, (Math.floor(nextRandom(s) * 4) + 0.25 + nextRandom(s) * 0.5) * (Math.PI / 2));
  return c;
}

export function stepCreature(s: GameState, c: Creature, dt: number) {
  c.t -= dt;
  BEHAVIOR[c.kind](s, c, dt);
}

export function tame(s: GameState, c: Creature) {
  c.tamed = true;
  if (c.kind !== "hopper" && c.kind !== "cloud") setMode(c, "rest", 1.6);
  else if (c.kind === "hopper" && c.mode !== "jump") setMode(c, "rest", 1.6);
  aim(s, c);
  s.events.push({ t: "tame", id: c.id, x: c.x, y: c.y });
}

/** может ли существо сейчас задеть ростки: тучка летит высоко, попрыгунчик — в воздухе */
export const touchesGround = (c: Creature) => !c.tamed && c.kind !== "cloud" && c.mode !== "jump";

/** идёт ли в клетке сильный дождь (мешает сажать) */
export const isRaining = (s: GameState, x: number, y: number) =>
  s.creatures.some((c) => c.kind === "cloud" && !c.tamed && c.mode === "rain" && Math.hypot(c.x - x - 0.5, (c.y - y - 0.5) * 1.25) < TUNE.cloud.radius);
