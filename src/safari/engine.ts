/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — ПРАВИЛА И ФИЗИКА
   Чистая логика без React и рисования: состояние забега + шаг step().
   Экран вызывает step() с фиксированным шагом (DT) и читает события.

   Управление — одна кнопка:
     нажал на земле     → прыжок
     держишь в воздухе  → крутишь сальто назад
     приземлился ровно  → очки, комбо, ускорение; криво — падение
   ===================================================================== */

import { getCharacter, type BuffId, type Character } from "./content";
import { METER, chasmWallX, makeTerrain, rng, type Chasm, type Terrain } from "./terrain";

export type { Chasm };

export const DT = 1 / 120;

/* ---------- настройки физики (в пикселях и секундах) ---------- */
export const PHYS = {
  gravity: 1150,
  /** насколько склон разгоняет на земле */
  slopePush: 900,
  /** сопротивление воздуха и снега: тормозит тем сильнее, чем быстрее едешь */
  drag: 0.0006,
  minSpeed: 230,
  maxSpeed: 900,
  jump: 470,
  /** как быстро тело само выравнивается по склону, если не держать кнопку, 1/с */
  autoLevel: 3,
  /** сколько секунд держать кнопку, чтобы начать сальто: короткий тап — просто прыжок */
  holdToSpin: 0.18,
  /** скорость вращения при удержании, рад/с (полный оборот ≈ 0,75 с) */
  spin: 8.4,
  /** насколько криво можно приземлиться, рад (≈ 37°) */
  landTolerance: 0.65,
  /** «идеальное» приземление, рад (≈ 10°) */
  perfect: 0.18,
  /** какую долю полной скорости полёта сохраняет удачное приземление (даже на подъём) */
  landKeep: 0.92,
  /** как быстро сходит скорость сверх предела, 1/с */
  overSpeedFade: 1.2,
  /** ускорение за каждое сальто, px/с */
  flipBoost: 80,
  perfectBoost: 40,
  /** мёд: как сильно тормозит на ходу (доля скорости в секунду) и до какой скорости может замедлить, px/с;
      отскок, если упасть сверху, px/с вверх */
  honeyDrag: 0.9,
  honeyMinSpeed: 170,
  honeyBounce: 900,
  /** после отскока от мёда — не медленнее этого по горизонтали, px/с (иначе прыгаешь на месте) */
  honeyBounceVx: 380,
  /** сироп: разгон, пока едешь по нему, px/с²; до какой доли сверх maxSpeed можно разогнаться;
      сколько секунд после сиропа скорость не сходит */
  syrupAccel: 1100,
  syrupMax: 1.55,
  syrupHold: 1.2,
  /** мгновенный толчок при въезде на сироп, px/с */
  syrupKick: 160,
  /** трамплин: дополнительный толчок вверх на краю, px/с */
  rampBoost: 240,
  /** отскок от камня сверху: вертикальная скорость вверх, px/с, и прибавка к скорости */
  bounce: 560,
  bounceBoost: 40,
  /** насколько шире камня зона отскока сверху (1 — ровно по камню) */
  bounceReach: 1.6,
  /** неуязвимость после комбо: с какого комбо включается и на сколько секунд (+ за каждый шаг комбо сверх, до предела) */
  powerCombo: 3,
  powerTime: 3,
  powerPerCombo: 0.5,
  powerMax: 6,
  /** сколько раз тапнуть, чтобы подняться после падения */
  getUpTaps: 8,
  /** скорость, с которой герой снова трогается после падения, px/с */
  getUpSpeed: 320,
  /** сколько секунд на земле держится комбо */
  comboTime: 2.5,
};

/** Лавина из листьев: идёт слева из-за экрана. Догнала — забег окончен.
    Её скорость — доля средней скорости героя за последние секунды (follow),
    и эта доля со временем растёт: пока едешь бодро, она отстаёт; упал, застрял
    на подъёме — нагоняет. Дальше maxGap не отпускает, чтобы всегда оставаться угрозой. */
export const AVALANCHE = {
  /** с какого отставания начинает, px: в начале забега лавина видна у левого края экрана
      (герой стоит на трети ширины, ~290 единиц от края) */
  startGap: 190,
  /** за сколько секунд «средняя скорость героя» догоняет текущую */
  avgTime: 3,
  /** доля средней скорости героя: в начале и прибавка за секунду забега, до предела */
  follow: 0.86,
  followGrowth: 0.0006,
  followMax: 0.98,
  /** пока герой лежит после падения, лавина идёт не медленнее, px/с */
  minSpeed: 380,
  /** дальше этого отставания не отпускает, px */
  maxGap: 1400,
};

export const SCORE = { perMeter: 1, flip: 100, perfect: 50, airPerSecond: 40, rock: 20, bounce: 150, honey: 200, smash: 50, coin: 0 };

/* ---------- состояние ---------- */

export interface Rider {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** скорость вдоль склона, когда едет по земле */
  speed: number;
  angle: number;
  angVel: number;
  grounded: boolean;
  /** сколько повернулся с момента отрыва от земли, рад */
  rot: number;
  airTime: number;
  /** сколько секунд подряд зажата кнопка */
  hold: number;
}

export interface Coin {
  x: number;
  y: number;
  taken: boolean;
}

export interface Rock {
  x: number;
  /** высота камня, px */
  h: number;
  done: boolean;
  /** разбит в неуязвимости — больше не рисуется */
  broken?: boolean;
}

/** Трамплин: дощатый подъём на склоне. Поверхность поднимается от земли по дуге
    (в начале полого, к краю круче) на высоту h за длину len, на краю — обрыв. */
