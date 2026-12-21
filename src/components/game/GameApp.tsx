"use client";

/* =====================================================================
   ИГРА «ЛОВИ ВЕЩИЧКИ» — экран, управление, коллекция и детекторы.
   Правила — в src/game/engine.ts, вещички и детекторы — в src/game/items.ts,
   сохранение — в src/game/save.ts.
   ===================================================================== */

import { useCallback, useEffect, useRef, useState } from "react";
import { LIVES, STEPS, move, newGame, step, stepMs, type Chute, type GameState } from "@/game/engine";
import { CATEGORIES, DETECTORS, ITEMS, RARITIES, getDetector, type Category, type GameItem } from "@/game/items";
import { EMPTY, addRun, loadSave, writeSave, type Save } from "@/game/save";
import ItemGlyph, { ItemShape } from "./ItemGlyph";
import "./game.css";

type Tab = "play" | "collection" | "detectors";
type Toast = { id: number; item: GameItem };

/* ---------- экран: геометрия ---------- */
const W = 480, H = 300;
const CHUTES: Record<Chute, { from: [number, number]; to: [number, number] }> = {
  0: { from: [34, 62], to: [150, 116] },
  1: { from: [34, 158], to: [150, 212] },
  2: { from: [446, 62], to: [330, 116] },
  3: { from: [446, 158], to: [330, 212] },
};
const at = (c: Chute, k: number): [number, number] => {
  const { from, to } = CHUTES[c];
  const t = k / (STEPS - 1);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 17];
};
const isLeft = (c: Chute) => c === 0 || c === 1;
const isUp = (c: Chute) => c === 0 || c === 2;

/* ---------- звук: короткие «пиканья», как у электронной игры ---------- */
function useBeeper(on: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  return useCallback(
    (kind: "tick" | "catch" | "rare" | "miss" | "level" | "over") => {
      if (!on) return;
      try {
        ctx.current ||= new AudioContext();
        const a = ctx.current;
        const notes: Record<string, [number, number][]> = {
          tick: [[1400, 0.025]],
          catch: [[880, 0.06], [1320, 0.07]],
          rare: [[880, 0.06], [1175, 0.06], [1568, 0.1]],
          miss: [[220, 0.18], [165, 0.22]],
          level: [[660, 0.07], [880, 0.07], [1100, 0.12]],
          over: [[392, 0.15], [330, 0.15], [262, 0.3]],
        };
        let t = a.currentTime;
        for (const [f, d] of notes[kind]) {
          const o = a.createOscillator();
          const g = a.createGain();
          o.type = kind === "miss" ? "sawtooth" : "square";
          o.frequency.value = f;
          g.gain.setValueAtTime(kind === "tick" ? 0.025 : 0.06, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d);
          o.connect(g).connect(a.destination);
          o.start(t);
          o.stop(t + d);
          t += d * 0.9;
        }
      } catch {}
    },
    [on],
  );
}

