/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — СОДЕРЖИМОЕ: персонажи, бафы, задания.
   Всё, что меняется «по-дизайнерски», лежит здесь; правила — в engine.ts.
   ===================================================================== */

/* ---------- персонажи ---------- */

export type SkillId = "none" | "spin" | "glow" | "tough" | "lenient";

export interface Character {
  id: string;
  name: string;
  /** умение — одна строка для меню */
  skill: string;
  skillId: SkillId;
  /** как открыть: уровень заданий и/или монетки */
  unlock: { level?: number; price?: number };
  /** временный рисунок, пока нет спрайтов: цвет тела и доски */
  body: string;
  board: string;
}

export const CHARACTERS: Character[] = [
  { id: "lyupi", name: "Люпи", skill: "Ровный ход — без особенностей, но и без слабостей.", skillId: "none", unlock: {}, body: "#8fc27a", board: "#f2b46b" },
  { id: "pupo", name: "Пупо", skill: "Вертушка — крутит сальто на четверть быстрее.", skillId: "spin", unlock: { level: 5, price: 5000 }, body: "#f0a6c8", board: "#8cc5dd" },
  { id: "shushin", name: "Шушинь", skill: "Светлячок — пятнышко на груди притягивает монетки рядом.", skillId: "glow", unlock: { level: 10, price: 10000 }, body: "#c0c47c", board: "#f6d55c" },
  { id: "koreshok", name: "Корешок", skill: "Крепыш — проезжает сквозь камни, только чуть теряет скорость.", skillId: "tough", unlock: { level: 15, price: 15000 }, body: "#c49a6c", board: "#b49ad8" },
  { id: "pitric", name: "Питриц", skill: "Старый искатель — приземляется даже под неудобным углом.", skillId: "lenient", unlock: { level: 20, price: 20000 }, body: "#bdb5aa", board: "#f19a86" },
];
export const getCharacter = (id: string) => CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];

/* ---------- доски ----------
   Чистая косметика: на езду не влияют. Покупаются в магазине, надеваются любому герою.
   «Кусок коры» (id own) — бесплатная, нарисованная, одна на всех героев. Как рисуется каждый узор — в render.ts (drawBoard). */

export type BoardPattern = "own" | "plain" | "stripes" | "dots" | "petal" | "leaf" | "flame" | "honey" | "syrup" | "stars" | "rainbow" | "gold" | "mushroom" | "prism" | "carpet";

export interface Board {
  id: string;
  name: string;
  about: string;
  price: number;
  pattern: BoardPattern;
  /** основной цвет и цвет узора */
  base: string;
  accent: string;
  /** легендарная: светится в темноте, в магазине — особая карточка */
  legendary?: boolean;
}

export const BOARDS: Board[] = [
  { id: "own", name: "Кусок коры", about: "С листочками — за ним кружатся листья.", price: 0, pattern: "own", base: "", accent: "" },
  { id: "dots", name: "Горошек", about: "Мятная, в белый горошек.", price: 200, pattern: "dots", base: "#9fd9c4", accent: "#fffdf8" },
  { id: "stripes", name: "Полосатая", about: "Жёлтые и голубые полоски наискосок.", price: 250, pattern: "stripes", base: "#f6d55c", accent: "#8cc5dd" },
  { id: "petal", name: "Лепесток", about: "Острая, розовая, с прожилками — как трамплины.", price: 350, pattern: "petal", base: "#f7b6cf", accent: "#e07aa5" },
  { id: "leaf", name: "Листик", about: "Осенний лист — привет от лавины.", price: 350, pattern: "leaf", base: "#e99a45", accent: "#a85a1e" },
  { id: "flame", name: "Огонёк", about: "Красная, с языками пламени.", price: 450, pattern: "flame", base: "#e0504f", accent: "#ffc34d" },
  { id: "honey", name: "Соты", about: "Медовая, в шестиугольниках.", price: 500, pattern: "honey", base: "#f5b73a", accent: "#c98612" },
  { id: "syrup", name: "Сиропная", about: "Облачно-белая, с розовыми подтёками.", price: 500, pattern: "syrup", base: "#fff1f6", accent: "#f27fb2" },
  { id: "mushroom", name: "Грибной глайдер", about: "Четыре мухомора — и за ними катятся грибочки.", price: 600, pattern: "mushroom", base: "#e0504f", accent: "#ffd6c8" },
  { id: "stars", name: "Звёздная ночь", about: "Тёмно-синяя, звёздочки мерцают.", price: 700, pattern: "stars", base: "#2f3a6b", accent: "#ffe9a0" },
  { id: "rainbow", name: "Радуга", about: "Цвета медленно переливаются.", price: 900, pattern: "rainbow", base: "#ffffff", accent: "#ffffff" },
  { id: "gold", name: "Золотая", about: "Для самых богатых искателей. Блестит.", price: 1500, pattern: "gold", base: "#f2c84b", accent: "#fff6c4" },
  { id: "prism", name: "Призма", about: "Живой кристалл: переливается, светится в темноте и рассыпает мерцающие осколки.", price: 3000, pattern: "prism", base: "#e48ad6", accent: "#b9a0ff", legendary: true },
  { id: "carpet", name: "Радужный ковёр", about: "Летучий ковёр: колышется, светится и тянет за собой радужную струю.", price: 4000, pattern: "carpet", base: "#e8a08a", accent: "#a98cf0", legendary: true },
];
export const getBoard = (id: string) => BOARDS.find((b) => b.id === id) || BOARDS[0];

