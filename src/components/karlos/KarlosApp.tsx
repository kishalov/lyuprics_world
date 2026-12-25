"use client";
/* 1000 жизней Карлоса — экран игры: заставка, карточка со свайпом, итоги.
   Правила — src/karlos/engine.ts, тексты карточек — src/karlos/cards.ts */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { getItem } from "@/game/items";
import type { Card, CardType, Fx, Side, Stat } from "@/karlos/cards";
import { blow, canChoose, choose, currentCard, equip, equipDetector, finishAnomaly, finishFight, LIVES, MAX, newLife, next, tierOf, touches, worth, type Run } from "@/karlos/engine";
import { detectorPic, getDetector } from "@/karlos/detectors";
import { getWeapon, HITS } from "@/karlos/gear";
import { getPlace } from "@/karlos/places";
import { modeOf, soundsOf } from "@/karlos/sounds";
import { EMPTY_KARLOS, keep, loadKarlos, writeKarlos, type KarlosSave } from "@/karlos/save";
import ItemGlyph from "../game/ItemGlyph";
import AnomalyGame from "./AnomalyGame";
import Art from "./Art";
import FightGame from "./FightGame";
import GearIcon from "./GearIcon";
import { KarlosAudio, loadVolume, LOUD, writeVolume, type Volume } from "./audio";
import SoundPanel from "./SoundPanel";
import { useFullscreen } from "./useFullscreen";
import Inventory, { type ItemInfo } from "./Inventory";
import "../game/game.css";
import "./karlos.css";

const TYPES: Record<CardType, { name: string; color: string }> = {
  npc: { name: "Персонаж", color: "#f6d55c" },
  enemy: { name: "Враг", color: "#f0907f" },
  anomaly: { name: "Аномалия", color: "#c3abee" },
  path: { name: "Путь", color: "#c0c47c" },
};
const STATS: { id: Stat; name: string; color: string; d: string }[] = [
  { id: "health", name: "Здоровье", color: "#e0604f", d: "M16 28 C4 19 3 12 5 8 C8 3 14 4 16 9 C18 4 24 3 27 8 C29 12 28 19 16 28 Z" },
  { id: "stamina", name: "Выносливость", color: "#8cbf5a", d: "M8 4 H19 V15 C24 17 29 18 29 23 V28 H5 V21 C8 16 8 10 8 4 Z" },
  { id: "coins", name: "Монеты", color: "#f6c945", d: "M16 4 A12 12 0 1 1 15.9 4 Z" },
];
/** насколько надо сдвинуть карточку, чтобы выбор сработал */
const SWIPE = 84;
const FLY_MS = 230;

const seed = () => (Math.random() * 2 ** 31) | 0;
const forms = (n: number, a: string, b: string, c: string) => {
  const d = n % 100;
  if (d > 10 && d < 15) return c;
  return n % 10 === 1 ? a : n % 10 > 1 && n % 10 < 5 ? b : c;
};
const days = (n: number) => `${n} ${forms(n, "день", "дня", "дней")}`;
const coins = (n: number) => `${n} ${forms(n, "монета", "монеты", "монет")}`;

/** показатель: значок наполняется снизу вверх, как шкала */
function StatIcon({ stat, value, hint, delta }: { stat: (typeof STATS)[number]; value: number; hint: boolean; delta?: number }) {
  const full = stat.id === "coins" ? 1 : value / MAX;
  const clip = `kar-clip-${stat.id}`;
  return (
    <div className={`kar-stat${stat.id !== "coins" && value <= 3 ? " low" : ""}`} title={stat.name}>
      <i className={`kar-dot${hint ? " on" : ""}`} />
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <clipPath id={clip}>
          <rect className="kar-level" width="32" height="32" style={{ transform: `translateY(${(1 - full) * 26 + (full < 1 ? 2 : 0)}px)` }} />
        </clipPath>
        <path d={stat.d} fill="#efe7d8" />
        <path d={stat.d} fill={stat.color} clipPath={`url(#${clip})`} />
        <path d={stat.d} fill="none" stroke="#1c1917" strokeWidth="2.6" strokeLinejoin="round" />
      </svg>
      <b aria-label={`${stat.name}: ${value}`}>{value}</b>
      {delta ? <em className={delta > 0 ? "plus" : "minus"}>{delta > 0 ? `+${delta}` : `−${-delta}`}</em> : null}
    </div>
  );
}