/* ---------- искатель с сачком (временный рисунок — заменится на настоящего героя) ---------- */
function Hero({ pos, catching }: { pos: Chute; catching: boolean }) {
  const left = isLeft(pos);
  const up = isUp(pos);
  const hoop: [number, number] = [left ? 168 : 312, up ? 120 : 214];
  const shoulder: [number, number] = [left ? 222 : 258, 214];
  return (
    <g className="hero">
      {/* сачок */}
      <path d={`M${shoulder[0]} ${shoulder[1]} L${hoop[0] + (left ? 14 : -14)} ${hoop[1] + 8}`} stroke="#8a5a34" strokeWidth="6" strokeLinecap="round" />
      <path d={`M${shoulder[0]} ${shoulder[1]} L${hoop[0] + (left ? 14 : -14)} ${hoop[1] + 8}`} stroke="#1c1917" strokeWidth="2" strokeLinecap="round" opacity=".5" />
      <g transform={`translate(${hoop[0]} ${hoop[1]})`}>
        <path d="M-17 0 Q-12 26 0 28 Q12 26 17 0" fill="#fffdf6" stroke="#1c1917" strokeWidth="2.4" />
        <path d="M-10 4 L-6 24 M0 2 L0 27 M10 4 L6 24 M-15 10 L15 10 M-12 18 L12 18" stroke="#1c1917" strokeWidth="1" opacity=".35" />
        <ellipse cx="0" cy="0" rx="17" ry="6" fill="none" stroke="#1c1917" strokeWidth="3" className={catching ? "hoop-hit" : undefined} />
      </g>
      {/* тело */}
      <g transform={`translate(240 0) scale(${left ? 1 : -1} 1) translate(-240 0)`}>
        <ellipse cx="226" cy="286" rx="10" ry="5" fill="#1c1917" />
        <ellipse cx="254" cy="286" rx="10" ry="5" fill="#1c1917" />
        <path d="M240 186 C268 186 280 214 278 246 C276 274 262 284 240 284 C218 284 204 274 202 246 C200 214 212 186 240 186 Z" fill="#c0c47c" stroke="#1c1917" strokeWidth="2.6" />
        <path d="M236 188 q-10 -18 -26 -16 q8 14 22 18" fill="#7cbf5a" stroke="#1c1917" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M244 188 q8 -16 22 -16 q-6 12 -18 17" fill="#7cbf5a" stroke="#1c1917" strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx="226" cy="220" rx="7" ry="9" fill="#fff" stroke="#1c1917" strokeWidth="2" />
        <ellipse cx="248" cy="220" rx="7" ry="9" fill="#fff" stroke="#1c1917" strokeWidth="2" />
        <circle cx={up ? 223 : 224} cy={up ? 216 : 223} r="3.6" fill="#1c1917" />
        <circle cx={up ? 245 : 246} cy={up ? 216 : 223} r="3.6" fill="#1c1917" />
        <path d={catching ? "M229 240 q8 9 16 0" : "M230 242 q7 4 14 0"} fill="none" stroke="#1c1917" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </g>
  );
}