/* ---------- бафы (покупаются в магазине, берутся в забег) ---------- */

export type BuffId = "shield" | "magnet" | "wind";

export interface Buff {
  id: BuffId;
  name: string;
  about: string;
  price: number;
}

export const BUFFS: Buff[] = [
  { id: "shield", name: "Термосок-оберег", about: "Прощает одно падение. Тратится, только если пригодился.", price: 150 },
  { id: "magnet", name: "Монетный магнит", about: "Весь забег монетки сами летят к вам.", price: 100 },
  { id: "wind", name: "Попутный ветер", about: "Старт с разгона и чуть больше предельная скорость.", price: 80 },
];

/* ---------- задания ----------
   По три на уровень. Выполнил все три — новый уровень и награда.
   run — достаточно сделать за один забег; total — копится между забегами. */

/* ---------- задания ----------
   Не написаны вручную, а собираются по уровню: на каждом уровне — три задания из пула,
   с целью, которая растёт с уровнем. Один и тот же уровень всегда даёт одни и те же задания
   (генератор зависит только от номера уровня), поэтому прогресс не теряется при перезагрузке.

   В пуле три вида заданий:
   • basic — простые счётчики: метры, монетки, очки, сальто, камни, идеальные приземления;
   • skill — посложнее: комбо, время в воздухе, путь без падений, двойное/тройное сальто,
     мёд, сироп, пропасти, бонусы, отскоки, разбитые камни;
   • combo — связки: сальто после отскока от мёда / от камня, сальто над пропастью,
     сальто с трамплина, сальто с идеальным приземлением, двойное сальто над пропастью.
   Каждое задание открывается с какого-то уровня (from) и по ходу становится сложнее:
   цель = base × (1 + grow × (уровень − from)), с округлением и потолком (cap). */

/** что считается: поля статистики забега (RunStats) */
export type MissionStat =
  | "distance"
  | "coins"
  | "score"
  | "flips"
  | "perfect"
  | "rocks"
  | "maxCombo"
  | "bestAir"
  | "cleanDist"
  | "maxFlipsJump"
  | "honey"
  | "syrup"
  | "chasms"
  | "pickups"
  | "bounces"
  | "smashed"
  | "flipHoney"
  | "flipRock"
  | "flipChasm"
  | "flipRamp"
  | "perfectFlips"
  | "maxFlipsChasm";

export interface Mission {
  id: string;
  stat: MissionStat;
  n: number;
  /** run — за один забег, total — за всё время */
  scope: "run" | "total";
  text: string;
}

/** склонение: 1 монетка, 2 монетки, 5 монеток */
const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10;
  const b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const times = (n: number) => (n === 1 ? "" : ` ${n} ${plural(n, "раз", "раза", "раз")}`);
const fmtN = (n: number) => n.toLocaleString("ru-RU");
/** «двойное», «тройное»… сальто за один прыжок */
const multi = (n: number) => ["", "", "двойное", "тройное", "четверное", "пятерное", "шестерное"][n] || `${n}-кратное`;

interface MissionDef {
  stat: MissionStat;
  scope: "run" | "total";
  tier: "basic" | "skill" | "combo";
  /** с какого уровня появляется */
  from: number;
  base: number;
  /** на сколько (доля от base) растёт цель с каждым уровнем */
  grow: number;
  cap: number;
  /** шаг округления цели */
  round: number;
  text: (n: number) => string;
}

