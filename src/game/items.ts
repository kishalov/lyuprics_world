/* =====================================================================
   ИГРА «ЛОВИ ВЕЩИЧКИ»: каталог вещичек, редкости и детекторы.
   Это данные — их можно свободно править: добавить вещичку = одна строка.
   id вещички — то же, что адрес карточки энциклопедии с таким названием
   (slugify), поэтому, когда в энциклопедии появится карточка «Сердцеягода»,
   из коллекции на неё сразу заработает ссылка.
   ===================================================================== */

import { slugify } from "@/data/encyclopedia-schema";

export type Category = "plant" | "mineral" | "artifact";
/** 1 — обычная … 5 — легендарная */
export type Rarity = 1 | 2 | 3 | 4 | 5;

export interface GameItem {
  id: string;
  name: string;
  category: Category;
  rarity: Rarity;
  /** основной цвет значка */
  color: string;
}

export const CATEGORIES: Record<Category, { name: string; plural: string }> = {
  plant: { name: "растение", plural: "Растения" },
  mineral: { name: "минерал", plural: "Минералы" },
  artifact: { name: "артефакт", plural: "Артефакты" },
};

export const RARITIES: Record<Rarity, { name: string; color: string; coins: number; points: number }> = {
  1: { name: "обычная", color: "#9b9488", coins: 1, points: 10 },
  2: { name: "необычная", color: "#5fa95a", coins: 3, points: 20 },
  3: { name: "редкая", color: "#3f8fd0", coins: 8, points: 40 },
  4: { name: "очень редкая", color: "#9a5bd6", coins: 20, points: 80 },
  5: { name: "легендарная", color: "#e0604f", coins: 50, points: 150 },
};

const item = (name: string, category: Category, rarity: Rarity, color: string): GameItem => ({ id: slugify(name), name, category, rarity, color });

/** Редкость и цвет — первая прикидка, их стоит подобрать под мир */
export const ITEMS: GameItem[] = [
  // растения
  item("Овсянка", "plant", 1, "#d8b56a"),
  item("Сердцеягода", "plant", 1, "#e0604f"),
  item("Круаплод", "plant", 2, "#e8a24a"),
  item("Фитайя", "plant", 2, "#e7609c"),
  item("Глазника", "plant", 3, "#5aa7c9"),
  item("Перелив", "plant", 3, "#6ccab3"),
  item("Громоцвет", "plant", 4, "#f2c94c"),
  item("Чёрная фиалка", "plant", 5, "#3b2f4d"),
  // минералы
  item("Крупица", "mineral", 1, "#cdb98f"),
  item("Росинка", "mineral", 1, "#9fd8e6"),
  item("Висмут", "mineral", 2, "#c58bd6"),
  item("Угольная сфера", "mineral", 2, "#3d3a38"),
  item("Эхокамень", "mineral", 3, "#8a9bb0"),
  item("Пламенный кварц", "mineral", 3, "#f0803c"),
  item("Кристалл холода", "mineral", 4, "#7fc4f0"),
  item("Радупал", "mineral", 4, "#f5a3c7"),
  // артефакты
  item("Мыльный пузырь", "artifact", 3, "#b9e3f2"),
  item("Видеокассета", "artifact", 3, "#4b4743"),
  item("Ифритовый горох", "artifact", 4, "#f05a2b"),
  item("Слеза листопуна", "artifact", 4, "#7bc96f"),
  item("Фрагмент аномалии", "artifact", 5, "#8b5cf6"),
];

export const getItem = (id: string) => ITEMS.find((x) => x.id === id);

export interface Detector {
  id: string;
  name: string;
  /** какие редкости ловит */
  maxRarity: Rarity;
  price: number;
  about: string;
  /** во сколько раз чаще (или реже, если меньше 1) попадаются редкости ниже потолка детектора; 1 — как у Пищалки */
  boost?: Partial<Record<Rarity, number>>;
}

/** Детекторы: каждый следующий открывает более редкие вещички */
export const DETECTORS: Detector[] = [
  { id: "pishchalka", name: "Пищалка", maxRarity: 2, price: 0, about: "Простенький детектор. Чует обычные и необычные вещички." },
  { id: "zvonar", name: "Звонарь", maxRarity: 3, price: 150, about: "Звенит возле редких вещичек — и артефактов.", boost: { 1: 0.7, 2: 1.7 } },
  { id: "chuyka", name: "Чуйка", maxRarity: 4, price: 600, about: "Настоящий прибор искателя: находит очень редкие вещички.", boost: { 1: 0.5, 2: 1.6, 3: 2.2 } },
  { id: "veshichkometr", name: "Вещичкометр", maxRarity: 5, price: 2000, about: "Ловит даже легендарные вещички — те, о которых только шепчутся.", boost: { 1: 0.4, 3: 2.6, 4: 3 } },
];

/** старые id детекторов → новые (чтобы купленное не пропало из сохранений) */
export const DETECTOR_RENAMES: Record<string, string> = { anomalometr: "veshichkometr" };

export const getDetector = (id: string) => DETECTORS.find((d) => d.id === id) || DETECTORS[0];
