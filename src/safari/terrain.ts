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

/** Пропасть: земли нет от x до x + w; дальний край ниже ближнего на drop */
export interface Chasm {
  x: number;
  w: number;
  drop: number;
}

export interface Terrain {
  seed: number;
  /** пропасть, если x попадает в неё (с запасом margin по краям) */
  chasmAt: (x: number, margin?: number) => Chasm | null;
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

/** настройки пропастей: ширина от узкой трещины до широкого разлома.
    Чем шире пропасть, тем ниже её дальний край — так широкую можно перелететь на хорошей скорости */
export const CHASMS = {
  cell: 3300,
  chance: 0.75,
  wMin: 110,
  wMax: 520,
  /** доля ширины, на которую дальний край ниже ближнего: у узких и у самых широких */
  dropNarrow: 0.12,
  dropWide: 0.5,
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

  /* ---- пропасти ----
     Свои участки по CHASMS.cell px. За пропастью земля опускается на drop — ступенькой,
     и это складывается, как у крутых спусков. Пропастей нет рядом с крутыми спусками и впадинами,
     и в первые ~110 м. */
  const chasms: (Chasm | null)[] = [];
  const chasmBelow: number[] = [0];
  const chasmOf = (i: number): Chasm | null => {
    while (chasms.length <= i) {
      const j = chasms.length;
      const h = rng((seed ^ 0x7f4a7c15) + j * 15485863);
      let c: Chasm | null = null;
      if (j >= 1 && h() < CHASMS.chance) {
        // узких больше, широкие — реже
        const k = Math.pow(h(), 1.4);
        const w = CHASMS.wMin + k * (CHASMS.wMax - CHASMS.wMin);
        const x = j * CHASMS.cell + 400 + h() * (CHASMS.cell - w - 800);
        // дальний край должен оказаться ниже ближнего на нужную долю ширины — с учётом холмов:
        // если там подъём, ступенька больше
        const want = w * (CHASMS.dropNarrow + (CHASMS.dropWide - CHASMS.dropNarrow) * k);
        const hills = yRaw(x + w) - yRaw(x);
        // если к краю ведёт крутой спуск, герой улетает вниз — дальний край опускаем ещё ниже
        const steepIn = (yRaw(x) - yRaw(x - 80)) / 80;
        const drop = want + Math.max(0, -hills) + w * Math.max(0, steepIn - 0.2) * 1.1;
        const clear = (px: number) => !steepAt(px) && !basinAt(px, 400);
        if (x > 2600 && clear(x - 400) && clear(x) && clear(x + w) && clear(x + w + 400)) c = { x, w, drop };
      }
      chasms.push(c);
      chasmBelow.push(chasmBelow[j] + (c ? c.drop : 0));
    }
    return chasms[i];
  };
  const chasmAt = (x: number, margin = 0) => {
    const i = Math.max(0, Math.floor(x / CHASMS.cell));
    for (const k of [i - 1, i, i + 1]) {
      if (k < 0) continue;
      const c = chasmOf(k);
      if (c && x >= c.x - margin && x <= c.x + c.w + margin) return c;
    }
    return null;
  };
  const chasmY = (x: number) => {
    const i = Math.max(0, Math.floor(x / CHASMS.cell));
    const c = chasmOf(i);
    let d = chasmBelow[i];
    if (c) {
      const b = c.x + c.w;
      // внутри пропасти — плавно, чтобы монетки и дуги над ней считались по ровной линии
      if (x >= b) d += c.drop;
      else if (x > c.x) d += (c.drop * (x - c.x)) / c.w;
      // ближний край чуть закругляется вниз (дальний оставляем ровным — на него приземляются)
      if (x > c.x - 36 && x <= c.x) d += 9 * ((x - (c.x - 36)) / 36) ** 2;
    }
    return d;
  };

  /** рельеф без пропастей */
  function yRaw(x: number) {
    let h = x * DOWN + steepY(x) + basinY(x);
    const k = mod(x) * ramp(x);
    for (const w of waves) h += Math.sin((x / w.len) * 6.283 + w.phase) * w.amp * k;
    return h;
  }
  const y = (x: number) => yRaw(x) + chasmY(x);
  const slope = (x: number) => (y(x + 1) - y(x - 1)) / 2;
  return { seed, y, slope, steepAt, basinAt, chasmAt };
}

/** стенка пропасти на глубине d ниже своего края: x стенки.
    side = 1 — ближняя (левая) стенка, -1 — дальняя (правая). Стенки неровные, у края подмыты
    и сужаются в глубину. По этой же форме рисуется пропасть и не даёт падающему герою заходить в землю. */
export function chasmWallX(c: Chasm, d: number, side: 1 | -1) {
  const x = side === 1 ? c.x : c.x + c.w;
  const sd = side === 1 ? c.x * 0.013 : (c.x + c.w) * 0.017;
  const conv = Math.min(c.w * 0.3, 110);
  const undercut = -9 * Math.sin((Math.min(Math.max(d, 0), 70) / 70) * Math.PI); // край подмыт снизу
  const narrow = conv * (1 - Math.exp(-Math.max(d, 0) / 210));
  const noise = 8 * Math.sin(d / 37 + sd * 7) + 4 * Math.sin(d / 11 + sd * 13) + 2 * Math.sin(d / 5 + sd * 3);
  return x + side * (undercut + narrow + noise);
}

