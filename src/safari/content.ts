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
  { id: "pupo", name: "Пупо", skill: "Вертушка — крутит сальто на четверть быстрее.", skillId: "spin", unlock: { level: 2 }, body: "#f0a6c8", board: "#8cc5dd" },
  { id: "shushin", name: "Шушинь", skill: "Светлячок — пятнышко на груди притягивает монетки рядом.", skillId: "glow", unlock: { price: 1200 }, body: "#c0c47c", board: "#f6d55c" },
  { id: "koreshok", name: "Корешок", skill: "Крепыш — проезжает сквозь камни, только чуть теряет скорость.", skillId: "tough", unlock: { level: 4 }, body: "#c49a6c", board: "#b49ad8" },
  { id: "pitric", name: "Питриц", skill: "Старый искатель — приземляется даже под неудобным углом.", skillId: "lenient", unlock: { level: 6, price: 2500 }, body: "#bdb5aa", board: "#f19a86" },
];
export const getCharacter = (id: string) => CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];

/* ---------- доски ----------
   Чистая косметика: на езду не влияют. Покупаются в магазине, надеваются любому герою.
   «Родная» — бесплатная, цвета выбранного героя. Как рисуется каждый узор — в render.ts (drawBoard). */

export type BoardPattern = "own" | "plain" | "stripes" | "dots" | "petal" | "leaf" | "flame" | "honey" | "syrup" | "stars" | "rainbow" | "gold";

export interface Board {
  id: string;
  name: string;
  about: string;
  price: number;
  pattern: BoardPattern;
  /** основной цвет и цвет узора */
  base: string;
  accent: string;
}

export const BOARDS: Board[] = [
  { id: "own", name: "Родная", about: "Своя у каждого героя.", price: 0, pattern: "own", base: "", accent: "" },
  { id: "dots", name: "Горошек", about: "Мятная, в белый горошек.", price: 200, pattern: "dots", base: "#9fd9c4", accent: "#fffdf8" },
  { id: "stripes", name: "Полосатая", about: "Жёлтые и голубые полоски наискосок.", price: 250, pattern: "stripes", base: "#f6d55c", accent: "#8cc5dd" },
  { id: "petal", name: "Лепесток", about: "Острая, розовая, с прожилками — как трамплины.", price: 350, pattern: "petal", base: "#f7b6cf", accent: "#e07aa5" },
  { id: "leaf", name: "Листик", about: "Осенний лист — привет от лавины.", price: 350, pattern: "leaf", base: "#e99a45", accent: "#a85a1e" },
  { id: "flame", name: "Огонёк", about: "Красная, с языками пламени.", price: 450, pattern: "flame", base: "#e0504f", accent: "#ffc34d" },
  { id: "honey", name: "Соты", about: "Медовая, в шестиугольниках.", price: 500, pattern: "honey", base: "#f5b73a", accent: "#c98612" },
  { id: "syrup", name: "Сиропная", about: "Облачно-белая, с розовыми подтёками.", price: 500, pattern: "syrup", base: "#fff1f6", accent: "#f27fb2" },
  { id: "stars", name: "Звёздная ночь", about: "Тёмно-синяя, звёздочки мерцают.", price: 700, pattern: "stars", base: "#2f3a6b", accent: "#ffe9a0" },
  { id: "rainbow", name: "Радуга", about: "Цвета медленно переливаются.", price: 900, pattern: "rainbow", base: "#ffffff", accent: "#ffffff" },
  { id: "gold", name: "Золотая", about: "Для самых богатых искателей. Блестит.", price: 1500, pattern: "gold", base: "#f2c84b", accent: "#fff6c4" },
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

export type MissionKind =
  | "distance" // проехать N метров
  | "flips" // сделать N сальто
  | "coins" // собрать N монеток
  | "combo" // набрать комбо ×N
  | "perfect" // N идеальных приземлений
  | "air" // провести в одном прыжке N секунд
  | "score" // набрать N очков
  | "rocks"; // перепрыгнуть N камней

export interface Mission {
  id: string;
  kind: MissionKind;
  n: number;
  scope: "run" | "total";
  text: string;
}

const m = (kind: MissionKind, n: number, scope: "run" | "total", text: string): Mission => ({ id: `${kind}-${scope}-${n}`, kind, n, scope, text });

export const LEVELS: Mission[][] = [
  [m("distance", 300, "run", "Проехать 300 м за один забег"), m("flips", 1, "run", "Сделать сальто"), m("coins", 30, "total", "Собрать 30 монеток")],
  [m("distance", 700, "run", "Проехать 700 м за один забег"), m("perfect", 3, "run", "3 идеальных приземления за забег"), m("rocks", 5, "total", "Перепрыгнуть 5 камней")],
  [m("flips", 5, "run", "5 сальто за один забег"), m("air", 2, "run", "Продержаться в воздухе 2 секунды"), m("coins", 100, "run", "100 монеток за один забег")],
  [m("combo", 3, "run", "Набрать комбо ×3"), m("distance", 1500, "run", "Проехать 1500 м за один забег"), m("score", 5000, "run", "Набрать 5000 очков")],
  [m("flips", 40, "total", "Сделать 40 сальто"), m("perfect", 8, "run", "8 идеальных приземлений за забег"), m("rocks", 15, "run", "Перепрыгнуть 15 камней за забег")],
  [m("combo", 5, "run", "Набрать комбо ×5"), m("air", 3, "run", "Продержаться в воздухе 3 секунды"), m("coins", 1000, "total", "Собрать 1000 монеток")],
  [m("distance", 3000, "run", "Проехать 3000 м за один забег"), m("score", 20000, "run", "Набрать 20 000 очков"), m("flips", 15, "run", "15 сальто за один забег")],
  [m("combo", 8, "run", "Набрать комбо ×8"), m("perfect", 20, "run", "20 идеальных приземлений за забег"), m("coins", 300, "run", "300 монеток за один забег")],
];
export const MAX_LEVEL = LEVELS.length + 1;
/** награда за переход на уровень (монетки) */
export const levelReward = (level: number) => 100 * level;