export interface Ramp {
  x: number;
  len: number;
  h: number;
}

/** Медовое озеро: мёд заполняет впадину между холмами ровной гладью на высоте level.
    По нему едешь медленно, а если упасть на него сверху — подбрасывает высоко */
export interface Honey {
  x: number;
  len: number;
  level: number;
}

/** Сиропное облачко: висит над склоном в точке x, из него льётся струйка розового сиропа,
    который стекает по земле вниз на len px. Проехал по сиропу — сильный разгон */
export interface Syrup {
  x: number;
  len: number;
}

/** Бонус, висящий над склоном: подобрал — действует некоторое время */
/** магнитик, пёрышко и тотем возврата (спасает от одного падения в пропасть) */
export type PickupKind = "magnet" | "feather" | "totem";
export interface Pickup {
  x: number;
  y: number;
  kind: PickupKind;
  taken: boolean;
}

/** бонусы в забеге: магнитик и пёрышко */
export const PICKUP = {
  /** магнит: сколько секунд, с какого расстояния тянет монетки, px, и как быстро, px/с */
  magnetTime: 10,
  magnetReach: 650,
  magnetPull: 1300,
  /** пёрышко: сколько секунд, во сколько раз слабее тяжесть в воздухе и сильнее прыжок */
  featherTime: 9,
  featherGravity: 0.5,
  featherJump: 1.2,
  /** доля бонусов-тотемов (после первых ~100 м) */
  totemChance: 0.2,
  /** радиус подбора, px */
  reach: 40,
};

export const CHASM = {
  /** насколько ниже дальнего (нижнего) края нужно провалиться, чтобы забег закончился, px
      (герой к этому времени улетает вниз за экран, уменьшаясь) */
  fallDepth: 560,
  /** полуширина героя: настолько он не подходит к стенкам, пока падает, px */
  fallHalf: 16,
  /** предельная скорость падения в пропасть, px/с */
  fallSpeed: 600,
  /** если на дальний край прилетел ниже его на столько — это стенка, а не приземление, px */
  wallGrace: 26,
};

export interface RunStats {
  distance: number;
  flips: number;
  coins: number;
  perfect: number;
  maxCombo: number;
  bestAir: number;
  rocks: number;
  bounces: number;
  smashed: number;
  score: number;
  /** для заданий: отскоки от мёда, проезды по сиропу, перепрыгнутые пропасти, подобранные бонусы */
  honey: number;
  syrup: number;
  chasms: number;
  pickups: number;
  /** больше всего сальто за один прыжок */
  maxFlipsJump: number;
  /** самый длинный отрезок без падений, м */
  cleanDist: number;
  /** связки: сальто в прыжке, где был отскок от мёда / от камня / перелёт пропасти / трамплин;
      сальто с идеальным приземлением; больше всего сальто за один перелёт пропасти */
  flipHoney: number;
  flipRock: number;
  flipChasm: number;
  flipRamp: number;
  perfectFlips: number;
  maxFlipsChasm: number;
}

/** что случилось за текущий полёт — для связок в заданиях */
interface AirChain {
  honey: boolean;
  rock: boolean;
  chasm: boolean;
  ramp: boolean;
}

export type SafariEvent =
  | { t: "jump" }
  | { t: "ramp" }
  | { t: "sticky" }
  | { t: "syrup" }
  | { t: "pickup"; kind: PickupKind }
  | { t: "totem" }
  | { t: "honey"; points: number; combo: number; flips: number }
  | { t: "steep" }
  | { t: "land"; flips: number; perfect: boolean; points: number; combo: number }
  | { t: "coin" }
  | { t: "rock" }
  | { t: "bounce"; points: number; combo: number }
  | { t: "smash"; x: number; y: number; points: number; by: "power" | "tough" | "fall" }
  | { t: "knock" }
  | { t: "tap"; left: number }
  | { t: "getup" }
  | { t: "caught" }
  | { t: "chasm"; saved: boolean }
  | { t: "plunge" }
  | { t: "power"; secs: number }
  | { t: "shield" }
  | { t: "tumble" };

export interface RunState {
  terrain: Terrain;
  char: Character;
  /** доска — только для вида */
  board: string;
  zen: boolean;
  buffs: Record<BuffId, boolean>;
  rider: Rider;
  coins: Coin[];
  rocks: Rock[];
  ramps: Ramp[];
  honey: Honey[];
  syrups: Syrup[];
  pickups: Pickup[];
  chasms: Chasm[];
  /** что было за текущий полёт (для связок в заданиях) */
  air: AirChain;
  /** откуда считается отрезок без падений, px */
  cleanFrom: number;
  /** пропасть, в которую герой сейчас падает (уже не долетит) */
  falling: Chasm | null;
  /** чем закончился забег */
  end?: "avalanche" | "chasm" | "quit";
  /** сколько секунд ещё действуют магнит и пёрышко */
  magnet: number;
  feather: number;
  /** тотем возврата при себе: следующее падение в пропасть вернёт на тот край */
  totem: boolean;
  /** начало сиропа, на который уже въехали */
  syrupSeen: number;
  /** сколько ещё секунд держится разгон после сиропа */
  boost: number;
  /** начало лужи, в которую уже въехали (чтобы надпись была один раз) */
  honeySeen: number;
  /** до какого x уже расставлены монетки и камни */
  genX: number;
  rand: () => number;
  /** начало крутого спуска, о котором уже сказали (чтобы надпись была один раз) */
  steepSeen: number;
  combo: number;
  comboTimer: number;
  /** герой упал и лежит: сколько раз уже тапнули, чтобы подняться */
  knocked: boolean;
  getUp: number;
  /** лавина: где её передний край (x) и с какой скоростью идёт */
  avalanche: { x: number; speed: number; avg: number };
  /** сколько секунд ещё длится неуязвимость после комбо */
  power: number;
  /** на сколько её включили — для полоски на табло */
  powerFull: number;
  stats: RunStats;
  startX: number;
  time: number;
  over: boolean;
  events: SafariEvent[];
}

