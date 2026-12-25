/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — ПРАВИЛА
   Без React и рисования. Состояние — обычный объект: каждая функция
   возвращает новый, поэтому игру можно сохранить на любой карточке.

   Ход: карточка → свайп (choose) → «что случилось» (фаза result) или
   мини-игра (фаза anomaly) или бой (фаза fight) → следующая карточка (next).
   В каждом месте несколько событий, затем развилка на соседние места.
   ===================================================================== */

import { ITEMS, getItem, type Rarity } from "@/game/items";
import { nextRandom } from "@/semik/random";
import { CARDS, ENDINGS, getCard, type Card, type CardType, type Choice, type Fx, type Outcome, type Side, type Stat } from "./cards";
import { FIRST_DETECTOR, getDetector } from "./detectors";
import { enemyBlow, heroBlow, newFight, type Fight } from "./fight";
import { FIRST_WEAPON, getWeapon } from "./gear";
import { getPlace, neighbours, START } from "./places";

export const LIVES = 1000;
export const MAX = 10;
const FIRST = { health: 10, stamina: 8, coins: 3 };
/** сколько событий в одном месте до развилки */
const STAY: [number, number] = [2, 4];
/** сколько последних карточек не повторять */
const MEMORY = 9;
/** сколько здоровья отнимает лопнувшая аномалия */
const BURST: Record<1 | 2 | 3, number> = { 1: 2, 2: 3, 3: 4 };
/** шансы редкостей вещичек в аномалии; детектор отсекает то, что выше его потолка, и сдвигает шансы (boost) */
const RARITY: Record<1 | 2 | 3, Partial<Record<Rarity, number>>> = {
  1: { 1: 60, 2: 32, 3: 8, 4: 2 },
  2: { 1: 20, 2: 42, 3: 28, 4: 10, 5: 2 },
  3: { 2: 20, 3: 42, 4: 28, 5: 10 },
};
/** сколько монет дают за вещичку */
export const PRICE: Record<Rarity, number> = { 1: 2, 2: 4, 3: 7, 4: 12, 5: 25 };

export type Phase = "card" | "result" | "anomaly" | "fight" | "dead" | "over";

export interface Run {
  /** какая по счёту жизнь, с 1 */
  life: number;
  health: number;
  stamina: number;
  coins: number;
  /** находки — id вещичек, одинаковые могут повторяться */
  bag: string[];
  weapons: string[];
  /** оружие в руке */
  weapon: string;
  detectors: string[];
  /** детектор, с которым Карлос идёт к аномалии */
  detector: string;
  fight: Fight | null;
  flags: string[];
  used: string[];
  recent: string[];
  place: string;
  from: string | null;
  /** событий осталось до развилки */
  stay: number;
  days: number;
  visited: string[];
  card: string;
  /** для развилки: куда ведут левая и правая тропы */
  ways: [string, string] | null;
  phase: Phase;
  result: { text: string; fx: Fx; items: string[]; weapon?: string; detector?: string } | null;
  ending: string;
  /** номер карточки — чтобы экран знал, что она новая */
  step: number;
  rnd: number;
}

const roll = (s: Run) => nextRandom(s);
const pick = <T,>(s: Run, list: T[]): T => list[Math.floor(roll(s) * list.length)];
const clone = (s: Run): Run => structuredClone(s);

export function newLife(life: number, seed: number): Run {
  const s: Run = {
    life, ...FIRST, bag: [], weapons: [FIRST_WEAPON], weapon: FIRST_WEAPON, detectors: [FIRST_DETECTOR], detector: FIRST_DETECTOR, fight: null, flags: [], used: [], recent: [], place: START, from: null, stay: 3, days: 1, visited: [START],
    card: "", ways: null, phase: "card", result: null, ending: "", step: 0, rnd: seed | 0,
  };
  draw(s);
  return s;
}

