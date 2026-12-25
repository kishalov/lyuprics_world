"use client";
/* Экран боя. Правила — src/karlos/fight.ts и blow / finishFight в engine.ts */

import { useEffect, useRef, type ReactNode } from "react";
import type { Card } from "@/karlos/cards";
import type { Run } from "@/karlos/engine";
import { damageTo, type Blow } from "@/karlos/fight";
import { getWeapon, HITS } from "@/karlos/gear";
import GearIcon from "./GearIcon";

/** пауза перед ударом врага и после конца боя */
const ENEMY_MS = 950;
const END_MS = 1100;

const SAY: Record<Blow["who"], Record<Blow["kind"], string[]>> = {
  hero: {
    miss: ["Карлос промахнулся и сделал вид, что разминается.", "Удар пришёлся по воздуху. Воздуху больно."],
    hit: ["Карлос попал!", "Есть! Попал куда целился. Почти.", "Удар вышел что надо."],
    crit: ["Меткий удар! Карлос сам удивился.", "Прямо в слабое место! Урон вдвое больше."],
  },
  enemy: {
    miss: ["Враг промахнулся.", "Карлос успел пригнуться.", "Враг споткнулся и никуда не попал."],
    hit: ["Враг попал. Обидно.", "Ай! Карлос пропустил удар.", "Больно, но терпимо."],
    crit: [""],
  },
};
const line = (b: Blow, n: number) => {
  const list = SAY[b.who][b.kind];
  return list[n % list.length];
};

export default function FightGame({ run, card, paused, face, onBlow, onEnd }: { run: Run; card: Card; paused: boolean; face: ReactNode; onBlow: () => void; onEnd: () => void }) {
  const f = run.fight!;
  const weapon = getWeapon(run.weapon);
  const [min, max] = damageTo(card, weapon);
  const act = useRef({ onBlow, onEnd });
  useEffect(() => {
    act.current = { onBlow, onEnd };
  });
  const mine = f.turn === "hero";

  // враг бьёт сам; пока открыт инвентарь, бой ждёт
  useEffect(() => {
    if (paused || f.turn === "hero") return;
    const t = window.setTimeout(() => (f.turn === "enemy" ? act.current.onBlow() : act.current.onEnd()), f.turn === "enemy" ? ENEMY_MS : END_MS);
    return () => window.clearTimeout(t);
  }, [f.turn, f.n, paused]);

  // пробел — удар
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== "Space" || paused) return;
      e.preventDefault();
      if (!e.repeat && mine) act.current.onBlow();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [mine, paused]);

  const b = f.last;
  const hit = b && b.kind !== "miss";
  const text =
    f.turn === "won" ? `${card.name} повержен!` : f.turn === "lost" ? "Карлос упал…" : b ? line(b, f.n) : "Карлос бьёт первым.";
  const trait = card.weak === weapon.hit ? HITS[weapon.hit].weak : card.tough === weapon.hit ? "к такому привык" : null;

  return (
    <div className="kar-pull kar-fight">
      <div className="kar-text">
        <p key={f.n} role="status">{text}</p>
      </div>
      <div className="kar-table">
        <div
          className={`kar-card kar-front kar-foe ${f.turn === "won" ? "down" : hit && b.who === "hero" ? "hurt" : b?.who === "enemy" ? "lunge" : ""}`}
          key={f.n}
        >
          {face}
          <div className="kar-name">
            <b>{card.name}</b>
            <div className="kar-hp" role="img" aria-label={`Здоровье врага: ${f.hp} из ${f.max}`}>
              <i style={{ width: `${(f.hp / f.max) * 100}%` }} />
              <span>{f.hp} / {f.max}</span>
            </div>
          </div>
        </div>
        {b?.who === "hero" && (
          <div key={`d${f.n}`} className={`kar-hit ${b.kind}`} aria-hidden="true">{hit ? `−${b.dmg}` : "мимо"}</div>
        )}
      </div>
      <div className="kar-btns one kar-strike">
        <button type="button" className="game-btn primary" disabled={!mine} onClick={onBlow}>
          <GearIcon id={weapon.id} size={38} />
          {mine ? "Ударить" : f.turn === "enemy" ? "Ход врага" : "Бой окончен"}
        </button>
        <small>
          {weapon.name}: урон {min === max ? min : `${min}–${max}`}{trait && `, враг ${trait}`}
        </small>
      </div>
    </div>
  );
}