export interface Input {
  /** кнопка зажата */
  down: boolean;
  /** кнопку только что нажали (один шаг) */
  pressed: boolean;
}

export function newRun(opts: { seed?: number; charId: string; board?: string; zen?: boolean; buffs?: Partial<Record<BuffId, boolean>> }): RunState {
  const seed = opts.seed ?? Math.floor(Math.random() * 1e9);
  const terrain = makeTerrain(seed);
  const buffs = { shield: false, magnet: false, wind: false, ...opts.buffs };
  const x = 80;
  const speed = buffs.wind ? 620 : 300;
  return {
    terrain,
    char: getCharacter(opts.charId),
    board: opts.board || "own",
    zen: !!opts.zen,
    buffs,
    rider: { x, y: terrain.y(x), vx: speed, vy: 0, speed, angle: Math.atan(terrain.slope(x)), angVel: 0, grounded: true, rot: 0, airTime: 0, hold: 0 },
    coins: [],
    rocks: [],
    ramps: [],
    honey: [],
    syrups: [],
    pickups: [],
    chasms: [],
    falling: null,
    magnet: 0,
    feather: 0,
    totem: false,
    syrupSeen: -1,
    boost: 0,
    honeySeen: -1,
    genX: 600,
    rand: rng(seed ^ 0x5bd1e995),
    steepSeen: -1,
    combo: 0,
    comboTimer: 0,
    power: 0,
    powerFull: 0,
    knocked: false,
    getUp: 0,
    avalanche: { x: x - AVALANCHE.startGap, speed: AVALANCHE.minSpeed, avg: speed },
    stats: {
      distance: 0,
      flips: 0,
      coins: 0,
      perfect: 0,
      maxCombo: 0,
      bestAir: 0,
      rocks: 0,
      bounces: 0,
      smashed: 0,
      score: 0,
      honey: 0,
      syrup: 0,
      chasms: 0,
      pickups: 0,
      maxFlipsJump: 0,
      cleanDist: 0,
      flipHoney: 0,
      flipRock: 0,
      flipChasm: 0,
      flipRamp: 0,
      perfectFlips: 0,
      maxFlipsChasm: 0,
    },
    air: { honey: false, rock: false, chasm: false, ramp: false },
    cleanFrom: x,
    startX: x,
    time: 0,
    over: false,
    events: [],
  };
}

/* ---------- расстановка монеток и камней впереди ---------- */

function generate(s: RunState, until: number) {
  const { terrain: T, rand: r } = s;
  while (s.genX < until) {
    const x = s.genX;
    // впадина впереди: заливаем мёдом, и больше ничего в ней не ставим
    let basin = null;
    for (let k = 0; k <= 9 && !basin; k++) basin = T.basinAt(x + k * 200, 250);
    if (basin && basin.start - 250 - x < 700) {
      const pool = findPool(T, basin.start - 250, basin.start + basin.len, r);
      if (pool && !s.honey.some((h) => h.x === pool.x)) {
        s.honey.push(pool);
        // высоко над озером — монетки: достать можно, только отскочив от мёда
        if (!s.zen)
          for (let i = 0; i < 6; i++) {
            const cx = pool.x + pool.len * 0.5 - 60 + i * 45;
            s.coins.push({ x: cx, y: pool.level - 260 - Math.sin((i / 5) * Math.PI) * 50, taken: false });
          }
      }
      s.genX = basin.start + basin.len + 300 + r() * 300;
      continue;
    }
    // пропасть впереди: запоминаем её, над ней — дуга монеток
    let chasm = null;
    for (let k = 0; k <= 9 && !chasm; k++) chasm = T.chasmAt(x + k * 200, 300);
    if (chasm && chasm.x - 300 - x < 700) {
      const c = chasm;
      if (!s.chasms.some((q) => q.x === c.x)) {
        s.chasms.push(c);
        if (!s.zen) {
          const n = Math.max(5, Math.round(c.w / 55));
          for (let i = 0; i <= n; i++) {
            const u = i / n;
            const cx = c.x - 40 + (c.w + 80) * u;
            s.coins.push({ x: cx, y: T.y(c.x) - 55 + c.drop * u * u - Math.sin(u * Math.PI) * (50 + c.w * 0.12), taken: false });
          }
        }
      }
      s.genX = c.x + c.w + 350 + r() * 300;
      continue;
    }
    const roll = r();
    // ничего не ставим так, чтобы следующий шаг перескочил впадину или пропасть
    const cap = Math.min(basin ? basin.start - 250 : Infinity, chasm ? chasm.x - 300 : Infinity);
    if (x > 1500 && roll < 0.14) {
      // трамплин, за ним — дуга монеток по пути полёта
      const len = 150 + r() * 70;
      const h = 38 + r() * 22;
      s.ramps.push({ x, len, h });
      const end = x + len;
      if (!s.zen)
        for (let i = 0; i < 8; i++) {
          const cx = end + 50 + i * 55;
          const lift = h + 40 + Math.sin((i / 7) * Math.PI) * 90 - i * 6;
          s.coins.push({ x: cx, y: T.y(cx) - lift, taken: false });
        }
      s.genX += len + 800 + r() * 500;
    } else if (x > 1500 && roll < 0.22) {
      // сиропное облачко: сироп стекает по склону, над ним — дорожка монеток
      const len = 240 + r() * 200;
      s.syrups.push({ x, len });
      if (!s.zen)
        for (let i = 0; i < 7; i++) {
          const cx = x + 40 + (i * (len - 60)) / 6;
          s.coins.push({ x: cx, y: T.y(cx) - 30, taken: false });
        }
      s.genX += len + 500 + r() * 500;
    } else if (x > 1500 && roll < 0.265) {
      // бонус висит невысоко над склоном: подбирается на ходу или в прыжке
      // тотем — только там, где уже бывают пропасти, и не в дзене (там и так не упасть)
      const k = r();
      const kind: PickupKind = s.zen ? "feather" : x > 2400 && k < PICKUP.totemChance ? "totem" : k < 0.5 + PICKUP.totemChance / 2 ? "feather" : "magnet";
      s.pickups.push({ x, y: T.y(x) - 42, kind, taken: false });
      s.genX += 500 + r() * 400;
    } else if (x > 1500 && roll < 0.6) {
      // камень, а над ним — дуга монеток, подсказывающая прыжок
      const h = 16 + r() * 10;
      s.rocks.push({ x, h, done: false });
      if (!s.zen)
        for (let i = 0; i < 7; i++) {
          const cx = x - 120 + i * 40;
          const lift = 40 + Math.sin((i / 6) * Math.PI) * 70;
          s.coins.push({ x: cx, y: T.y(cx) - lift, taken: false });
        }
      s.genX += 500 + r() * 700;
    } else if (!s.zen && roll < 0.7) {
      // дорожка монеток вдоль склона
      const n = 5 + Math.floor(r() * 5);
      for (let i = 0; i < n; i++) {
        const cx = x + i * 34;
        s.coins.push({ x: cx, y: T.y(cx) - 26, taken: false });
      }
      s.genX += n * 34 + 250 + r() * 400;
    } else s.genX += 300 + r() * 400;
    if (s.genX > cap) s.genX = cap;
  }
}

