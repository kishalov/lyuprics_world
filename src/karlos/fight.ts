/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — БОЙ
   Пошаговый: удар Карлоса, удар врага — и так, пока у кого-то не
   кончится здоровье. Исход зависит от оружия и врага:
     урон оружия — случайный от и до, по слабому месту больше на BONUS,
     по защите меньше на BONUS (но не меньше 1);
     изредка — промах или меткий удар (вдвое сильнее).
   Здесь только правила, экран — src/components/karlos/FightGame.tsx.
   ===================================================================== */

import type { Card } from "./cards";
import type { Weapon } from "./gear";

export const BONUS = 1;
const HERO = { miss: 0.1, crit: 0.12 };
const ENEMY = { miss: 0.22 };

export interface Blow {
  who: "hero" | "enemy";
  dmg: number;
  kind: "miss" | "hit" | "crit";
}
export interface Fight {
  hp: number;
  max: number;
  /** чей ход; won / lost — бой окончен */
  turn: "hero" | "enemy" | "won" | "lost";
  last: Blow | null;
  /** сколько ударов уже было */
  n: number;
}

export const newFight = (enemy: Card): Fight => ({ hp: enemy.hp || 4, max: enemy.hp || 4, turn: "hero", last: null, n: 0 });

const between = ([a, b]: [number, number], r: number) => a + Math.floor(r * (b - a + 1));

/** урон оружия по этому врагу, от и до */
export function damageTo(enemy: Card, w: Weapon): [number, number] {
  const k = enemy.weak === w.hit ? BONUS : enemy.tough === w.hit ? -BONUS : 0;
  return [Math.max(1, w.dmg[0] + k), Math.max(1, w.dmg[1] + k)];
}

export function heroBlow(enemy: Card, w: Weapon, random: () => number): Blow {
  const r = random();
  const dmg = between(damageTo(enemy, w), random());
  if (r < HERO.miss) return { who: "hero", dmg: 0, kind: "miss" };
  return r > 1 - HERO.crit ? { who: "hero", dmg: dmg * 2, kind: "crit" } : { who: "hero", dmg, kind: "hit" };
}

export function enemyBlow(enemy: Card, random: () => number): Blow {
  const r = random();
  const dmg = between(enemy.dmg || [1, 1], random());
  return r < ENEMY.miss ? { who: "enemy", dmg: 0, kind: "miss" } : { who: "enemy", dmg, kind: "hit" };
}
