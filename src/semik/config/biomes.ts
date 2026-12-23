/* =====================================================================
   СЕМИК И ЖИВОЙ САД — БИОМЫ
   Палитра, растения (id → вес: чем больше, тем чаще) и атмосфера.
   ===================================================================== */

import type { PlantId } from "./plants";

export type Ambient = "pollen" | "spores" | "wind" | "drizzle" | "fireflies";

export interface Biome {
  id: string;
  name: string;
  text: string;
  /** пустая земля, её пятна и штрихи */
  soil: [string, string, string];
  /** сад: основной цвет, светлые пятна, тёмная кромка */
  garden: [string, string, string];
  /** заросли вокруг поляны: основной и светлый */
  hedge: [string, string];
  low: Partial<Record<PlantId, number>>;
  tall: Partial<Record<PlantId, number>>;
  ambient: Ambient;
  night?: boolean;
  /** порывы ветра: раз во сколько секунд, сколько длятся, сила */
  gusts?: { every: number; last: number; power: number };
  /** музыка: основной тон (Гц) и ступени лада в полутонах */
  tone: { root: number; scale: number[]; noise?: "wind" | "rain" | "night" };
}

export const BIOMES: Biome[] = [
  {
    id: "spring",
    name: "Весенняя поляна",
    text: "Тихое место, чтобы посадить первые ростки.",
    soil: ["#e8dcb4", "#ded0a2", "#b9a676"],
    garden: ["#a9d27a", "#bfe08e", "#7fb35a"],
    hedge: ["#5fae7c", "#83cb98"],
    low: { "grass-spring": 5, clover: 3, "daisy-small": 3 },
    tall: { daisy: 5, tulip: 2, "bush-spring": 2, sprig: 2 },
    ambient: "pollen",
    tone: { root: 261.6, scale: [0, 2, 4, 7, 9] },
  },
  {
    id: "mushroom",
    name: "Грибная роща",
    text: "Здесь пахнет мхом, а грибы не любят стоять на месте.",
    soil: ["#ddb98a", "#d0a873", "#a37a4c"],
    garden: ["#c9b456", "#dcc970", "#98893a"],
    hedge: ["#a9713a", "#c98f4e"],
    low: { "grass-ochre": 3, "moss-ochre": 4, "shroom-tiny": 3 },
    tall: { "shroom-red": 4, "shroom-gold": 4, "shroom-plum": 3, fern: 4, "bush-amber": 2 },
    ambient: "spores",
    tone: { root: 220, scale: [0, 3, 5, 7, 10] },
  },
  {
    id: "hills",
    name: "Ветреные холмы",
    text: "Ветер приносит сюда семена и пуховиков.",
    soil: ["#ecdfb0", "#e2d198", "#bda761"],
    garden: ["#ccc65c", "#ded97c", "#9c9a3e"],
    hedge: ["#9fa445", "#c0c264"],
    low: { "grass-gold": 6, "daisy-gold": 3 },
    tall: { "tall-grass": 5, dandelion: 4, pampas: 3, poppy: 2 },
    ambient: "wind",
    gusts: { every: 9, last: 2.6, power: 3.2 },
    tone: { root: 293.7, scale: [0, 2, 5, 7, 9], noise: "wind" },
  },
  {
    id: "lowland",
    name: "Дождливая низина",
    text: "Под ногами хлюпает, а под землёй кто-то копошится.",
    soil: ["#c3cfc4", "#b2c1b8", "#849a92"],
    garden: ["#76c4ae", "#94d8c2", "#4c9988"],
    hedge: ["#3d8a88", "#5ba8a2"],
    low: { "moss-teal": 4, puddle: 2, "grass-teal": 4 },
    tall: { reed: 4, lotus: 3, "drop-leaf": 3, "bell-blue": 3 },
    ambient: "drizzle",
    tone: { root: 233.1, scale: [0, 2, 3, 7, 9], noise: "rain" },
  },
  {
    id: "night",
    name: "Ночная поляна",
    text: "Когда темнеет, сад начинает светиться сам.",
    soil: ["#4a4677", "#423e6c", "#6d68a0"],
    garden: ["#4f66a6", "#6079bb", "#39498a"],
    hedge: ["#2c2a5c", "#3d3a78"],
    low: { "grass-night": 4, "moss-night": 3, "dots-night": 3 },
    tall: { "shroom-glow": 4, "shroom-violet": 3, "bell-glow": 3, "moon-flower": 4, "fern-night": 3 },
    ambient: "fireflies",
    night: true,
    gusts: { every: 14, last: 2.2, power: 2.2 },
    tone: { root: 196, scale: [0, 2, 3, 7, 10], noise: "night" },
  },
];

export const getBiome = (id: string) => BIOMES.find((b) => b.id === id) || BIOMES[0];
