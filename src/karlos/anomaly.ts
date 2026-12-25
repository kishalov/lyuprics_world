/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — МИНИ-ИГРА «ВЫТАЩИТЬ ВЕЩИЧКУ»
   Держишь — вещичка ползёт наружу, но аномалия раздражается. Отпустил —
   успокаивается, а вещичка чуть сползает назад. Время от времени она
   злится (сначала предупреждает): тянуть в этот момент очень опасно.
   Только правила, без рисования: экран — AnomalyGame.tsx.
   ===================================================================== */

export type Mood = "calm" | "warn" | "angry";
export type Tier = 1 | 2 | 3;

export interface Pull {
  tier: Tier;
  /** 0…1: насколько вытащена вещичка и насколько раздражена аномалия */
  out: number;
  rage: number;
  mood: Mood;
  /** сколько секунд осталось до смены настроения */
  left: number;
  end: null | "won" | "burst";
}

/** pull — вещички за секунду, rage — раздражение за секунду, calm — сколько длится затишье, warn — предупреждение */
const TUNE: Record<Tier, { pull: number; rage: number; calm: [number, number]; warn: number; angry: [number, number] }> = {
  1: { pull: 0.26, rage: 0.3, calm: [1.6, 2.8], warn: 0.75, angry: [0.7, 1] },
  2: { pull: 0.22, rage: 0.36, calm: [1.2, 2.3], warn: 0.6, angry: [0.8, 1.2] },
  3: { pull: 0.19, rage: 0.42, calm: [0.9, 1.9], warn: 0.48, angry: [0.9, 1.4] },
};
const ANGRY_RAGE = 5;
const COOL = 0.55;
const SLIP = 0.035;

const between = ([a, b]: [number, number], r: number) => a + (b - a) * r;

export const newPull = (tier: Tier): Pull => ({ tier, out: 0, rage: 0, mood: "calm", left: TUNE[tier].calm[1], end: null });

export function stepPull(p: Pull, dt: number, holding: boolean, random: () => number = Math.random): Pull {
  if (p.end) return p;
  const t = TUNE[p.tier];
  let { out, rage, mood, left } = p;
  left -= dt;
  if (left <= 0) {
    if (mood === "calm") [mood, left] = ["warn", t.warn];
    else if (mood === "warn") [mood, left] = ["angry", between(t.angry, random())];
    else [mood, left] = ["calm", between(t.calm, random())];
  }
  if (holding) {
    out += t.pull * dt;
    rage += t.rage * dt * (mood === "angry" ? ANGRY_RAGE : 1);
  } else {
    out -= SLIP * dt;
    rage -= COOL * dt;
  }
  out = Math.min(1, Math.max(0, out));
  rage = Math.min(1, Math.max(0, rage));
  return { ...p, out, rage, mood, left, end: rage >= 1 ? "burst" : out >= 1 ? "won" : null };
}