/** ищет впадину между холмами впереди и заполняет её мёдом */
function findPool(T: Terrain, from: number, to: number, r: () => number): Honey | null {
  const STEP = 4;
  for (let xb = from + 150; xb < to; xb += 8) {
    const yb = T.y(xb);
    // дно впадины — самая низкая точка (наибольший y)
    if (!(yb >= T.y(xb - 8) && yb >= T.y(xb + 8))) continue;
    if (T.steepAt(xb)) continue;
    // до каких высот поднимаются стенки слева и справа
    let a = xb;
    while (a - STEP > from && a > xb - 1200 && T.y(a - STEP) <= T.y(a)) a -= STEP;
    let b = xb;
    while (b < xb + 1200 && T.y(b + STEP) <= T.y(b)) b += STEP;
    const maxDepth = yb - Math.max(T.y(a), T.y(b));
    const depth = Math.min(80 + r() * 60, maxDepth * 0.85);
    if (depth < 40) {
      xb = b;
      continue;
    }
    const level = yb - depth;
    let xl = xb;
    while (T.y(xl) > level) xl -= 2;
    let xr = xb;
    while (T.y(xr) > level) xr += 2;
    if (xl < from || T.steepAt(xl) || T.steepAt(xr)) {
      xb = b;
      continue;
    }
    return { x: xl, len: xr - xl, level };
  }
  return null;
}

/* ---------- земля с учётом трамплинов ---------- */

const rampAt = (s: RunState, x: number) => {
  for (const r of s.ramps) if (x >= r.x && x <= r.x + r.len) return r;
  return null;
};

export const syrupAt = (s: RunState, x: number) => {
  for (const y of s.syrups) if (x >= y.x && x <= y.x + y.len) return y;
  return null;
};

export const chasmAt = (s: RunState, x: number) => {
  const c = s.terrain.chasmAt(x);
  return c && x > c.x && x < c.x + c.w ? c : null;
};

export const honeyAt = (s: RunState, x: number) => {
  for (const h of s.honey) if (x >= h.x && x <= h.x + h.len) return h;
  return null;
};

/** высота поверхности, по которой едем: склон или трамплин на нём */
export function groundY(s: RunState, x: number) {
  // в пропасти земли нет
  if (chasmAt(s, x)) return s.terrain.y(x) + 100000;
  const r = rampAt(s, x);
  const base = s.terrain.y(x);
  const h = honeyAt(s, x);
  if (h && h.level < base) return h.level;
  if (!r) return base;
  const t = (x - r.x) / r.len;
  return base - r.h * t * t;
}

/** наклон поверхности (dy/dx) */
export function groundSlope(s: RunState, x: number) {
  const h = honeyAt(s, x);
  if (h && h.level < s.terrain.y(x)) return 0;
  const r = rampAt(s, x);
  const base = s.terrain.slope(x);
  if (!r) return base;
  const t = (x - r.x) / r.len;
  return base - (2 * r.h * t) / r.len;
}

