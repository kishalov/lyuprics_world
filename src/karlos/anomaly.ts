/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — МИНИ-ИГРА С ДЕТЕКТОРОМ
   На экране детектора мечется точка — вещичка. Её надо подвести к
   перекрестию и продержать там, пока не заполнится кольцо. Точка всё
   время уплывает сама; не успел до закрытия аномалии — хлопок.
   Лёгкость зависит от детектора (detectors.ts), трудность — от аномалии.
   Только правила, без рисования: экран — AnomalyGame.tsx.
   Координаты: центр экрана (0,0), край — расстояние 1.
   ===================================================================== */

import type { KarlosDetector } from "./detectors";

export type Tier = 1 | 2 | 3;

export interface Hunt {
  x: number;
  y: number;
  /** куда точка плывёт сама и куда поворачивает */
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  /** секунд до следующего поворота */
  turn: number;
  /** 0…1: насколько поймана */
  lock: number;
  inside: boolean;
  /** секунд до закрытия аномалии */
  time: number;
  end: null | "won" | "burst";
}

/** speed — скорость точки (экранов в секунду), dash — шанс рывка на повороте, time — секунд на всё */
export const TUNE: Record<Tier, { speed: number; dash: number; time: number }> = {
  1: { speed: 0.5, dash: 0.05, time: 16 },
  2: { speed: 0.64, dash: 0.12, time: 16 },
  3: { speed: 0.8, dash: 0.2, time: 16 },
};
const DASH = 2.1;
const EDGE = 0.9;
/** за сколько секунд вне перекрестия кольцо опустеет целиком */
const LEAK = 5;

export function newHunt(tier: Tier, random: () => number = Math.random): Hunt {
  const a = random() * Math.PI * 2;
  return { x: Math.cos(a) * 0.72, y: Math.sin(a) * 0.72, vx: 0, vy: 0, tx: 0, ty: 0, turn: 0, lock: 0, inside: false, time: TUNE[tier].time, end: null };
}

/** dx, dy — насколько игрок сдвинул точку за этот кадр */
export function stepHunt(h: Hunt, tier: Tier, d: KarlosDetector, dt: number, dx: number, dy: number, random: () => number = Math.random): Hunt {
  if (h.end) return h;
  const t = TUNE[tier];
  let { x, y, vx, vy, tx, ty, turn, lock, time } = h;
  turn -= dt;
  if (turn <= 0) {
    // точка охотнее убегает от центра, чем плывёт к нему
    const a = Math.atan2(y, x) + (random() - 0.5) * Math.PI * 1.5;
    const dash = random() < t.dash;
    const v = t.speed * d.calm * (dash ? DASH : 0.65 + random() * 0.55);
    tx = Math.cos(a) * v;
    ty = Math.sin(a) * v;
    turn = dash ? 0.3 : 0.45 + random() * 0.8;
  }
  const k = Math.min(1, dt * 7);
  vx += (tx - vx) * k;
  vy += (ty - vy) * k;
  x += vx * dt + dx;
  y += vy * dt + dy;
  const far = Math.hypot(x, y);
  if (far > EDGE) {
    x *= EDGE / far;
    y *= EDGE / far;
    turn = Math.min(turn, 0.25);
  }
  const inside = Math.hypot(x, y) <= d.zone;
  lock = Math.max(0, Math.min(1, lock + (inside ? dt / d.hold : -dt / LEAK)));
  time = Math.max(0, time - dt);
  return { x, y, vx, vy, tx, ty, turn, lock, inside, time, end: lock >= 1 ? "won" : time <= 0 ? "burst" : null };
}