/* ---------- какая карточка следующая ---------- */
const fits = (s: Run, c: Card) =>
  (!c.places || c.places.includes(s.place)) &&
  (!c.if || s.flags.includes(c.if)) &&
  (!c.ifNot || !s.flags.includes(c.ifNot)) &&
  (!c.needBag || s.bag.length > 0) &&
  (!c.noWeapon || !s.weapons.includes(c.noWeapon)) &&
  (!c.noDetector || !s.detectors.includes(c.noDetector)) &&
  (!(c.right.weapon || c.right.detector) || canChoose(s, c.right)) &&
  (!c.once || !s.used.includes(c.id));

function draw(s: Run) {
  s.step++;
  s.phase = "card";
  s.result = null;
  s.ways = null;
  const all = CARDS.filter((c) => fits(s, c));
  const urgent = all.find((c) => c.urgent);
  if (!urgent && s.stay <= 0) {
    // куда только что пришли — туда сразу не зовём, если есть другие дороги
    let near = neighbours(s.place);
    if (near.length > 2) near = near.filter((id) => id !== s.from);
    const a = pick(s, near);
    const b = pick(s, near.filter((id) => id !== a));
    s.ways = [a, b];
    s.card = "travel";
    return;
  }
  s.stay--;
  const fresh = all.filter((c) => !s.recent.includes(c.id));
  const pool = fresh.length ? fresh : all;
  let next = urgent;
  if (!next) {
    const deck = getPlace(s.place).deck;
    const types = (Object.keys(deck) as CardType[]).filter((t) => pool.some((c) => c.type === t));
    let k = roll(s) * types.reduce((n, t) => n + deck[t], 0);
    const type = types.find((t) => (k -= deck[t]) < 0) || types[0];
    next = pick(s, pool.filter((c) => c.type === type).flatMap((c) => Array<Card>(c.often || 1).fill(c)));
  }
  s.card = next.id;
  s.used = [...new Set([...s.used, next.id])];
  s.recent = [next.id, ...s.recent].slice(0, MEMORY);
}

/** карточка на экране; развилка собирается из двух соседних мест */
export function currentCard(s: Run): Card {
  if (s.card !== "travel" || !s.ways) return getCard(s.card) || CARDS[0];
  const [a, b] = s.ways.map(getPlace);
  const way = (p: typeof a): Choice => ({ label: p.name, fx: { stamina: -p.cost } });
  return { id: "travel", type: "path", name: "Развилка", text: `Налево — ${a.ahead}. Направо — ${b.ahead}.`, left: way(a), right: way(b) };
}

/* ---------- выбор ---------- */
/** хватает ли монет на этот выбор */
export const canChoose = (s: Run, c: Choice) => s.coins + (c.fx?.coins || 0) >= 0;

/** какие показатели может изменить выбор — для точек-подсказок при свайпе */
export function touches(c: Choice): Stat[] {
  const set = new Set<Stat>();
  for (const o of [c, ...(c.roll || [])]) for (const k of Object.keys(o.fx || {}) as Stat[]) set.add(k);
  if (c.go === "fight") for (const k of ["health", "coins"] as Stat[]) set.add(k);
  if (c.go === "anomaly") set.add("health");
  if (c.go === "sell-all" || c.go === "sell-best") set.add("coins");
  return [...set];
}

/** применить изменения; возвращает то, что изменилось на самом деле */
function apply(s: Run, fx: Fx): Fx {
  const was = { health: s.health, stamina: s.stamina, coins: s.coins };
  let health = s.health + (fx.health || 0);
  const stamina = s.stamina + (fx.stamina || 0);
  // выносливость кончилась — дальше идём за счёт здоровья
  if (stamina < 0) health += stamina;
  s.health = Math.max(0, Math.min(MAX, health));
  s.stamina = Math.max(0, Math.min(MAX, stamina));
  s.coins = Math.max(0, s.coins + (fx.coins || 0));
  const real: Fx = {};
  for (const k of ["health", "stamina", "coins"] as Stat[]) if (s[k] !== was[k]) real[k] = s[k] - was[k];
  return real;
}