/* ---------- шаг ---------- */

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export function step(s: RunState, input: Input) {
  if (s.over) return;
  const dt = DT;
  const { terrain: T, rider: p, char } = s;
  const maxSpeed = PHYS.maxSpeed * (s.buffs.wind ? 1.1 : 1);
  const spin = PHYS.spin * (char.skillId === "spin" ? 1.25 : 1);
  const tolerance = PHYS.landTolerance * (char.skillId === "lenient" ? 1.5 : 1);
  const prevX = p.x;
  const prevY = p.y;
  s.time += dt;
  p.hold = input.down ? p.hold + dt : 0;
  if (s.power > 0) s.power = Math.max(0, s.power - dt);
  if (s.boost > 0) s.boost = Math.max(0, s.boost - dt);
  if (s.magnet > 0) s.magnet = Math.max(0, s.magnet - dt);
  if (s.feather > 0) s.feather = Math.max(0, s.feather - dt);
  const gravity = PHYS.gravity * (s.feather > 0 ? PICKUP.featherGravity : 1);

  // лавина идёт всегда (кроме дзена)
  if (!s.zen) {
    const av = s.avalanche;
    // считаем по горизонтали: лавина и отставание — вдоль x (на крутом склоне полная скорость заметно больше)
    const v = s.knocked ? 0 : Math.max(0, p.vx);
    av.avg += (v - av.avg) * Math.min(1, dt / AVALANCHE.avgTime);
    const follow = Math.min(AVALANCHE.followMax, AVALANCHE.follow + AVALANCHE.followGrowth * s.time);
    // нижний предел скорости — только пока герой лежит: иначе на старте, когда он ещё
    // не разогнался, лавина догоняла бы его сразу
    av.speed = s.knocked ? Math.max(AVALANCHE.minSpeed, av.avg * follow) : av.avg * follow;
    av.x = Math.max(av.x + av.speed * dt, p.x - AVALANCHE.maxGap);
    if (av.x >= p.x && !s.falling) {
      s.over = true;
      s.end = "avalanche";
      s.events.push({ t: "caught" });
      return;
    }
  }

  // лежит после падения: стоит на месте, пока не натапает подъём
  if (s.knocked) {
    p.y = groundY(s, p.x);
    if (input.pressed) {
      s.getUp++;
      if (s.getUp >= PHYS.getUpTaps) {
        s.knocked = false;
        p.speed = PHYS.getUpSpeed;
        p.angle = Math.atan(groundSlope(s, p.x));
        s.events.push({ t: "getup" });
      } else s.events.push({ t: "tap", left: PHYS.getUpTaps - s.getUp });
    }
    return;
  }

  if (p.grounded) {
    const slope = groundSlope(s, p.x);
    const th = Math.atan(slope);
    // пока держится разгон от сиропа, сопротивление почти не действует — скорость не тает
    const drag = PHYS.drag * (s.boost > 0 ? 0.25 : 1);
    p.speed += (PHYS.slopePush * Math.sin(th) - drag * p.speed * p.speed) * dt;
    // сверх предела (после трюков) скорость не обрезается разом, а плавно сходит за ~1 с —
    // иначе ускорение за сальто пропадало бы на первом же шаге после приземления
    const syrup = syrupAt(s, p.x);
    if (syrup) {
      // сироп: скользко и сладко — сильный разгон сверх обычного предела
      if (syrup.x !== s.syrupSeen) {
        s.syrupSeen = syrup.x;
        p.speed += PHYS.syrupKick;
        s.stats.syrup++;
        s.events.push({ t: "syrup" });
      }
      p.speed = Math.min(maxSpeed * PHYS.syrupMax, p.speed + PHYS.syrupAccel * dt);
      s.boost = PHYS.syrupHold;
    }
    // после сиропа разгон держится syrupHold секунд, потом сходит как обычно
    if (p.speed > maxSpeed && s.boost <= 0) p.speed -= (p.speed - maxSpeed) * Math.min(1, PHYS.overSpeedFade * dt);
    const honey = honeyAt(s, p.x);
    if (honey) {
      // мёд липнет: скорость быстро тает, но не до нуля
      p.speed -= p.speed * PHYS.honeyDrag * dt;
      p.speed = Math.max(PHYS.honeyMinSpeed, p.speed);
      if (honey.x !== s.honeySeen) {
        s.honeySeen = honey.x;
        s.events.push({ t: "sticky" });
      }
    } else p.speed = Math.max(PHYS.minSpeed, p.speed);
    p.vx = p.speed * Math.cos(th);
    p.vy = p.speed * Math.sin(th);
    p.angle = th;
    p.angVel = 0;

    if (input.pressed) {
      // прыжок — толчок по нормали к склону
      p.grounded = false;
      p.vx += Math.sin(th) * PHYS.jump * 0.35;
      p.vy -= PHYS.jump * (s.feather > 0 ? PICKUP.featherJump : 1);
      p.rot = 0;
      p.airTime = 0;
      s.events.push({ t: "jump" });
    } else {
      const nx = p.x + p.vx * dt;
      const ramp = rampAt(s, p.x);
      const ballistic = p.y + p.vy * dt + 0.5 * gravity * dt * dt;
      if (ramp && nx > ramp.x + ramp.len) {
        // край трамплина: вылетаем по его направлению с дополнительным толчком вверх
        p.grounded = false;
        p.vy -= PHYS.rampBoost;
        p.rot = 0;
        p.airTime = 0;
        s.air.ramp = true;
        s.events.push({ t: "ramp" });
      } else if (groundY(s, nx) > ballistic + 0.5) {
        // земля уходит вниз быстрее, чем падаем, — слетаем с гребня
        p.grounded = false;
        p.rot = 0;
        p.airTime = 0;
      } else {
        p.x = nx;
        p.y = groundY(s, nx);
      }
    }
    // комбо гаснет, если долго ехать без трюков
    if (s.comboTimer > 0 && (s.comboTimer -= dt) <= 0) s.combo = 0;
  }

  if (!p.grounded) {
    p.vy += gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.airTime += dt;
    // пропасть: долетел до дальнего края слишком низко — стенка, отбрасывает назад;
    // перелетел дальний край поверху — пропасть перепрыгнута
    for (const c of s.chasms) {
      const end = c.x + c.w;
      if (prevX < end && p.x >= end && !s.falling) {
        if (p.y > T.y(end) + CHASM.wallGrace) {
          p.x = end - 1;
          p.vx = -40;
        } else {
          s.stats.chasms++;
          s.air.chasm = true;
        }
      }
    }
    // провалился ниже дальнего края — уже не долетит: падает в пропасть
    if (!s.falling) {
      const ch = chasmAt(s, p.x);
      if (ch && p.y > T.y(ch.x + ch.w) + CHASM.wallGrace) {
        s.falling = ch;
        s.events.push({ t: "plunge" });
      }
    }
    if (s.falling) {
      const c = s.falling;
      // стенки не пускают: герой падает между ними и не заходит в землю
      // (и не дальше краёв самой пропасти — иначе под героем оказалась бы земля)
      const left = Math.max(c.x + 2, chasmWallX(c, p.y - T.y(c.x), 1) + CHASM.fallHalf);
      const right = Math.min(c.x + c.w - 2, chasmWallX(c, p.y - T.y(c.x + c.w), -1) - CHASM.fallHalf);
      p.vx *= Math.exp(-1.2 * dt);
      // падает не камнем, а с предельной скоростью — чтобы было видно, как он улетает в глубину
      p.vy = Math.min(p.vy, CHASM.fallSpeed);
      if (right - left < 4) p.x = (left + right) / 2;
      else if (p.x < left) {
        p.x = left;
        p.vx = Math.abs(p.vx) * 0.25;
      } else if (p.x > right) {
        p.x = right;
        p.vx = -Math.abs(p.vx) * 0.25;
      }
      if (p.y > T.y(c.x + c.w) + CHASM.fallDepth) {
        s.falling = null;
        fellIn(s, c);
        return;
      }
    }
    // сальто — только если кнопку держат дольше короткого тапа
    const spinning = input.down && p.hold >= PHYS.holdToSpin;
    if (spinning) p.angVel = -spin;
    else p.angVel *= Math.exp(-10 * dt);
    let turn = p.angVel * dt;
    if (!spinning) {
      // отпустил — тело само понемногу выравнивается по склону под собой
      const target = Math.atan(groundSlope(s, p.x));
      turn += wrap(target - p.angle) * Math.min(1, PHYS.autoLevel * dt);
    }
    p.angle += turn;
    p.rot += turn;

    const gy = groundY(s, p.x);
    if (p.y >= gy) {
      if (honeyAt(s, p.x) && p.vy > 0) honeyBounce(s, gy);
      else land(s, gy, tolerance);
    }
  }

  // камни. Камень — купол: верх в середине, к краям ниже.
  //  сверху (падал на него в воздухе) — отскок, это трюк; зона отскока шире камня;
  //  сбоку (врезался на земле или низко в воздухе) — падение;
  //  пролетел над ним — засчитан прыжок через камень.
  for (const rk of s.rocks) {
    if (rk.done) continue;
    const half = rk.h * 1.05;
    const reach = half * PHYS.bounceReach;
    if (p.x < rk.x - reach) continue;
    if (p.x > rk.x + half) {
      // пролетел целиком
      rk.done = true;
      s.stats.rocks++;
      if (!s.zen) s.stats.score += SCORE.rock;
      s.events.push({ t: "rock" });
      continue;
    }
    // отскок: падая сверху, достаточно попасть в широкий «купол» над камнем —
    // он шире самого камня, поэтому не нужно приземляться точно в макушку
    // но падать надо именно сверху: выше хотя бы двух третей высоты камня, иначе это удар сбоку
    if (!p.grounded && p.vy > 0 && prevY < T.y(rk.x) - rk.h * 0.8) {
      const soft = rockTop(s, rk, p.x, reach);
      if (p.y >= soft && prevY < rockTop(s, rk, prevX, reach)) {
        rk.done = true;
        bounce(s, Math.min(soft, rockTop(s, rk, p.x)));
        continue;
      }
    }
    if (p.x < rk.x - half) continue;
    const top = rockTop(s, rk, p.x);
    if (p.y < top) continue; // ещё над камнем
    rk.done = true;
    const dx = p.x - rk.x;
    if (!p.grounded && dx > 0) {
      // задел задний край на излёте — считаем, что перепрыгнул
      s.stats.rocks++;
      if (!s.zen) s.stats.score += SCORE.rock;
      s.events.push({ t: "rock" });
    } else if (s.power > 0) {
      // неуязвимость: камень разлетается, скорость не теряется, очки и продление комбо
      rk.broken = true;
      const points = SCORE.smash * Math.max(1, s.combo);
      if (!s.zen) s.stats.score += points;
      if (s.combo) s.comboTimer = PHYS.comboTime;
      s.stats.smashed++;
      s.events.push({ t: "smash", x: rk.x, y: T.y(rk.x) - rk.h * 0.6, points, by: "power" });
    } else if (char.skillId === "tough") {
      rk.broken = true;
      p.speed *= 0.8;
      s.events.push({ t: "smash", x: rk.x, y: T.y(rk.x) - rk.h * 0.6, points: 0, by: "tough" });
    } else {
      // врезался: камень рушится, а герой падает и останавливается
      rk.broken = true;
      s.events.push({ t: "smash", x: rk.x, y: T.y(rk.x) - rk.h * 0.6, points: 0, by: "fall" });
      fall(s);
    }
  }

  // бонусы
  const cy = p.y - 18;
  for (const b of s.pickups) {
    if (b.taken || Math.hypot(p.x - b.x, cy - b.y) > PICKUP.reach) continue;
    b.taken = true;
    if (b.kind === "magnet") s.magnet = PICKUP.magnetTime;
    else if (b.kind === "feather") s.feather = PICKUP.featherTime;
    else s.totem = true;
    s.stats.pickups++;
    s.events.push({ t: "pickup", kind: b.kind });
  }

  // монетки
  const reach = s.magnet > 0 ? PICKUP.magnetReach : s.buffs.magnet ? 170 : char.skillId === "glow" ? 90 : 0;
  const pull = s.magnet > 0 ? PICKUP.magnetPull : 700;
  for (const c of s.coins) {
    if (c.taken) continue;
    const dx = p.x - c.x,
      dy = cy - c.y;
    const d = Math.hypot(dx, dy);
    if (d < 28) {
      c.taken = true;
      s.stats.coins++;
      s.events.push({ t: "coin" });
    } else if (d < reach) {
      // притягиваются к герою
      const k = Math.min(1, (pull * dt) / d);
      c.x += dx * k;
      c.y += dy * k;
    }
  }

  // начался крутой спуск — сказать один раз
  const st = T.steepAt(p.x);
  if (st && st.start !== s.steepSeen) {
    s.steepSeen = st.start;
    s.events.push({ t: "steep" });
  }

  // дистанция и очки за неё
  const dist = Math.max(0, (p.x - s.startX) / METER);
  if (!s.zen) s.stats.score += Math.max(0, dist - s.stats.distance) * SCORE.perMeter;
  s.stats.distance = dist;
  if (!s.knocked) s.stats.cleanDist = Math.max(s.stats.cleanDist, (p.x - s.cleanFrom) / METER);

  // впереди — новые монетки и камни, позади — уборка
  generate(s, p.x + 2600);
  if (s.coins.length > 400 || s.rocks.length > 60 || s.ramps.length > 30 || s.honey.length > 30 || s.syrups.length > 30 || s.pickups.length > 30 || s.chasms.length > 30) {
    s.coins = s.coins.filter((c) => c.x > p.x - 800);
    s.rocks = s.rocks.filter((r) => r.x > p.x - 800);
    s.ramps = s.ramps.filter((r) => r.x + r.len > p.x - 800);
    s.honey = s.honey.filter((h) => h.x + h.len > p.x - 800);
    s.syrups = s.syrups.filter((y) => y.x + y.len > p.x - 800);
    s.chasms = s.chasms.filter((c) => c.x + c.w > p.x - 800);
    s.pickups = s.pickups.filter((b) => !b.taken && b.x > p.x - 800);
  }
}

