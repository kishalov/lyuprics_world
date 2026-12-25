/* 1000 жизней Карлоса — какой звук на что: сравнивает состояние до хода и после */

import { currentCard, type Run } from "./engine";
import { getWeapon, type Hit } from "./gear";
import type { Mode } from "./music";

export type Sound =
  | "deal" | "swipe" | "nope" | "steps" | "enemy" | "anomaly" | "hello"
  | "coins" | "pay" | "heal" | "hurt" | "rest" | "tired"
  | "item" | "twin" | "weapon" | "detector" | "quest" | "burst"
  | `hit-${Hit}` | "crit" | "miss" | "struck" | "win" | "death" | "newlife"
  | "open" | "close" | "equip";

export const modeOf = (r: Run): Mode => (r.phase === "fight" ? "fight" : r.phase === "anomaly" ? "anomaly" : r.phase === "dead" || r.phase === "over" ? "end" : "road");

export function soundsOf(was: Run, now: Run): Sound[] {
  if (was === now) return [];
  if (now.life !== was.life || (was.phase === "over" && now.phase === "card")) return ["newlife"];
  if (now.phase === "dead" || now.phase === "over") return was.phase === now.phase ? [] : ["death"];
  if (now.weapon !== was.weapon && now.step === was.step && now.phase === was.phase) return ["equip"];
  if (now.detector !== was.detector && now.step === was.step && now.phase === was.phase) return ["equip"];

  if (now.phase === "fight") {
    const b = now.fight?.last;
    if (!b || was.phase !== "fight" || now.fight?.n === was.fight?.n) return [];
    if (b.kind === "miss") return ["miss"];
    const hit: Sound = b.who === "enemy" ? "struck" : (`hit-${getWeapon(now.weapon).hit}` as Sound);
    return [hit, ...(b.kind === "crit" ? (["crit"] as Sound[]) : [])];
  }
  if (now.phase === "anomaly") return [];

  const out: Sound[] = [];
  if (now.phase === "result" && was.phase !== "result") {
    const r = now.result!;
    if (was.phase === "fight") out.push("win");
    if (was.phase === "anomaly" && now.health < was.health) out.push("burst");
    else if (now.health < was.health) out.push("hurt");
    if (r.items.length) out.push(r.items.length > 1 ? "twin" : "item");
    if (r.weapon) out.push("weapon");
    if (r.detector) out.push("detector");
  } else if (now.health < was.health) out.push("hurt");
  if (now.flags.length > was.flags.length) out.push("quest");
  if (now.health > was.health) out.push("heal");
  if (now.stamina > was.stamina) out.push("rest");
  if (now.coins > was.coins) out.push("coins");
  if (now.coins < was.coins) out.push("pay");
  if (now.place !== was.place) out.push("steps");
  else if (now.stamina < was.stamina && !out.length) out.push("tired");
  // новая карточка: шорох и намёк на то, кто на ней
  if (now.step !== was.step) {
    out.push("deal");
    const type = currentCard(now).type;
    if (type === "enemy") out.push("enemy");
    if (type === "anomaly") out.push("anomaly");
    if (type === "npc") out.push("hello");
  }
  return out;
}