function die(s: Run, type: CardType) {
  s.ending = pick(s, ENDINGS[type]);
  s.phase = s.life >= LIVES ? "over" : "dead";
}

/** показать, что случилось, или сразу перейти к следующей карточке */
function settle(s: Run, text: string | undefined, fx: Fx, got: { items?: string[]; weapon?: string; detector?: string } = {}) {
  const { items = [], weapon, detector } = got;
  const real = apply(s, fx);
  s.bag.push(...items);
  if (weapon && !s.weapons.includes(weapon)) {
    s.weapons.push(weapon);
    // новое оружие сильнее — сразу в руку; поменять можно в инвентаре
    if (power(weapon) > power(s.weapon)) s.weapon = weapon;
  }
  if (detector && !s.detectors.includes(detector)) {
    s.detectors.push(detector);
    if (getDetector(detector).zone > getDetector(s.detector).zone) s.detector = detector;
  }
  if (text) {
    s.result = { text, fx: real, items, weapon, detector };
    s.phase = "result";
  } else if (s.health <= 0) die(s, currentCard(s).type);
  else draw(s);
}

export function choose(state: Run, side: Side): Run {
  if (state.phase !== "card") return state;
  const card = currentCard(state);
  const c = card[side];
  if (!canChoose(state, c)) return state;
  const s = clone(state);
  if (c.set && !s.flags.includes(c.set)) s.flags.push(c.set);
  if (c.unset) s.flags = s.flags.filter((f) => f !== c.unset);

  if (s.ways) {
    const to = s.ways[side === "left" ? 0 : 1];
    apply(s, c.fx || {});
    if (s.health <= 0) {
      die(s, "path");
      return s;
    }
    s.from = s.place;
    s.place = to;
    s.days++;
    if (!s.visited.includes(to)) s.visited.push(to);
    s.stay = STAY[0] + Math.floor(roll(s) * (STAY[1] - STAY[0] + 1));
    draw(s);
    return s;
  }

  if (c.go === "anomaly") s.phase = "anomaly";
  else if (c.go === "fight") {
    s.fight = newFight(card);
    s.phase = "fight";
  } else if (c.go === "sell-all") {
    const sum = s.bag.reduce((n, id) => n + worth(id), 0);
    s.bag = [];
    settle(s, "Дусоч разглядывал каждую вещичку на свет, цокал языком и в конце концов заплатил не торгуясь.", { coins: sum });
  } else if (c.go === "sell-best") {
    const best = [...s.bag].sort((a, b) => worth(b) - worth(a))[0];
    s.bag.splice(s.bag.indexOf(best), 1);
    settle(s, `${getItem(best)?.name || "Вещичка"} отправилась в карман плаща. — Ты этого не продавал, я этого не покупал, — сказал Радуч.`, { coins: worth(best) * 2 });
  } else if (c.roll) {
    let k = roll(s) * c.roll.reduce((n, o) => n + o.w, 0);
    const o = c.roll.find((x) => (k -= x.w) < 0) || c.roll[0];
    settle(s, o.text, o.fx || {}, gets(o));
  } else settle(s, c.text, c.fx || {}, gets(c));
  return s;
}

const gets = (o: Outcome) => ({ items: o.item ? [o.item] : [], weapon: o.weapon, detector: o.detector });
const power = (id: string) => getWeapon(id).dmg[0] + getWeapon(id).dmg[1];

export const worth = (id: string) => PRICE[getItem(id)?.rarity || 1];
export const tierOf = (s: Run) => currentCard(s).tier || 1;