/** комбо достигло порога — включается (или продлевается) неуязвимость */
function checkPower(s: RunState) {
  if (s.combo < PHYS.powerCombo) return;
  const secs = Math.min(PHYS.powerMax, PHYS.powerTime + (s.combo - PHYS.powerCombo) * PHYS.powerPerCombo);
  if (secs <= s.power) return;
  const fresh = s.power <= 0;
  s.power = secs;
  s.powerFull = secs;
  if (fresh) s.events.push({ t: "power", secs });
}

/** высота верха камня в точке x (купол) */
function rockTop(s: RunState, rk: Rock, x: number, half = rk.h * 1.05) {
  const k = Math.max(0, 1 - ((x - rk.x) / half) ** 2);
  return s.terrain.y(rk.x) - rk.h * 1.2 * Math.sqrt(k);
}

/** отскок от камня сверху: подбрасывает вверх, считается трюком и продлевает комбо */
function bounce(s: RunState, top: number) {
  const p = s.rider;
  s.air.rock = true;
  p.y = top - 1;
  p.vy = -PHYS.bounce;
  p.vx += PHYS.bounceBoost;
  p.airTime = 0;
  s.combo += 1;
  s.comboTimer = PHYS.comboTime;
  s.stats.bounces++;
  s.stats.rocks++;
  s.stats.maxCombo = Math.max(s.stats.maxCombo, s.combo);
  const points = SCORE.bounce * s.combo;
  if (!s.zen) s.stats.score += points;
  s.events.push({ t: "bounce", points, combo: s.combo });
  checkPower(s);
}

