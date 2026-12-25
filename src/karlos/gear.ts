/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — ОРУЖИЕ И КВЕСТОВЫЕ ПРЕДМЕТЫ
   Находки (вещички) — общие с «Охотой»: src/game/items.ts.
   Значки пока временные: src/components/karlos/GearIcon.tsx.
   ===================================================================== */

/** чем бьёт оружие: у врагов есть слабости (weak) и защита (tough) */
export type Hit = "cut" | "pierce" | "heavy";
export const HITS: Record<Hit, { name: string; weak: string; tough: string }> = {
  cut: { name: "режет", weak: "боится острого", tough: "острое не берёт" },
  pierce: { name: "колет", weak: "боится уколов", tough: "уколов не замечает" },
  heavy: { name: "бьёт", weak: "боится тяжёлого", tough: "тяжёлым не пронять" },
};

export interface Weapon {
  id: string;
  name: string;
  about: string;
  hit: Hit;
  /** урон от и до */
  dmg: [number, number];
}

/** с чем Карлос начинает каждую жизнь */
export const FIRST_WEAPON = "rusty-sword";

export const WEAPONS: Weapon[] = [
  { id: "rusty-sword", name: "Ржавый меч", hit: "cut", dmg: [1, 2], about: "Режет плохо, зато скрипит устрашающе." },
  { id: "club", name: "Дубина", hit: "heavy", dmg: [1, 3], about: "Бывшая коряга. Повышением довольна." },
  { id: "spear", name: "Копьё", hit: "pierce", dmg: [2, 3], about: "Удобно держать врагов на расстоянии, а бельё — на весу." },
  { id: "axe", name: "Топор", hit: "cut", dmg: [2, 4], about: "Лежал в чемодане, который рычал. Рычал, как выяснилось, не топор." },
  { id: "hammer", name: "Молот", hit: "heavy", dmg: [3, 4], about: "Долго заседал в стене и накопил много нерастраченной силы." },
  { id: "crystal-blade", name: "Кристальный клинок", hit: "pierce", dmg: [3, 5], about: "Осколок, выросший из искажённого эфира. Тихо гудит перед дракой." },
];
export const getWeapon = (id: string) => WEAPONS.find((w) => w.id === id) || WEAPONS[0];

export interface QuestItem {
  /** та же метка, что ставит карточка (set в cards.ts) */
  id: string;
  name: string;
  about: string;
  goal: string;
}
export const QUEST_ITEMS: QuestItem[] = [
  { id: "parcel", name: "Пузырёк Питрица", about: "Тёплый и тихонько хихикает. Не трясти, не нюхать, не смотреть.", goal: "Отнести Люпи на Питучие холмы" },
  { id: "flower", name: "Перелив от Семика", about: "Каждую минуту меняет цвет. От кого он, говорить нельзя.", goal: "Передать Корешок: она бывает в Питучем лесу и на Рынке" },
];