/* ---------- облачко, из которого выпадают вещички ---------- */
const Cloud = ({ x, y, flip }: { x: number; y: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
    <path d="M-26 6 q-6 -14 8 -16 q2 -14 18 -10 q10 -10 22 2 q14 0 10 14 q6 10 -6 12 l-46 0 q-10 0 -6 -2z" fill="#e7defa" stroke="#1c1917" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M-8 -2 l3 -3 l3 3 l-3 3z M8 2 l2 -2 l2 2 l-2 2z" fill="#8b5cf6" opacity=".8" />
  </g>
);

const Coin = ({ size = 18 }: { size?: number }) => (
  <svg className="coin" width={size} height={size} viewBox="-10 -10 20 20" aria-hidden="true">
    <circle r="8.5" fill="#f6d55c" stroke="#1c1917" strokeWidth="1.8" />
    <path d="M-3 -4 q3 -3 6 0 q-3 3 0 8 q-3 -1 -6 0 q3 -5 0 -8z" fill="#e0a634" stroke="#1c1917" strokeWidth=".8" />
  </svg>
);

export default function GameApp({ links }: { links: Record<string, string> }) {
  const [save, setSave] = useState<Save>(EMPTY);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("play");
  const [game, setGame] = useState<GameState | null>(null);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [flash, setFlash] = useState<{ chute: Chute; k: number } | null>(null);
  const [last, setLast] = useState<{ score: number; coins: number; caught: Record<string, number>; fresh: string[]; best: boolean } | null>(null);
  const g = useRef<GameState | null>(null);
  g.current = game;
  const beep = useBeeper(sound);

  useEffect(() => {
    const s = loadSave();
    setSave(s);
    try {
      setSound(localStorage.getItem("lyupriki:game-sound") !== "off");
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) writeSave(save);
  }, [ready, save]);
  useEffect(() => {
    try {
      localStorage.setItem("lyupriki:game-sound", sound ? "on" : "off");
    } catch {}
  }, [sound]);

  const detector = getDetector(save.detector);

  const start = useCallback(() => {
    setLast(null);
    setPaused(false);
    setToasts([]);
    setGame(newGame(getDetector(save.detector), Object.keys(save.collection)));
  }, [save.detector, save.collection]);

  /* ---------- ход игры ---------- */
  const playing = game?.phase === "play" && !paused && tab === "play";
  useEffect(() => {
    if (!playing || !g.current) return;
    const t = setTimeout(() => {
      const prev = g.current!;
      const next = step(prev);
      for (const e of next.events) {
        if (e.t === "catch") {
          beep(e.item.rarity >= 3 ? "rare" : "catch");
          setFlash({ chute: e.chute, k: next.tick });
          if (e.first) setToasts((ts) => [...ts.slice(-2), { id: next.tick * 10 + e.chute, item: e.item }]);
        } else if (e.t === "miss") beep("miss");
        else if (e.t === "level") beep("level");
        else if (e.t === "over") beep("over");
      }
      if (!next.events.length && next.rolling.length) beep("tick");
      if (next.phase === "over") {
        const fresh = Object.keys(next.caught).filter((id) => !save.collection[id]);
        setLast({ score: next.score, coins: next.coins, caught: next.caught, fresh, best: next.score > save.best && next.score > 0 });
        setSave((s) => addRun(s, next));
      }
      setGame(next);
    }, stepMs(g.current));
    return () => clearTimeout(t);
    // шаги идут по своим часам: перемещение искателя их не сдвигает
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, game?.tick, beep]);

  // новые вещички — сообщение на пару секунд
  useEffect(() => {
    if (!toasts.length) return;
    const t = setTimeout(() => setToasts((ts) => ts.slice(1)), 2600);
    return () => clearTimeout(t);
  }, [toasts]);

  // ушли со вкладки — пауза
  useEffect(() => {
    const on = () => document.hidden && setPaused(true);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  /* ---------- управление ---------- */
  const go = useCallback(
    (c: Chute) => {
      const s = g.current;
      if (!s || s.phase !== "play") return start();
      if (paused) return setPaused(false);
      setGame(move(s, c));
    },
    [paused, start],
  );
  useEffect(() => {
    if (tab !== "play") return;
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest("input, textarea")) return;
      const k = e.key.toLowerCase();
      const s = g.current;
      const pos = s?.pos ?? 1;
      const map: Record<string, Chute> = { q: 0, "й": 0, a: 1, "ф": 1, p: 2, "з": 2, l: 3, "д": 3 };
      let c: Chute | null = k in map ? map[k] : null;
      // стрелки: влево-вправо — сторона, вверх-вниз — высота
      if (k === "arrowleft") c = isUp(pos) ? 0 : 1;
      if (k === "arrowright") c = isUp(pos) ? 2 : 3;
      if (k === "arrowup") c = isLeft(pos) ? 0 : 2;
      if (k === "arrowdown") c = isLeft(pos) ? 1 : 3;
      if (c !== null) {
        e.preventDefault();
        go(c);
      } else if (k === " " || k === "enter") {
        e.preventDefault();
        if (!s || s.phase !== "play") start();
        else setPaused((p) => !p);
      } else if (k === "escape" && s?.phase === "play") setPaused(true);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [tab, go, start]);

  /* ---------- экран игры ---------- */
  const screen = (() => {
    const s = game;
    const pos = s?.pos ?? 1;
    const brokenNow = s?.broken && s.tick - s.broken.tick < 3 ? s.broken : null;
    const catching = !!flash && !!s && s.tick - flash.k < 1;
    return (
      <svg className="lcd" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Экран игры">
        <rect x="0" y="0" width={W} height={H} fill="#e9efd6" />
        {/* жёлоба */}
        {([0, 1, 2, 3] as Chute[]).map((c) => {
          const { from, to } = CHUTES[c];
          return (
            <g key={c}>
              <path d={`M${from[0]} ${from[1]} L${to[0]} ${to[1]}`} stroke="#1c1917" strokeWidth="9" strokeLinecap="round" />
              <path d={`M${from[0]} ${from[1]} L${to[0]} ${to[1]}`} stroke="#b98a5e" strokeWidth="4.5" strokeLinecap="round" />
              <path d={`M${to[0]} ${to[1] + 4} L${to[0]} ${H - 8}`} stroke="#1c1917" strokeWidth="2" opacity=".18" />
              {/* «негорящие» сегменты, как на экране электронной игры */}
              {Array.from({ length: STEPS }, (_, k) => {
                const [x, y] = at(c, k);
                return <circle key={k} cx={x} cy={y} r="12" fill="#1c1917" opacity=".045" />;
              })}
            </g>
          );
        })}
        <Cloud x={34} y={44} />
        <Cloud x={34} y={140} />
        <Cloud x={446} y={44} flip />
        <Cloud x={446} y={140} flip />
        <path d={`M0 ${H - 6} L${W} ${H - 6}`} stroke="#1c1917" strokeWidth="2.5" />

        {/* вещички на жёлобах */}
        {s?.rolling.map((r) => {
          const [x, y] = at(r.chute, r.step);
          const rot = (isLeft(r.chute) ? 1 : -1) * r.step * 70;
          return (
            <g key={r.uid} transform={`translate(${x} ${y}) rotate(${rot}) scale(.62)`} className={r.item.rarity >= 4 ? "glow" : undefined}>
              <ItemShape item={r.item} />
            </g>
          );
        })}

        {/* разбилось */}
        {brokenNow && (
          <g transform={`translate(${isLeft(brokenNow.chute) ? 128 : 352} ${H - 22})`} className="splat">
            <path d="M-22 8 l8 -10 l6 6 l6 -12 l6 10 l8 -6 l6 12z" fill={brokenNow.item.color} stroke="#1c1917" strokeWidth="2" strokeLinejoin="round" />
            <text x="0" y="-22" textAnchor="middle" className="lcd-text" fontSize="18">
              ой!
            </text>
          </g>
        )}

        <Hero pos={pos} catching={catching} />

        {/* табло */}
        <text x={W / 2} y="30" textAnchor="middle" className="lcd-digits">
          {String(s?.score ?? save.best).padStart(5, "0")}
        </text>
        {!s && save.best > 0 && (
          <text x={W / 2} y="46" textAnchor="middle" className="lcd-text" fontSize="11">
            рекорд
          </text>
        )}
        {s && (
          <>
            <g transform="translate(122 24)">
              {Array.from({ length: LIVES }, (_, i) => (
                <path
                  key={i}
                  transform={`translate(${i * 20} 0) scale(.62)`}
                  d="M0 8 C-12 0 -12 -12 -4 -12 C0 -12 0 -8 0 -8 C0 -8 0 -12 4 -12 C12 -12 12 0 0 8Z"
                  fill={i < s.lives ? "#e0604f" : "none"}
                  stroke="#1c1917"
                  strokeWidth="2.6"
                />
              ))}
            </g>
            <text x={330} y="30" className="lcd-text" fontSize="15">
              ур. {s.level}
            </text>
          </>
        )}

        {/* надписи поверх */}
        {(!s || paused || s.phase === "over") && <rect x="0" y="0" width={W} height={H} fill="#e9efd6" opacity=".72" />}
        {!s && (
          <g textAnchor="middle">
            <text x={W / 2} y="112" className="lcd-title">
              Лови вещички!
            </text>
            <text x={W / 2} y="140" className="lcd-text" fontSize="14">
              детектор «{detector.name}»
            </text>
            <text x={W / 2} y="176" className="lcd-text blink" fontSize="15">
              нажмите любую кнопку
            </text>
          </g>
        )}
        {s && paused && s.phase === "play" && (
          <text x={W / 2} y="150" textAnchor="middle" className="lcd-title">
            Пауза
          </text>
        )}
        {s?.phase === "over" && (
          <g textAnchor="middle">
            <text x={W / 2} y="98" className="lcd-title">
              Игра окончена
            </text>
            <text x={W / 2} y="128" className="lcd-text" fontSize="16">
              {last?.best ? "новый рекорд! " : ""}
              {s.score} очков · +{s.coins} монеток
            </text>
            <text x={W / 2} y="168" className="lcd-text blink" fontSize="14">
              ещё раз — любая кнопка
            </text>
          </g>
        )}
      </svg>
    );
  })();

  const found = ITEMS.filter((x) => save.collection[x.id]).length;

  return (
    <div className="game">
      <div className="game-top">
        <nav className="game-tabs" aria-label="Разделы игры">
          {(
            [
              ["play", "Играть"],
              ["collection", `Коллекция ${found}/${ITEMS.length}`],
              ["detectors", "Детекторы"],
            ] as [Tab, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              className={tab === k ? "on" : undefined}
              onClick={() => {
                setTab(k);
                if (k !== "play" && game?.phase === "play") setPaused(true);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <span className="game-wallet" title="Монетки — за пойманные вещички">
          <Coin size={22} /> {save.coins.toLocaleString("ru")}
        </span>
      </div>

      {tab === "play" && (
        <div className="device-wrap">
          <div className="device">
            <div className="device-brand">
              <b>ЛЮПРИКИ</b>
              <span>игра-ловилка</span>
            </div>
            <div className="device-row">
              <div className="device-btns">
                <button aria-label="Слева сверху (Q)" onPointerDown={(e) => (e.preventDefault(), go(0))}>
                  <i>Q</i>
                </button>
                <button aria-label="Слева снизу (A)" onPointerDown={(e) => (e.preventDefault(), go(1))}>
                  <i>A</i>
                </button>
              </div>
              <div
                className="device-screen"
                onPointerDown={(e) => {
                  // нажатие на четверть экрана — тоже ход
                  const r = e.currentTarget.getBoundingClientRect();
                  const left = e.clientX - r.left < r.width / 2;
                  const up = e.clientY - r.top < r.height / 2;
                  go((left ? (up ? 0 : 1) : up ? 2 : 3) as Chute);
                }}
              >
                {screen}
                <div className="toasts" aria-live="polite">
                  {toasts.map((t) => (
                    <div key={t.id} className="toast-new">
                      <ItemGlyph item={t.item} size={34} />
                      <span>
                        <small>Новая вещичка!</small>
                        <b>{t.item.name}</b>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="device-btns">
                <button aria-label="Справа сверху (P)" onPointerDown={(e) => (e.preventDefault(), go(2))}>
                  <i>P</i>
                </button>
                <button aria-label="Справа снизу (L)" onPointerDown={(e) => (e.preventDefault(), go(3))}>
                  <i>L</i>
                </button>
              </div>
            </div>
            <div className="device-bottom">
              <button className="device-small" onClick={() => (game?.phase === "play" ? setPaused((p) => !p) : start())}>
                {game?.phase === "play" ? (paused ? "Дальше" : "Пауза") : "Старт"}
              </button>
              <button className="device-small" onClick={() => setSound((x) => !x)}>
                Звук: {sound ? "вкл" : "выкл"}
              </button>
            </div>
          </div>
          <p className="game-help">
            Ловите вещички, пока они не упали: стрелки или Q, A, P, L — к нужному жёлобу. На телефоне — кнопки по бокам или нажатие на угол экрана. Три
            разбитых вещички — и игра окончена. Пробел — пауза.
          </p>

          {last && game?.phase === "over" && Object.keys(last.caught).length > 0 && (
            <section className="game-result">
              <h2>Улов за игру</h2>
              <ul>
                {Object.entries(last.caught)
                  .map(([id, n]) => [ITEMS.find((x) => x.id === id)!, n] as const)
                  .sort(([a], [b]) => b.rarity - a.rarity)
                  .map(([it, n]) => (
                    <li key={it.id} className={last.fresh.includes(it.id) ? "fresh" : undefined}>
                      <ItemGlyph item={it} size={44} />
                      <b>{it.name}</b>
                      <span>×{n}</span>
                      {last.fresh.includes(it.id) && <i>новая!</i>}
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {tab === "collection" && <Collection save={save} links={links} />}
      {tab === "detectors" && (
        <Detectors
          save={save}
          onBuy={(id) =>
            setSave((s) => {
              const d = getDetector(id);
              if (s.owned.includes(id) || s.coins < d.price) return s;
              return { ...s, coins: s.coins - d.price, owned: [...s.owned, id], detector: id };
            })
          }
          onPick={(id) => setSave((s) => (s.owned.includes(id) ? { ...s, detector: id } : s))}
        />
      )}
    </div>
  );
}

/* ---------- коллекция ---------- */
function Collection({ save, links }: { save: Save; links: Record<string, string> }) {
  const found = ITEMS.filter((x) => save.collection[x.id]).length;
  return (
    <div className="collection">
      <div className="collection-head">
        <b>
          Собрано {found} из {ITEMS.length}
        </b>
        <span className="collection-bar">
          <i style={{ width: `${(found / ITEMS.length) * 100}%` }} />
        </span>
        {save.best > 0 && <span>Рекорд: {save.best.toLocaleString("ru")}</span>}
      </div>
      {(Object.keys(CATEGORIES) as Category[]).map((cat) => (
        <section key={cat}>
          <h2>{CATEGORIES[cat].plural}</h2>
          <ul className="collection-grid">
            {ITEMS.filter((x) => x.category === cat)
              .sort((a, b) => a.rarity - b.rarity)
              .map((it) => {
                const n = save.collection[it.id] || 0;
                const need = DETECTORS.find((d) => d.maxRarity >= it.rarity)!;
                const r = RARITIES[it.rarity];
                return (
                  <li key={it.id} className={"coll-card" + (n ? "" : " unknown")} style={{ ["--rar" as string]: r.color }}>
                    <ItemGlyph item={it} size={64} unknown={!n} />
                    <b>{n ? it.name : "???"}</b>
                    <span className="coll-rar">{r.name}</span>
                    {n ? (
                      <>
                        <span className="coll-count">поймана {n} раз{n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "а" : ""}</span>
                        {links[it.id] ? (
                          <a href={links[it.id]} className="coll-link">
                            В энциклопедию →
                          </a>
                        ) : (
                          <span className="coll-nolink">карточки пока нет</span>
                        )}
                      </>
                    ) : (
                      <span className="coll-count">нужен детектор «{need.name}»</span>
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ---------- детекторы ---------- */
function Detectors({ save, onBuy, onPick }: { save: Save; onBuy: (id: string) => void; onPick: (id: string) => void }) {
  return (
    <div className="detectors">
      <p className="game-help">Детектор решает, какие вещички вообще попадаются. Чем он лучше, тем более редкие вещички начинают падать — и тем больше за них монеток.</p>
      <ul>
        {DETECTORS.map((d) => {
          const owned = save.owned.includes(d.id);
          const on = save.detector === d.id;
          const can = save.coins >= d.price;
          return (
            <li key={d.id} className={"det" + (on ? " on" : "") + (owned ? " owned" : "")}>
              <svg className="det-pic" viewBox="-30 -30 60 60" aria-hidden="true">
                <rect x="-14" y="-6" width="28" height="30" rx="6" fill="#fffdf6" stroke="#1c1917" strokeWidth="2.4" />
                <path d="M0 -6 L0 -22" stroke="#1c1917" strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="0" cy="-24" r="4" fill={RARITIES[d.maxRarity].color} stroke="#1c1917" strokeWidth="2" />
                {Array.from({ length: d.maxRarity - 1 }, (_, i) => (
                  <path key={i} d={`M${-10 - i * 4} ${-24 + i * 3} q-4 ${4} 0 ${8}`} transform={`translate(${0} ${-4})`} fill="none" stroke="#1c1917" strokeWidth="1.8" strokeLinecap="round" />
                ))}
                <circle cx="0" cy="6" r="6" fill="#e9efd6" stroke="#1c1917" strokeWidth="2" />
                <rect x="-8" y="15" width="16" height="4" rx="2" fill={RARITIES[d.maxRarity].color} />
              </svg>
              <div className="det-body">
                <b>{d.name}</b>
                <p>{d.about}</p>
                <div className="det-rar">
                  {([1, 2, 3, 4, 5] as const).map((r) => (
                    <span key={r} className={r <= d.maxRarity ? "yes" : "no"} style={{ ["--rar" as string]: RARITIES[r].color }}>
                      {RARITIES[r].name}
                    </span>
                  ))}
                </div>
              </div>
              <div className="det-act">
                {on ? (
                  <span className="det-state">В руках</span>
                ) : owned ? (
                  <button className="game-btn" onClick={() => onPick(d.id)}>
                    Взять
                  </button>
                ) : (
                  <button className="game-btn primary" disabled={!can} onClick={() => onBuy(d.id)}>
                    <Coin /> {d.price.toLocaleString("ru")}
                  </button>
                )}
                {!owned && !can && <small>не хватает {(d.price - save.coins).toLocaleString("ru")}</small>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
