/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — РЕЛЬЕФ
   Бесконечный склон: в целом идёт вниз, по пути холмы и трамплины.
   Высота считается формулой по x, поэтому мир не хранится — любой кусок
   можно получить в любой момент, и он всегда один и тот же для одного seed.
   Координаты: x вправо, y вниз (как на экране), 1 метр = METER пикселей.
   ===================================================================== */

export const METER = 24;

/** простой детерминированный генератор случайных чисел (mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Terrain {
  seed: number;
  /** высота земли (y) в точке x */
  y: (x: number) => number;
  /** наклон dy/dx в точке x (положительный — склон вниз) */
  slope: (x: number) => number;
}

/** Слои волн рельефа: длина волны, высота, фаза. Чем длиннее волна — тем выше холм */
interface Wave {
  len: number;
  amp: number;
  phase: number;
}

export function makeTerrain(seed: number): Terrain {
  const r = rng(seed);
  const waves: Wave[] = [
    { len: 900, amp: 62, phase: r() * 6.28 }, // большие холмы
    { len: 340, amp: 13, phase: r() * 6.28 }, // трамплины
    { len: 130, amp: 3, phase: r() * 6.28 }, // кочки
  ];
  const DOWN = 0.2; // средний уклон: склон всё время идёт вниз
  const modPhase = r() * 6.28;
  // спокойные и бурные участки чередуются: высота холмов плавно «дышит»
  const mod = (x: number) => 0.55 + 0.45 * Math.sin(x / 3100 + modPhase);
  // первые ~40 м — ровный разгон, холмы нарастают постепенно
  const ramp = (x: number) => Math.min(1, Math.max(0, (x - 300) / 900));

  const y = (x: number) => {
    let h = x * DOWN;
    const k = mod(x) * ramp(x);
    for (const w of waves) h += Math.sin((x / w.len) * 6.283 + w.phase) * w.amp * k;
    return h;
  };
  const slope = (x: number) => (y(x + 1) - y(x - 1)) / 2;
  return { seed, y, slope };
}