const DEFS: MissionDef[] = [
  // простые счётчики
  { stat: "distance", scope: "run", tier: "basic", from: 1, base: 300, grow: 0.45, cap: 8000, round: 50, text: (n) => `Проехать ${fmtN(n)} м за один забег` },
  { stat: "distance", scope: "total", tier: "basic", from: 2, base: 2000, grow: 0.6, cap: 50000, round: 500, text: (n) => `Проехать ${fmtN(n)} м за всё время` },
  { stat: "coins", scope: "run", tier: "basic", from: 1, base: 30, grow: 0.4, cap: 600, round: 10, text: (n) => `Собрать ${fmtN(n)} ${plural(n, "монетку", "монетки", "монеток")} за забег` },
  { stat: "coins", scope: "total", tier: "basic", from: 1, base: 60, grow: 0.7, cap: 5000, round: 10, text: (n) => `Собрать ${fmtN(n)} ${plural(n, "монетку", "монетки", "монеток")} за всё время` },
  { stat: "score", scope: "run", tier: "basic", from: 2, base: 2500, grow: 0.6, cap: 100000, round: 500, text: (n) => `Набрать ${fmtN(n)} очков за забег` },
  { stat: "flips", scope: "run", tier: "basic", from: 1, base: 1, grow: 0.7, cap: 40, round: 1, text: (n) => (n === 1 ? "Сделать сальто" : `Сделать ${n} сальто за один забег`) },
  { stat: "flips", scope: "total", tier: "basic", from: 3, base: 20, grow: 0.5, cap: 500, round: 5, text: (n) => `Сделать ${n} сальто за всё время` },
  { stat: "perfect", scope: "run", tier: "basic", from: 2, base: 2, grow: 0.5, cap: 30, round: 1, text: (n) => `${n} ${plural(n, "идеальное приземление", "идеальных приземления", "идеальных приземлений")} за забег` },
  { stat: "rocks", scope: "run", tier: "basic", from: 1, base: 4, grow: 0.5, cap: 60, round: 1, text: (n) => `Перепрыгнуть ${n} ${plural(n, "камень", "камня", "камней")} за забег` },
  // посложнее
  { stat: "maxCombo", scope: "run", tier: "skill", from: 2, base: 3, grow: 0.22, cap: 12, round: 1, text: (n) => `Набрать комбо ×${n}` },
  { stat: "bestAir", scope: "run", tier: "skill", from: 2, base: 1.5, grow: 0.1, cap: 3.5, round: 0.5, text: (n) => `Продержаться в воздухе ${String(n).replace(".", ",")} с` },
  { stat: "cleanDist", scope: "run", tier: "skill", from: 3, base: 400, grow: 0.4, cap: 5000, round: 50, text: (n) => `Проехать ${fmtN(n)} м без единого падения` },
  { stat: "maxFlipsJump", scope: "run", tier: "skill", from: 3, base: 2, grow: 0.08, cap: 4, round: 1, text: (n) => `Сделать ${multi(n)} сальто за один прыжок` },
  { stat: "honey", scope: "run", tier: "skill", from: 2, base: 1, grow: 0.35, cap: 10, round: 1, text: (n) => `Отскочить от мёда${times(n)} за забег` },
  { stat: "honey", scope: "total", tier: "skill", from: 4, base: 6, grow: 0.4, cap: 60, round: 1, text: (n) => `Отскочить от мёда ${n} ${plural(n, "раз", "раза", "раз")} за всё время` },
  { stat: "syrup", scope: "run", tier: "skill", from: 2, base: 1, grow: 0.35, cap: 10, round: 1, text: (n) => `Прокатиться по сиропу${times(n)} за забег` },
  { stat: "chasms", scope: "run", tier: "skill", from: 3, base: 1, grow: 0.3, cap: 10, round: 1, text: (n) => `Перепрыгнуть ${n === 1 ? "пропасть" : `${n} ${plural(n, "пропасть", "пропасти", "пропастей")}`} за забег` },
  { stat: "chasms", scope: "total", tier: "skill", from: 5, base: 6, grow: 0.4, cap: 80, round: 1, text: (n) => `Перепрыгнуть ${n} ${plural(n, "пропасть", "пропасти", "пропастей")} за всё время` },
  { stat: "pickups", scope: "run", tier: "skill", from: 2, base: 1, grow: 0.35, cap: 8, round: 1, text: (n) => (n === 1 ? "Подобрать магнитик или пёрышко" : `Подобрать ${n} ${plural(n, "бонус", "бонуса", "бонусов")} за забег`) },
  { stat: "bounces", scope: "run", tier: "skill", from: 2, base: 2, grow: 0.35, cap: 25, round: 1, text: (n) => `Отскочить от камней ${n} ${plural(n, "раз", "раза", "раз")} за забег` },
  { stat: "smashed", scope: "run", tier: "skill", from: 4, base: 3, grow: 0.3, cap: 25, round: 1, text: (n) => `Разбить ${n} ${plural(n, "камень", "камня", "камней")} в неуязвимости` },
  // связки
  { stat: "flipHoney", scope: "run", tier: "combo", from: 3, base: 1, grow: 0.25, cap: 6, round: 1, text: (n) => `Отскочить от мёда и сделать сальто${times(n)}` },
  { stat: "flipRock", scope: "run", tier: "combo", from: 3, base: 1, grow: 0.25, cap: 8, round: 1, text: (n) => `Отскочить от камня и сделать сальто${times(n)}` },
  { stat: "flipChasm", scope: "run", tier: "combo", from: 4, base: 1, grow: 0.25, cap: 6, round: 1, text: (n) => `Сделать сальто над пропастью${times(n)}` },
  { stat: "flipRamp", scope: "run", tier: "combo", from: 2, base: 1, grow: 0.3, cap: 8, round: 1, text: (n) => `Сделать сальто с лепестка-трамплина${times(n)}` },
  { stat: "perfectFlips", scope: "run", tier: "combo", from: 3, base: 2, grow: 0.35, cap: 20, round: 1, text: (n) => `${n} ${plural(n, "сальто", "сальто", "сальто")} с идеальным приземлением за забег` },
  { stat: "maxFlipsChasm", scope: "run", tier: "combo", from: 7, base: 2, grow: 0.05, cap: 3, round: 1, text: (n) => `Сделать ${multi(n)} сальто над пропастью` },
];

