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

/** Крутой спуск: участок, где склон надолго уходит вниз гораздо круче обычного */
export interface Steep {
  start: number;
  len: number;
  /** на сколько ниже окажется земля в конце спуска, px */
  depth: number;
}

/** Впадина: чаша между холмами, которую заполняет мёд */
export interface Basin {
  start: number;
  len: number;
  depth: number;
}

export interface Terrain {
  seed: number;
  /** впадина, если x попадает в неё (с запасом margin по краям) */
  basinAt: (x: number, margin?: number) => Basin | null;
  /** крутой спуск в точке x, если он там есть */
  steepAt: (x: number) => Steep | null;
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

/** настройки крутых спусков */
export const STEEP = {
  /** доля участков (по 4200 px ≈ 175 м), где есть спуск */
  chance: 0.4,
  lenMin: 900,
  lenMax: 1700,
  /** насколько круче обычного склона в самом крутом месте (уклон, dy/dx) */
  slopeMin: 0.55,
  slopeMax: 0.8,
};

/** настройки впадин под медовые озёра */
export const BASIN = {
  /** участок, на котором может быть одна впадина, px (≈ 120 м) */
  cell: 2900,
  chance: 0.6,
  lenMin: 800,
  lenMax: 1300,
  depthMin: 170,
  depthMax: 250,
};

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

  /* ---- крутые спуски ----
     Мир поделён на участки по STEEP_CELL px; в некоторых из них (решает seed) есть спуск.
     Земля на спуске опускается на depth плавно: вход и выход мягкие, в середине — круче всего
     (smootherstep). Пройденные спуски складываются, поэтому всё, что дальше, тоже ниже. */
  const STEEP_CELL = 4200;
  const steeps: (Steep | null)[] = [];
  const below: number[] = [0]; // сумма глубин всех спусков до начала участка i
  const steepOf = (i: number): Steep | null => {
    while (steeps.length <= i) {
      const j = steeps.length;
      const h = rng((seed ^ 0x2c1b3c6d) + j * 7919);
      let st: Steep | null = null;
      if (j >= 1 && h() < STEEP.chance) {
        const len = STEEP.lenMin + h() * (STEEP.lenMax - STEEP.lenMin);
        // самый крутой момент спуска: уклон обычного склона + столько (1,875 — пик smootherstep)
        const extra = STEEP.slopeMin + h() * (STEEP.slopeMax - STEEP.slopeMin);
        st = { start: j * STEEP_CELL + 400 + h() * (STEEP_CELL - len - 800), len, depth: (extra * len) / 1.875 };
      }
      steeps.push(st);
      below.push(below[j] + (st ? st.depth : 0));
    }
    return steeps[i];
  };
  const smoother = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
  const steepY = (x: number) => {
    const i = Math.max(0, Math.floor(x / STEEP_CELL));
    const st = steepOf(i);
    return below[i] + (st ? st.depth * smoother((x - st.start) / st.len) : 0);
  };
  const steepAt = (x: number) => {
    const st = steepOf(Math.max(0, Math.floor(x / STEEP_CELL)));
    return st && x >= st.start && x <= st.start + st.len ? st : null;
  };

  /* ---- впадины ----
     Чаша глубиной depth: земля плавно проседает и так же плавно возвращается (sin²),
     поэтому за дном склон поднимается и получается яма, которую можно залить мёдом.
     Впадин нет на крутых спусках и в первые ~80 м. */
  const basins: (Basin | null)[] = [];
  const basinOf = (i: number): Basin | null => {
    while (basins.length <= i) {
      const j = basins.length;
      const h = rng((seed ^ 0x5e3a9b1f) + j * 104729);
      let b: Basin | null = null;
      if (j >= 1 && h() < BASIN.chance) {
        const len = BASIN.lenMin + h() * (BASIN.lenMax - BASIN.lenMin);
        const start = j * BASIN.cell + 300 + h() * (BASIN.cell - len - 600);
        const depth = BASIN.depthMin + h() * (BASIN.depthMax - BASIN.depthMin);
        if (start > 1900 && !steepAt(start - 200) && !steepAt(start + len / 2) && !steepAt(start + len + 200)) b = { start, len, depth };
      }
      basins.push(b);
    }
    return basins[i];
  };
  const basinAt = (x: number, margin = 0) => {
    const i = Math.max(0, Math.floor(x / BASIN.cell));
    for (const k of [i - 1, i, i + 1]) {
      if (k < 0) continue;
      const b = basinOf(k);
      if (b && x >= b.start - margin && x <= b.start + b.len + margin) return b;
    }
    return null;
  };
  const basinY = (x: number) => {
    const b = basinAt(x);
    if (!b) return 0;
    const t = Math.sin(((x - b.start) / b.len) * Math.PI);
    return b.depth * t * t;
  };

  const y = (x: number) => {
    let h = x * DOWN + steepY(x) + basinY(x);
    const k = mod(x) * ramp(x);
    for (const w of waves) h += Math.sin((x / w.len) * 6.283 + w.phase) * w.amp * k;
    return h;
  };
  const slope = (x: number) => (y(x + 1) - y(x - 1)) / 2;
  return { seed, y, slope, steepAt, basinAt };
}