function CardFace({ card, run }: { card: Card; run: Run }) {
  const got = run.phase === "result" ? run.result : null;
  const items = (got?.items || []).flatMap((id) => getItem(id) || []);
  if (items.length)
    return (
      <div className={`kar-pic kar-found${items.length > 1 ? " two" : ""}`}>
        {items.map((it, i) => (
          <ItemGlyph key={`${it.id}${i}`} item={it} size={190} />
        ))}
      </div>
    );
  if (got?.detector)
    return (
      <div className="kar-pic kar-found">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={detectorPic(got.detector)} alt="" draggable={false} />
      </div>
    );
  if (run.phase === "result" && run.result?.weapon)
    return (
      <div className="kar-pic kar-found">
        <GearIcon id={run.result.weapon} size={190} />
      </div>
    );
  if (run.ways)
    return (
      <div className="kar-pic kar-ways">
        {run.ways.map((id) => (
          /* eslint-disable-next-line @next/next/no-img-element */
          <span key={id}><img src={getPlace(id).pic} alt="" draggable={false} /></span>
        ))}
      </div>
    );
  if (card.pic)
    return (
      <div className={`kar-pic ${card.fit || "cover"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={card.pic} alt="" draggable={false} style={{ objectPosition: card.focus }} />
      </div>
    );
  return <div className="kar-pic">{card.doodle && <Art kind={card.doodle} />}</div>;
}

export default function KarlosApp({ info }: { info: ItemInfo }) {
  const [save, setSave] = useState<KarlosSave>(EMPTY_KARLOS);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [bag, setBag] = useState(false);
  const [ask, setAsk] = useState(false);
  const [mixer, setMixer] = useState(false);
  const [volume, setVolume] = useState<Volume>(LOUD);
  const audio = useRef<KarlosAudio | null>(null);
  /** куда сейчас наклонена карточка */
  const [lean, setLean] = useState<Side | null>(null);
  const [nope, setNope] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; dx: number; t: number } | null>(null);
  const busy = useRef(false);
  const timer = useRef(0);
  const saveRef = useRef(save);
  const run = save.run;
  const screen = useFullscreen(stage, playing);
  const { full, toggle: toggleFull } = screen;

  const put = useCallback((s: KarlosSave) => {
    saveRef.current = s;
    writeKarlos(s);
    setSave(s);
  }, []);
  const setRun = useCallback(
    (r: Run) => {
      const was = saveRef.current.run;
      audio.current?.play(was ? soundsOf(was, r) : ["newlife"]);
      put(keep(saveRef.current, r));
    },
    [put],
  );

  useEffect(() => {
    saveRef.current = loadKarlos();
    setSave(saveRef.current);
    setReady(true);
    const a = (audio.current = new KarlosAudio());
    const v = loadVolume();
    setVolume(v);
    a.set(v);
    const hide = () => (document.hidden ? a.sleep() : a.wake());
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", hide);
      a.destroy();
      audio.current = null;
    };
  }, []);

  // у каждого режима своя музыка; под открытым инвентарём она глуше
  const mode = playing && run ? modeOf(run) : null;
  useEffect(() => audio.current?.music(mode), [mode, ready]);
  useEffect(() => audio.current?.muffle(bag), [bag]);

  const loud = (v: Volume) => {
    setVolume(v);
    writeVolume(v);
    audio.current?.set(v);
  };
  const openBag = (on: boolean) => {
    setBag(on);
    audio.current?.play([on ? "open" : "close"]);
  };

  // на телефоне игра занимает весь экран — страница под ней не прокручивается
  useEffect(() => {
    document.documentElement.classList.toggle("karlos-open", playing);
    return () => document.documentElement.classList.remove("karlos-open");
  }, [playing]);

  // на компьютере — чтобы карточка и кнопки сразу были видны целиком
  useEffect(() => {
    if (playing) stage.current?.scrollIntoView({ block: "start" });
  }, [playing]);

  const place = (dx: number, animate: boolean) => {
    const c = el.current;
    if (!c) return;
    c.style.transition = animate ? "transform .23s cubic-bezier(.3,.8,.4,1)" : "none";
    c.style.transform = dx ? `translate(${dx}px, ${Math.abs(dx) * 0.05}px) rotate(${dx * 0.045}deg)` : "";
  };

  /** карточка улетает, и ход засчитывается */
  const go = useCallback(
    (side: Side) => {
      const r = saveRef.current.run;
      if (busy.current || !r || (r.phase !== "card" && r.phase !== "result")) return;
      if (r.phase === "card" && !canChoose(r, currentCard(r)[side])) {
        place(0, true);
        setLean(null);
        setNope(true);
        audio.current?.play(["nope"]);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setNope(false), 1600);
        return;
      }
      busy.current = true;
      setNope(false);
      setLean(side);
      if (r.phase === "card") audio.current?.play(["swipe"]);
      const c = r.phase === "card" ? currentCard(r)[side] : null;
      // карточка остаётся на столе, если на ней сейчас покажут, что случилось
      const after = r.phase === "card" ? choose(r, side) : next(r);
      const stays = !!c && (after.phase === "result" || after.phase === "fight");
      place(stays ? 0 : (side === "left" ? -1 : 1) * Math.max(420, window.innerWidth * 0.7), true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => {
          busy.current = false;
          setLean(null);
          setRun(after);
        },
        stays ? 120 : FLY_MS,
      );
    },
    [setRun],
  );

  useEffect(() => {
    if (!playing) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // сначала закрываем окошко, потом — полный экран
        if (!bag && !mixer && full) void toggleFull();
        setBag(false);
        setMixer(false);
      }
      if (e.code === "KeyF" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) void toggleFull();
      if (bag || ask || mixer || e.repeat) return;
      const side = e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : null;
      if (!side) return;
      e.preventDefault();
      go(side);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [playing, bag, ask, mixer, go, full, toggleFull]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (busy.current || drag.current || e.button) return;
    drag.current = { id: e.pointerId, x: e.clientX, dx: 0, t: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dx = e.clientX - d.x;
    place(d.dx, false);
    setLean(d.dx < -14 ? "left" : d.dx > 14 ? "right" : null);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const fast = Math.abs(d.dx) > 30 && Math.abs(d.dx) / Math.max(1, e.timeStamp - d.t) > 0.5;
    if (e.type === "pointerup" && (Math.abs(d.dx) > SWIPE || fast)) go(d.dx < 0 ? "left" : "right");
    else {
      place(0, true);
      setLean(null);
    }
  };
  /** наведение на кнопку показывает то же, что начало свайпа */
  const peek = (side: Side | null) => {
    if (busy.current || drag.current) return;
    place(side ? (side === "left" ? -22 : 22) : 0, true);
    setLean(side);
  };

  const begin = () => {
    audio.current?.unlock();
    if (!saveRef.current.run) setRun(newLife(saveRef.current.life, seed()));
    setPlaying(true);
  };
  const again = () => {
    const r = saveRef.current.run;
    setRun(newLife(r && r.phase !== "over" ? r.life + 1 : 1, seed()));
  };

  if (!ready) return <div className="game kar-wait" />;

  /* ---------- заставка ---------- */
  if (!playing || !run)
    return (
      <div className="game">
        <div className="kar-intro">
          <div className="kar-fan" aria-hidden="true">
            <span style={{ background: TYPES.path.color }}><Art kind="camp" /></span>
            <span style={{ background: TYPES.enemy.color }}><Art kind="thicket" /></span>
            <span style={{ background: TYPES.anomaly.color }}><Art kind="anomaly" /></span>
          </div>
          <div className="kar-intro-text">
            <h2>{run ? `Жизнь № ${run.life}` : save.life > 1 ? `Впереди жизнь № ${save.life}` : "У Карлоса ровно тысяча жизней"}</h2>
            <p>
              Смахивайте карточку влево или вправо: от этого зависит, кому помочь, от кого убежать и куда свернуть. Кончится здоровье — начнётся следующая жизнь. Кончится выносливость — дорога станет отнимать здоровье.
            </p>
            {save.bestDays > 1 && (
              <p className="kar-best">
                Самая долгая жизнь: {days(save.bestDays)}. Найдено разных вещичек: {save.found.length}.
              </p>
            )}
            <div className="kar-row">
              <button type="button" className="game-btn primary kar-go" onClick={begin}>
                {run ? "Продолжить" : "В путь"}
              </button>
              {(run || save.life > 1) &&
                (ask ? (
                  <>
                    <button type="button" className="reset-btn danger" onClick={() => { put(EMPTY_KARLOS); setAsk(false); }}>
                      Стереть все жизни
                    </button>
                    <button type="button" className="reset-btn" onClick={() => setAsk(false)}>
                      Отмена
                    </button>
                  </>
                ) : (
                  <button type="button" className="reset-btn" onClick={() => setAsk(true)}>
                    Начать с первой жизни
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>
    );

  const card = currentCard(run);
  const type = TYPES[card.type];
  const result = run.phase === "result" ? run.result : null;
  const found = (result?.items || []).flatMap((id) => getItem(id) || []);
  const armed = result?.weapon ? getWeapon(result.weapon) : undefined;
  const device = result?.detector ? getDetector(result.detector) : undefined;
  const title = found.length ? found.map((x) => x.name).join(" и ") : armed?.name || device?.name || card.name;
  // что написать под названием: у врага — с кем придётся иметь дело
  const under = found.length
    ? `${found.length > 1 ? "стоят" : "стоит"} ${coins(found.reduce((n, x) => n + worth(x.id), 0))}`
    : device
      ? `${device.grade.toLowerCase()} детектор`
    : armed
      ? `урон ${armed.dmg[0]}–${armed.dmg[1]}, ${HITS[armed.hit].name}`
      : card.type === "enemy" && !result
        ? [`здоровье ${card.hp}`, `урон ${card.dmg?.[0] === card.dmg?.[1] ? card.dmg?.[0] : card.dmg?.join("–")}`, card.weak && HITS[card.weak].weak].filter(Boolean).join(", ")
        : type.name;
  const struck = run.phase === "fight" && run.fight?.last?.who === "enemy" ? run.fight.last : null;
  const hints = lean && run.phase === "card" ? touches(card[lean]) : [];
  const fx: Fx = result?.fx || (struck?.dmg ? { health: -struck.dmg } : {});
  const ended = run.phase === "dead" || run.phase === "over";

  return (
    <div className="game">
      <div key="stage" className={`kar-stage${struck?.dmg ? " struck" : ""}${full ? " full" : ""}`} ref={stage} onPointerDownCapture={() => audio.current?.unlock()} onKeyDownCapture={() => audio.current?.unlock()}>
        <div className="kar-hud">
          <div className="kar-hud-side">
            <button type="button" className="kar-ico" onClick={() => { setBag(false); setMixer(false); setPlaying(false); }} aria-label="Выйти из игры">
              <svg viewBox="0 0 24 24"><path d="M6 6 L18 18 M18 6 L6 18" /></svg>
            </button>
            <button type="button" className="kar-ico" onClick={() => { setBag(false); setMixer((v) => !v); }} aria-label="Звук" aria-expanded={mixer}>
              <svg viewBox="0 0 24 24"><path d={volume.music || volume.sfx ? "M4 9.5 H8 L13 5 V19 L8 14.5 H4 Z M16.5 9 Q18.5 12 16.5 15 M19 6.5 Q22.5 12 19 17.5" : "M4 9.5 H8 L13 5 V19 L8 14.5 H4 Z M16.5 9.5 L21 14.5 M21 9.5 L16.5 14.5"} /></svg>
            </button>
          </div>
          <div className="kar-stats">
            {STATS.map((s) => (
              <StatIcon key={`${s.id}${struck && s.id === "health" ? run.fight?.n : ""}`} stat={s} value={run[s.id]} hint={hints.includes(s.id)} delta={fx[s.id]} />
            ))}
          </div>
          <div className="kar-hud-side end">
            <button type="button" className={`kar-ico kar-fs${screen.native ? "" : " plain"}`} onClick={() => void toggleFull()} aria-label={full ? "Выйти из полноэкранного режима" : "Во весь экран"} title={full ? "Свернуть (F)" : "Во весь экран (F)"} aria-pressed={full}>
              <svg viewBox="0 0 24 24"><path d={full ? "M9 4 V9 H4 M15 4 V9 H20 M9 20 V15 H4 M15 20 V15 H20" : "M4 9 V4 H9 M20 9 V4 H15 M4 15 V20 H9 M20 15 V20 H15"} /></svg>
            </button>
            <button type="button" className="kar-ico" onClick={() => { setMixer(false); openBag(!bag); }} aria-label={`Инвентарь, находок: ${run.bag.length}`} aria-expanded={bag}>
              <svg viewBox="0 0 24 24"><path d="M5 10 Q5 5 12 5 Q19 5 19 10 V20 H5 Z M9 5 V3 H15 V5 M8 14 H16 V20 M8 14 V20" /></svg>
              {run.bag.length > 0 && <i>{run.bag.length}</i>}
            </button>
          </div>
        </div>

        <div className="kar-where">
          <b>{getPlace(run.place).name}</b>
          <span>день {run.days}</span>
          <span>жизнь {run.life} из {LIVES}</span>
        </div>

        {ended ? (
          <div className="kar-end" role="status">
            <h2>{run.phase === "over" ? "Тысяча жизней прожита" : `Жизнь № ${run.life} закончилась`}</h2>
            <p>{run.ending}</p>
            <ul>
              <li><b>{run.days}</b> {forms(run.days, "день", "дня", "дней")} в пути</li>
              <li><b>{run.visited.length}</b> {forms(run.visited.length, "место", "места", "мест")} на карте</li>
              <li><b>{run.bag.length}</b> {forms(run.bag.length, "вещичка", "вещички", "вещичек")} в инвентаре</li>
            </ul>
            <button type="button" className="game-btn primary kar-go" onClick={again}>
              {run.phase === "over" ? "Начать с первой" : `Жизнь № ${run.life + 1}`}
            </button>
          </div>
        ) : run.phase === "anomaly" ? (
          <AnomalyGame key={run.step} tier={tierOf(run)} detector={getDetector(run.detector)} paused={bag || mixer} onSignal={(near) => audio.current?.signal(run.detector, near)} onEnd={(how) => setRun(finishAnomaly(run, how))} />
        ) : run.phase === "fight" ? (
          <FightGame run={run} card={card} paused={bag || mixer} face={<CardFace card={card} run={run} />} onBlow={() => setRun(blow(run))} onEnd={() => setRun(finishFight(run))} />
        ) : (
          <>
            <div className="kar-text" aria-live="polite">
              <p key={`${run.step}${run.phase}`}>{result ? result.text : card.text}</p>
            </div>
            <div className="kar-table">
              <div className="kar-card kar-back" aria-hidden="true" />
              <div
                key={run.step}
                ref={el}
                className="kar-card kar-front"
                style={{ "--type": type.color } as CSSProperties}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
              >
                <CardFace card={card} run={run} />
                <div className="kar-name">
                  <b>{title}</b>
                  <small>{under}</small>
                </div>
                {lean && run.phase === "card" && <div className={`kar-lean ${lean}`}>{card[lean].label}</div>}
              </div>
              {nope && <div className="kar-nope" role="status">Не хватает монет</div>}
            </div>
            {result ? (
              <div className="kar-btns one">
                <button type="button" className="game-btn primary" onClick={() => go("right")}>Дальше</button>
              </div>
            ) : (
              <div className="kar-btns">
                {(["left", "right"] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    className={`game-btn ${side}${canChoose(run, card[side]) ? "" : " poor"}`}
                    onClick={() => go(side)}
                    onPointerEnter={(e) => e.pointerType === "mouse" && peek(side)}
                    onPointerLeave={(e) => e.pointerType === "mouse" && peek(null)}
                  >
                    {side === "left" && <span aria-hidden="true">←</span>}
                    {card[side].label}
                    {side === "right" && <span aria-hidden="true">→</span>}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {bag && <Inventory run={run} info={info} onEquip={(id) => setRun(equip(run, id))} onDetector={(id) => setRun(equipDetector(run, id))} onClose={() => openBag(false)} />}
        {mixer && <SoundPanel volume={volume} onChange={loud} onClose={() => setMixer(false)} />}
      </div>
    </div>
  );
}
