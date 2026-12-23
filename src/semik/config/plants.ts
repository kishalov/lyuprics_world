/* =====================================================================
   СЕМИК И ЖИВОЙ САД — РАСТЕНИЯ
   shape — какой рисунок взять (src/components/semik/art/plants.ts),
   c — его цвета. Новое растение = новая строка здесь + упоминание в биоме.
   low: true — низкое (трава, мох): печётся в землю и не качается.
   ===================================================================== */

export interface PlantDef {
  shape: string;
  /** основной, второй и третий цвет рисунка */
  c: [string, string?, string?];
  low?: boolean;
  /** цвет свечения (ночные растения) */
  glow?: string;
}

export const PLANTS = {
  // весна
  "grass-spring": { shape: "tuft", c: ["#7fb04a", "#a3c95f"], low: true },
  clover: { shape: "clover", c: ["#4f9a5b", "#8cc474"], low: true },
  "daisy-small": { shape: "daisies", c: ["#fffaf0", "#f2b83c", "#6fa348"], low: true },
  daisy: { shape: "daisy", c: ["#fffaf0", "#f2b83c", "#5a9a4a"] },
  tulip: { shape: "tulip", c: ["#e87a6c", "#f4a896", "#5a9a4a"] },
  "bush-spring": { shape: "bush", c: ["#66b183", "#8fd0a0", "#f3a9b8"] },
  sprig: { shape: "sprig", c: ["#4aa886", "#3f8062"] },
  // грибная роща
  "grass-ochre": { shape: "tuft", c: ["#b08b3a", "#d1ac52"], low: true },
  "moss-ochre": { shape: "moss", c: ["#8c9446", "#aab25a"], low: true },
  "shroom-tiny": { shape: "tinyshrooms", c: ["#e0903e", "#f8e6c4"], low: true },
  "shroom-red": { shape: "mushroom", c: ["#cf5b45", "#f8e9cf", "#fffaf0"] },
  "shroom-gold": { shape: "mushroom", c: ["#e2a53a", "#f8e9cf", "#f9d98a"] },
  "shroom-plum": { shape: "mushroom", c: ["#9a6a8c", "#f3e2d0", "#d7b3cf"] },
  fern: { shape: "fern", c: ["#7b9a45", "#5f7d38"] },
  "bush-amber": { shape: "bush", c: ["#c98a3e", "#e3ad58", "#c9503c"] },
  // ветреные холмы
  "grass-gold": { shape: "tuft", c: ["#b3a93f", "#d5ca5c"], low: true },
  "daisy-gold": { shape: "daisies", c: ["#f8df76", "#c9803a", "#9a9a3c"], low: true },
  "tall-grass": { shape: "tallgrass", c: ["#a9a83e", "#cdbf55", "#87923a"] },
  dandelion: { shape: "dandelion", c: ["#fffdf6", "#e9dfc6", "#8a9a44"] },
  pampas: { shape: "pampas", c: ["#f1dcae", "#d8b878", "#a3a046"] },
  poppy: { shape: "tulip", c: ["#e2933c", "#f3bc6a", "#8a9a44"] },
  // дождливая низина
  "moss-teal": { shape: "moss", c: ["#3f9384", "#63b5a2"], low: true },
  puddle: { shape: "puddle", c: ["#8fd0dc", "#c9eef2"], low: true },
  "grass-teal": { shape: "tuft", c: ["#3c9a8a", "#6cc0ac"], low: true },
  reed: { shape: "reed", c: ["#7d5240", "#3f9384", "#5cb09b"] },
  lotus: { shape: "lotus", c: ["#f2b3c6", "#fbe0e6", "#3f9384"] },
  "drop-leaf": { shape: "sprig", c: ["#58b7b0", "#357f86"] },
  "bell-blue": { shape: "bells", c: ["#7fa4dd", "#c8dcf5", "#3f9384"] },
  // ночная поляна
  "grass-night": { shape: "tuft", c: ["#4c5aa0", "#6f78c0"], low: true },
  "moss-night": { shape: "moss", c: ["#45468c", "#6260aa"], low: true },
  "dots-night": { shape: "tinyshrooms", c: ["#7de3d2", "#d9fff4"], low: true, glow: "#7de3d2" },
  "shroom-glow": { shape: "mushroom", c: ["#5fd0d8", "#d8f2f0", "#d9fff4"], glow: "#66e0e0" },
  "shroom-violet": { shape: "mushroom", c: ["#b07ae0", "#e8dcf5", "#f0d4ff"], glow: "#c08af0" },
  "bell-glow": { shape: "bells", c: ["#f3d56a", "#fff4bd", "#4f62a8"], glow: "#ffe27a" },
  "moon-flower": { shape: "daisy", c: ["#cfc2ff", "#fff0a8", "#4f62a8"], glow: "#b9a8ff" },
  "fern-night": { shape: "fern", c: ["#7a94dc", "#5e78c4"] },
  // семена-сюрпризы: Семик сам не знает, что вырастет
  cherry: { shape: "bush", c: ["#5f9e58", "#86bf72", "#d13b4a"] },
  pitaya: { shape: "pitaya", c: ["#5aa06a", "#e85c92", "#a9d57c"] },
  rogalik: { shape: "rogalik", c: ["#8a5fb8", "#b48ad8", "#5a9a5a"] },
  "heart-berry": { shape: "heartberry", c: ["#e6b23a", "#f5d277", "#4aa886"] },
} satisfies Record<string, PlantDef>;

export type PlantId = keyof typeof PLANTS;
export const getPlant = (id: string): PlantDef => (PLANTS as Record<string, PlantDef>)[id];

/** могут вырасти где угодно, очень редко */
export const SURPRISES: PlantId[] = ["cherry", "pitaya", "rogalik", "heart-berry"];
export const SURPRISE_CHANCE = 0.05;