/** упал на мёд сверху: подбрасывает высоко при любом угле; сальто в этом прыжке засчитываются,
    сам отскок — трюк, продлевает комбо */
/** сальто, засчитанные при касании (приземление или мёд): рекорды и связки для заданий */
function creditFlips(s: RunState, flips: number, perfect: boolean) {
  if (!flips) return;
  const st = s.stats;
  const a = s.air;
  st.maxFlipsJump = Math.max(st.maxFlipsJump, flips);
  if (a.honey) st.flipHoney++;
  if (a.rock) st.flipRock++;
  if (a.ramp) st.flipRamp++;
  if (a.chasm) {
    st.flipChasm++;
    st.maxFlipsChasm = Math.max(st.maxFlipsChasm, flips);
  }
  if (perfect) st.perfectFlips++;
}
const resetAir = (s: RunState) => (s.air = { honey: false, rock: false, chasm: false, ramp: false });

function honeyBounce(s: RunState, gy: number) {
  const p = s.rider;
  const flips = Math.floor((Math.abs(p.rot) + 0.9) / (Math.PI * 2));
  s.stats.honey++;
  // сальто, закрученное перед мёдом, тоже связка «мёд + сальто»
  s.air.honey = true;
  creditFlips(s, flips, false);
  s.stats.bestAir = Math.max(s.stats.bestAir, p.airTime);
  let points = 0;
  if (flips) {
    s.combo += flips;
    s.stats.flips += flips;
    points += SCORE.flip * flips * s.combo;
  }
  s.combo += 1;
  s.comboTimer = PHYS.comboTime;
  s.stats.maxCombo = Math.max(s.stats.maxCombo, s.combo);
  points += SCORE.honey * s.combo;
  if (!s.zen) s.stats.score += points;
  p.y = gy - 1;
  p.vy = -PHYS.honeyBounce;
  p.vx = Math.max(p.vx, PHYS.honeyBounceVx);
  p.rot = 0;
  p.airTime = 0;
  s.events.push({ t: "honey", points, combo: s.combo, flips });
  checkPower(s);
}

