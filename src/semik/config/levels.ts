/* =====================================================================
   СЕМИК И ЖИВОЙ САД — УРОВНИ
   Уровни открываются по порядку. Размер — в клетках для лежачего экрана;
   на телефоне стоя поле поворачивается (w и h меняются местами).
   ===================================================================== */

export interface Level {
  id: string;
  biome: string;
  size: { w: number; h: number };
  /** какую долю поля озеленить */
  goal: number;
  /** существо → сколько */
  creatures: Record<string, number>;
  /** общий множитель скорости существ */
  pace: number;
}

export const LEVELS: Level[] = [
  { id: "spring-1", biome: "spring", size: { w: 28, h: 17 }, goal: 0.9, pace: 0.9, creatures: { "snail-daisy": 2 } },
  { id: "spring-2", biome: "spring", size: { w: 30, h: 18 }, goal: 0.9, pace: 1, creatures: { "snail-daisy": 3 } },
  { id: "spring-3", biome: "spring", size: { w: 32, h: 20 }, goal: 0.9, pace: 1.1, creatures: { "snail-daisy": 4 } },

  { id: "mushroom-1", biome: "mushroom", size: { w: 30, h: 18 }, goal: 0.9, pace: 0.9, creatures: { "hopper-ginger": 1, "snail-amber": 2 } },
  { id: "mushroom-2", biome: "mushroom", size: { w: 32, h: 20 }, goal: 0.9, pace: 1, creatures: { "hopper-ginger": 2, "snail-amber": 2 } },
  { id: "mushroom-3", biome: "mushroom", size: { w: 34, h: 21 }, goal: 0.9, pace: 1, creatures: { "hopper-ginger": 3, "snail-amber": 2 } },

  { id: "hills-1", biome: "hills", size: { w: 32, h: 20 }, goal: 0.9, pace: 0.9, creatures: { "puff-gold": 2 } },
  { id: "hills-2", biome: "hills", size: { w: 34, h: 21 }, goal: 0.9, pace: 1, creatures: { "puff-gold": 3 } },
  { id: "hills-3", biome: "hills", size: { w: 36, h: 22 }, goal: 0.9, pace: 1, creatures: { "puff-gold": 4, "snail-amber": 1 } },

  { id: "lowland-1", biome: "lowland", size: { w: 32, h: 20 }, goal: 0.9, pace: 0.9, creatures: { "mole-marsh": 2, "cloud-rain": 1 } },
  { id: "lowland-2", biome: "lowland", size: { w: 34, h: 21 }, goal: 0.9, pace: 1, creatures: { "mole-marsh": 2, "cloud-rain": 2 } },
  { id: "lowland-3", biome: "lowland", size: { w: 36, h: 22 }, goal: 0.9, pace: 1, creatures: { "mole-marsh": 3, "cloud-rain": 2 } },

  { id: "night-1", biome: "night", size: { w: 34, h: 21 }, goal: 0.9, pace: 0.9, creatures: { "snail-moon": 2, "hopper-glow": 1, "puff-night": 1 } },
  { id: "night-2", biome: "night", size: { w: 36, h: 22 }, goal: 0.9, pace: 1, creatures: { "snail-moon": 2, "hopper-glow": 1, "puff-night": 1, "mole-night": 1 } },
  { id: "night-3", biome: "night", size: { w: 38, h: 24 }, goal: 0.9, pace: 1, creatures: { "snail-moon": 2, "hopper-glow": 2, "puff-night": 1, "mole-night": 1, "cloud-lilac": 1 } },
];

export const getLevel = (id: string) => LEVELS.find((l) => l.id === id) || LEVELS[0];
/** номер уровня внутри своего биома: 1, 2, 3… */
export const levelNo = (l: Level) => LEVELS.filter((x) => x.biome === l.biome).indexOf(l) + 1;