/** генератор случайных чисел от номера уровня — одни и те же задания для одного уровня */
function levelRng(level: number) {
  let a = (level * 2654435761) ^ 0x5bd1e995;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function target(d: MissionDef, level: number) {
  const raw = d.base * (1 + d.grow * Math.max(0, level - d.from));
  const n = Math.max(d.base, Math.round(raw / d.round) * d.round);
  return Math.min(d.cap, Number(n.toFixed(2)));
}

/** что именно на каком месте: 1-й уровень — три простых, 2-й — простое, посложнее, простое,
    дальше — простое, посложнее и связка (иногда вместо связки ещё одно «посложнее») */
function slots(level: number, r: () => number): MissionDef["tier"][] {
  if (level === 1) return ["basic", "basic", "basic"];
  if (level === 2) return ["basic", "skill", "basic"];
  return ["basic", "skill", r() < 0.75 ? "combo" : "skill"];
}

const cache = new Map<number, Mission[]>();
/** три задания уровня */
export function missionsFor(level: number): Mission[] {
  const hit = cache.get(level);
  if (hit) return hit;
  const r = levelRng(level);
  // задания прошлого уровня — чтобы не повторять те же виды подряд
  const prev = level > 1 ? missionsFor(level - 1).map((m) => m.stat) : [];
  const out: Mission[] = [];
  for (const tier of slots(level, r)) {
    let pool = DEFS.filter((d) => d.tier === tier && d.from <= level && !out.some((m) => m.stat === d.stat));
    const fresh = pool.filter((d) => !prev.includes(d.stat));
    if (fresh.length) pool = fresh;
    // новые виды (только что открывшиеся) — чаще
    const weight = (d: MissionDef) => (level - d.from < 2 ? 3 : 1);
    let k = r() * pool.reduce((sum, d) => sum + weight(d), 0);
    const d = pool.find((x) => (k -= weight(x)) < 0) || pool[0];
    const n = target(d, level);
    out.push({ id: `L${level}-${d.stat}-${d.scope}-${n}`, stat: d.stat, n, scope: d.scope, text: d.text(n) });
  }
  cache.set(level, out);
  return out;
}

/** награда за переход на уровень (монетки) */
export const levelReward = (level: number) => 100 * level;
