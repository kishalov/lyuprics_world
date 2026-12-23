/* =====================================================================
   СЕМИК И ЖИВОЙ САД — ЧТО ВЫРАСТЕТ В КЛЕТКЕ
   Зависит только от биома, зерна уровня и клетки, поэтому сад не нужно
   хранить поштучно: после перезагрузки вырастет ровно такой же.
   ===================================================================== */

import type { Biome } from "./config/biomes";
import { SURPRISES, SURPRISE_CHANCE } from "./config/plants";
import { cellHash, pickWeighted } from "./random";

export interface Planting {
  id: string;
  low: boolean;
  /** место в клетках */
  x: number;
  y: number;
  scale: number;
  flip: boolean;
}

const LOW_CHANCE = 0.62;
const TALL_MIN = 0.42;

export function plantCell(b: Biome, seed: number, w: number, h: number, i: number): Planting[] {
  const x = i % w;
  const y = (i / w) | 0;
  const r = (salt: number) => cellHash(seed, i, salt);
  const out: Planting[] = [];
  const put = (id: string, low: boolean, s: number) =>
    out.push({ id, low, x: x + 0.5 + (r(s) - 0.5) * 0.6, y: y + 0.6 + (r(s + 1) - 0.5) * 0.5, scale: 0.85 + r(s + 2) * 0.35, flip: r(s + 3) < 0.5 });

  if (r(1) < LOW_CHANCE) put(pickWeighted(b.low, r(2)), true, 10);
  // высокие растения не лезут друг на друга: растёт то, что «сильнее» соседей
  const force = r(3);
  const beats = (nx: number, ny: number) => nx < 0 || ny < 0 || nx >= w || ny >= h || cellHash(seed, ny * w + nx, 3) < force;
  if (force > TALL_MIN && beats(x - 1, y) && beats(x + 1, y) && beats(x, y - 1) && beats(x, y + 1)) {
    const id = r(4) < SURPRISE_CHANCE ? SURPRISES[Math.floor(r(5) * SURPRISES.length)] : pickWeighted(b.tall, r(5));
    put(id, false, 20);
  }
  return out;
}
