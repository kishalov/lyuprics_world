/* =====================================================================
   СЕМИК И ЖИВОЙ САД — ЖИВЫЕ СУЩЕСТВА
   kind — повадки (src/semik/creatures.ts), c — цвета рисунка.
   Новая разновидность = новая строка здесь + упоминание в уровне.
   ===================================================================== */

export type CreatureKind = "snail" | "puff" | "hopper" | "mole" | "cloud";

export interface CreatureDef {
  id: string;
  kind: CreatureKind;
  name: string;
  text: string;
  /** множитель скорости относительно обычной для вида */
  speed?: number;
  c: [string, string, string];
}

export const CREATURES: CreatureDef[] = [
  { id: "snail-daisy", kind: "snail", name: "Ромашковая улитка", text: "Никуда не спешит. Даже когда опаздывает.", c: ["#f0a65c", "#f7e3bd", "#fffaf0"] },
  { id: "snail-amber", kind: "snail", name: "Янтарная улитка", text: "Носит на спине весь свой уют.", c: ["#c9643c", "#f3d6a6", "#f2b83c"], speed: 1.1 },
  { id: "snail-moon", kind: "snail", name: "Лунная улитка", text: "Гуляет только ночью: днём ей слишком шумно.", c: ["#8f7fd6", "#d6dcf7", "#f3e08a"], speed: 1.2 },
  { id: "hopper-ginger", kind: "hopper", name: "Рыжий попрыгунчик", text: "Гриб, которому надоело стоять на месте.", c: ["#e0713e", "#fae8cc", "#fffaf0"] },
  { id: "hopper-glow", kind: "hopper", name: "Светящийся попрыгунчик", text: "Прыгает и сам себе освещает дорогу.", c: ["#58cfd0", "#dff5ee", "#f3e08a"], speed: 1.1 },
  { id: "puff-gold", kind: "puff", name: "Золотистый пуховик", text: "Куда ветер, туда и он. Планов не строит.", c: ["#fbe9b4", "#e6c777", "#e88a6a"] },
  { id: "puff-night", kind: "puff", name: "Сонный пуховик", text: "Летает во сне и очень удивляется, где проснулся.", c: ["#c7bdf0", "#9686d0", "#f0a8c8"], speed: 0.9 },
  { id: "mole-marsh", kind: "mole", name: "Болотный землерой", text: "Роет ход в гости, но всё время забывает к кому.", c: ["#7a6270", "#f0b7a8", "#58b7b0"] },
  { id: "mole-night", kind: "mole", name: "Звёздный землерой", text: "Выныривает проверить, на месте ли звёзды.", c: ["#5a4f8c", "#f2a9c4", "#f3d56a"], speed: 1.1 },
  { id: "cloud-rain", kind: "cloud", name: "Блуждающая тучка", text: "Плачет не от грусти, а чтобы всё росло.", c: ["#b8d3e6", "#8fb2cf", "#5b8fb8"] },
  { id: "cloud-lilac", kind: "cloud", name: "Лиловая тучка", text: "Отстала от заката и решила остаться.", c: ["#cda4dc", "#a67cc4", "#7d6fc4"] },
];

export const getCreature = (id: string) => CREATURES.find((c) => c.id === id) || CREATURES[0];

/** что сказать, когда существо прошлось по росткам */
export const OOPS: Record<CreatureKind, string> = {
  snail: "Улитка проползла прямо по росткам. Ничего, вырастим новые!",
  puff: "Пуховик сдул ростки. Ничего, вырастим новые!",
  hopper: "Попрыгунчик приземлился на ростки. Ничего, вырастим новые!",
  mole: "Землерой прокопал под ростками. Ничего, вырастим новые!",
  cloud: "Ростки смыло дождём. Ничего, вырастим новые!",
};