function land(s: RunState, gy: number, tolerance: number) {
  const p = s.rider;
  const th = Math.atan(groundSlope(s, p.x));
  const diff = wrap(p.angle - th);
  p.y = gy;
  s.stats.bestAir = Math.max(s.stats.bestAir, p.airTime);
  if (Math.abs(diff) > tolerance) {
    resetAir(s);
    return fall(s);
  }

  const flips = Math.floor((Math.abs(p.rot) + 0.9) / (Math.PI * 2));
  const perfect = Math.abs(diff) < PHYS.perfect;
  creditFlips(s, flips, perfect && p.airTime > 0.35);
  resetAir(s);
  // скорость после приземления: проекция на склон, но не меньше почти всей скорости полёта —
  // при посадке на подъём или ровное место чистая проекция «съедала» почти половину разгона
  let speed = Math.max(p.vx * Math.cos(th) + p.vy * Math.sin(th), Math.hypot(p.vx, p.vy) * PHYS.landKeep);
  let points = 0;
  if (flips > 0) {
    s.combo += flips;
    s.comboTimer = PHYS.comboTime;
    s.stats.flips += flips;
    s.stats.maxCombo = Math.max(s.stats.maxCombo, s.combo);
    points += SCORE.flip * flips * s.combo;
    speed += PHYS.flipBoost * flips;
  }
  if (perfect && p.airTime > 0.35) {
    s.stats.perfect++;
    points += SCORE.perfect * Math.max(1, s.combo);
    speed += PHYS.perfectBoost;
    if (s.combo) s.comboTimer = PHYS.comboTime;
  }
  points += Math.round(p.airTime * SCORE.airPerSecond);
  if (!s.zen) s.stats.score += points;
  p.grounded = true;
  p.speed = Math.min(PHYS.maxSpeed * 1.3, Math.max(PHYS.minSpeed, speed));
  p.angle = th;
  if (p.airTime > 0.25 || flips) s.events.push({ t: "land", flips, perfect: perfect && p.airTime > 0.35, points, combo: s.combo });
  if (flips) checkPower(s);
}

/** падение: щит, дзен-кувырок или «лежит и тапает, чтобы встать» */
/** упал в пропасть: в дзене и с Термоском — оказываешься на том краю, иначе конец забега */
function fellIn(s: RunState, c: Chasm) {
  const p = s.rider;
  const saved = s.zen || s.totem || s.buffs.shield;
  if (!saved) {
    s.over = true;
    s.end = "chasm";
    s.events.push({ t: "chasm", saved: false });
    return;
  }
  // спасает сначала тотем возврата (он только для пропастей), и лишь если его нет — Термосок
  if (!s.zen) {
    if (s.totem) {
      s.totem = false;
      s.events.push({ t: "totem" });
    } else {
      s.buffs.shield = false;
      s.events.push({ t: "shield" });
    }
  }
  p.x = c.x + c.w + 30;
  p.y = groundY(s, p.x);
  p.grounded = true;
  p.angle = Math.atan(groundSlope(s, p.x));
  p.angVel = 0;
  p.rot = 0;
  p.speed = Math.max(PHYS.getUpSpeed + 60, p.speed * 0.5);
  s.combo = 0;
  s.comboTimer = 0;
  s.cleanFrom = p.x;
  resetAir(s);
  s.events.push({ t: "chasm", saved: true });
}

function fall(s: RunState) {
  const p = s.rider;
  const recover = (ev: SafariEvent, keep: number) => {
    p.grounded = true;
    p.y = groundY(s, p.x);
    p.angle = Math.atan(groundSlope(s, p.x));
    p.speed = Math.max(PHYS.minSpeed, p.speed * keep);
    s.combo = 0;
    s.comboTimer = 0;
    s.power = 0;
    s.events.push(ev);
  };
  if (s.zen) return recover({ t: "tumble" }, 0.5);
  if (s.buffs.shield) {
    s.buffs.shield = false;
    return recover({ t: "shield" }, 0.6);
  }
  // падение: герой лежит на месте, пока не поднимется тапами; сзади тем временем идёт лавина
  p.grounded = true;
  p.y = groundY(s, p.x);
  p.angle = Math.atan(groundSlope(s, p.x));
  p.speed = 0;
  p.vx = 0;
  p.vy = 0;
  p.angVel = 0;
  s.combo = 0;
  s.comboTimer = 0;
  s.power = 0;
  s.knocked = true;
  s.getUp = 0;
  s.cleanFrom = p.x;
  s.events.push({ t: "knock" });
}

/** удобная подпись скорости для табло, км/ч */
export const kmh = (s: RunState) => Math.round((Math.hypot(s.rider.vx, s.rider.vy) / METER) * 3.6);
