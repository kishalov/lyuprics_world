/** Случайность с зерном: одно и то же зерно — один и тот же сад */
export const nextRandom = (s: { rnd: number }) => {
  s.rnd = (s.rnd + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rnd ^ (s.rnd >>> 15), 1 | s.rnd);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Число 0…1 для клетки: не зависит от порядка вызовов */
export const cellHash = (seed: number, i: number, salt = 0) => {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35) ^ Math.imul(salt + 7, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

export function pickWeighted(table: Record<string, number | undefined>, r: number): string {
  const list = Object.entries(table) as [string, number][];
  let k = r * list.reduce((n, [, w]) => n + w, 0);
  for (const [id, w] of list) if ((k -= w) < 0) return id;
  return list[list.length - 1][0];
}
