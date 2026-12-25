"use client";
/* Инвентарь Карлоса: вкладки «Оружие», «Квестовые предметы», «Находки», слоты и описание выбранного */

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CATEGORIES, getItem, RARITIES } from "@/game/items";
import { worth, type Run } from "@/karlos/engine";
import { getWeapon, HITS, QUEST_ITEMS } from "@/karlos/gear";
import ItemGlyph from "../game/ItemGlyph";
import GearIcon from "./GearIcon";

/** описания вещичек из энциклопедии: id → текст и ссылка на карточку */
export type ItemInfo = Record<string, { text: string; url: string }>;

type Tab = "weapons" | "quest" | "finds";
const TABS: { id: Tab; name: string; empty: string }[] = [
  { id: "weapons", name: "Оружие", empty: "" },
  { id: "quest", name: "Квестовые предметы", empty: "Поручений пока нет. Помогите кому-нибудь по дороге." },
  { id: "finds", name: "Находки", empty: "Пока пусто. Вещички прячутся в аномалиях." },
];
/** слотов во вкладке; если вещей больше, добавляются ряды по COLS */
const SLOTS = 12;
const COLS = 4;

interface Slot {
  id: string;
  name: string;
  icon: ReactNode;
  count?: number;
  on?: boolean;
  about: ReactNode;
}

const money = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "монета" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? "монеты" : "монет"}`;

export default function Inventory({ run, info, onEquip, onClose }: { run: Run; info: ItemInfo; onEquip: (id: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("weapons");
  const [picked, setPicked] = useState<string | null>(run.weapon);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);

  const fighting = run.phase === "fight";
  const slots: Slot[] =
    tab === "weapons"
      ? run.weapons.map((id) => {
          const w = getWeapon(id);
          const on = id === run.weapon;
          return {
            id, name: w.name, on, icon: <GearIcon id={id} />,
            about: (
              <>
                <p className="kar-inv-facts">Урон {w.dmg[0]}–{w.dmg[1]}, {HITS[w.hit].name}</p>
                <p>{w.about}</p>
                {on ? <span className="kar-inv-state">В руке</span> : (
                  <button type="button" className="game-btn primary" disabled={fighting} onClick={() => onEquip(id)}>
                    {fighting ? "Не посреди боя" : "Взять в руку"}
                  </button>
                )}
              </>
            ),
          };
        })
      : tab === "quest"
        ? QUEST_ITEMS.filter((q) => run.flags.includes(q.id)).map((q) => ({
            id: q.id, name: q.name, icon: <GearIcon id={q.id} />,
            about: <><p className="kar-inv-facts">{q.goal}</p><p>{q.about}</p></>,
          }))
        : [...new Set(run.bag)].flatMap((id) => {
            const it = getItem(id);
            if (!it) return [];
            return [{
              id, name: it.name, icon: <ItemGlyph item={it} size={54} />, count: run.bag.filter((x) => x === id).length,
              about: (
                <>
                  <p className="kar-inv-facts">{RARITIES[it.rarity].name}, {CATEGORIES[it.category].name}, стоит {money(worth(id))}</p>
                  {info[id] && <p>{info[id].text} <Link href={info[id].url} target="_blank">В энциклопедию</Link></p>}
                </>
              ),
            }];
          });
  const cells = Math.max(SLOTS, Math.ceil(slots.length / COLS) * COLS);
  const now = slots.find((x) => x.id === picked) || slots[0];

  return (
    <div className="kar-bag" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="kar-inv" role="dialog" aria-modal="true" aria-label="Инвентарь" tabIndex={-1} ref={box}>
        <div className="kar-inv-head">
          <h2>Инвентарь</h2>
          <button type="button" className="kar-ico" onClick={onClose} aria-label="Закрыть инвентарь">
            <svg viewBox="0 0 24 24"><path d="M6 6 L18 18 M18 6 L6 18" /></svg>
          </button>
        </div>
        <div className="kar-inv-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => { setTab(t.id); setPicked(t.id === "weapons" ? run.weapon : null); }}>
              {t.name}
            </button>
          ))}
        </div>
        <div className="kar-slots">
          {Array.from({ length: cells }, (_, i) => {
            const x = slots[i];
            return x ? (
              <button key={x.id} type="button" className={`kar-slot${now === x ? " picked" : ""}`} aria-label={x.name} aria-pressed={now === x} title={x.name} onClick={() => setPicked(x.id)}>
                {x.icon}
                {(x.count || 0) > 1 && <b>×{x.count}</b>}
                {x.on && <i>в руке</i>}
              </button>
            ) : (
              <span key={`empty-${i}`} className="kar-slot" />
            );
          })}
        </div>
        <div className="kar-inv-about" aria-live="polite">
          {now ? <><h3>{now.name}</h3>{now.about}</> : <p>{TABS.find((t) => t.id === tab)?.empty}</p>}
        </div>
      </div>
    </div>
  );
}