/** шансы редкостей для этой аномалии с этим детектором */
export function odds(tier: 1 | 2 | 3, detector: string): [Rarity, number][] {
  const d = getDetector(detector);
  return (Object.entries(RARITY[tier]).map(([r, w]) => [Number(r), w]) as [Rarity, number][])
    .filter(([r]) => r <= d.maxRarity)
    .map(([r, w]) => [r, w * (d.boost?.[r] ?? 1)]);
}
function catchItem(s: Run, tier: 1 | 2 | 3): string {
  const w = odds(tier, s.detector);
  let k = roll(s) * w.reduce((n, [, x]) => n + x, 0);
  const rarity = (w.find(([, x]) => (k -= x) < 0) || w[0])[0];
  return pick(s, ITEMS.filter((i) => i.rarity === rarity)).id;
}

/** итог мини-игры: вытащил, аномалия лопнула или Карлос сам отпустил */
export function finishAnomaly(state: Run, how: "won" | "burst" | "left"): Run {
  if (state.phase !== "anomaly") return state;
  const s = clone(state);
  const tier = tierOf(s);
  if (how === "won") {
    const d = getDetector(s.detector);
    const items = [catchItem(s, tier)];
    if (roll(s) < d.twin) items.push(catchItem(s, tier));
    settle(
      s,
      items.length > 1 ? "Чпок-чпок! Из аномалии вылетели сразу две вещички. Вещичкометр довольно гудит." : "Чпок! Вещичка у Карлоса, а аномалия делает вид, что ничего не случилось.",
      {},
      { items },
    );
  } else if (how === "burst") settle(s, "Сигнал пропал, аномалия захлопнулась, и Карлоса отбросило в кусты. Кусты тоже были не рады.", { health: -BURST[tier] });
  else settle(s, "Карлос выключил детектор и отошёл на цыпочках. Аномалия сделала вид, что не заметила.", {});
  return s;
}

/* ---------- бой ---------- */
/** следующий удар: чей ход, тот и бьёт */
export function blow(state: Run): Run {
  const turn = state.fight?.turn;
  if (state.phase !== "fight" || (turn !== "hero" && turn !== "enemy")) return state;
  const s = clone(state);
  const f = s.fight!;
  const enemy = currentCard(s);
  f.n++;
  if (turn === "hero") {
    f.last = heroBlow(enemy, getWeapon(s.weapon), () => roll(s));
    f.hp = Math.max(0, f.hp - f.last.dmg);
    f.turn = f.hp > 0 ? "enemy" : "won";
  } else {
    f.last = enemyBlow(enemy, () => roll(s));
    s.health = Math.max(0, s.health - f.last.dmg);
    f.turn = s.health > 0 ? "hero" : "lost";
  }
  return s;
}

/** бой окончен: награда или конец жизни */
export function finishFight(state: Run): Run {
  const turn = state.fight?.turn;
  if (state.phase !== "fight" || (turn !== "won" && turn !== "lost")) return state;
  const s = clone(state);
  s.fight = null;
  const enemy = currentCard(s);
  if (turn === "lost") {
    die(s, "enemy");
    return s;
  }
  const d = enemy.drop;
  const weapon = d && !s.weapons.includes(d.weapon) && roll(s) < d.chance ? d.weapon : undefined;
  settle(s, weapon ? `${enemy.won} Среди них — ${getWeapon(weapon).name.toLowerCase()}!` : enemy.won || "Карлос победил.", { coins: enemy.loot || 0 }, { weapon });
  return s;
}

/** взять оружие в руку; посреди боя — нельзя */
export function equip(state: Run, id: string): Run {
  if (state.phase === "fight" || !state.weapons.includes(id) || state.weapon === id) return state;
  return { ...state, weapon: id };
}

/** взять другой детектор; пока идёт охота на вещичку — нельзя */
export function equipDetector(state: Run, id: string): Run {
  if (state.phase === "anomaly" || !state.detectors.includes(id) || state.detector === id) return state;
  return { ...state, detector: id };
}

/** после «что случилось» */
export function next(state: Run): Run {
  if (state.phase !== "result") return state;
  const s = clone(state);
  if (s.health <= 0) die(s, currentCard(s).type);
  else draw(s);
  return s;
}
