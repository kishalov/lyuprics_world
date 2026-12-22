"use client";

/* =====================================================================
   ИГРА «ЛОВИ ВЕЩИЧКИ» — экран, управление, коллекция и детекторы.
   Правила — в src/game/engine.ts, вещички и детекторы — в src/game/items.ts,
   сохранение — в src/game/save.ts.
   ===================================================================== */

import { useCallback, useEffect, useRef, useState } from "react";
import { LANES, LIVES, STEPS, magnetLeft, magnetOn, newGame, step, stepMs, walk, type GameState } from "@/game/engine";
import { CATEGORIES, DETECTORS, ITEMS, RARITIES, getDetector, type Category, type GameItem } from "@/game/items";
import { EMPTY, addRun, loadSave, writeSave, type Save } from "@/game/save";
import ItemGlyph, { ItemShape } from "./ItemGlyph";
import "./game.css";

type Tab = "play" | "collection" | "detectors";
type Toast = { id: number; item?: GameItem; title: string; text: string };

/* ---------- экран: геометрия (480 × 300; художнику — то же × 4) ---------- */
const W = 480, H = 300;
/** середины мест по горизонтали */
const LANE_X = Array.from({ length: LANES }, (_, i) => 64 + i * 88);
/** где облачко */
const CLOUD_Y = 62;
/** высота вещички на шаге k */
const itemY = (k: number) => 94 + k * 24;
/** обруч сачка — над головой искателя */
const HOOP_Y = 236;
const GROUND = 294;
/** параллакс: насколько слой уходит за один шаг искателя */
const PARALLAX = { far: 6, mid: 12, near: 24 };

/* ---------- звук: короткие «пиканья», как у электронной игры ---------- */
function useBeeper(on: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  return useCallback(
    (kind: "tick" | "catch" | "rare" | "miss" | "level" | "over" | "magnet") => {
      if (!on) return;
      try {
        ctx.current ||= new AudioContext();
        const a = ctx.current;
        const notes: Record<string, [number, number][]> = {
          tick: [[1400, 0.025]],
          catch: [[880, 0.06], [1320, 0.07]],
          rare: [[880, 0.06], [1175, 0.06], [1568, 0.1]],
          magnet: [[523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.07], [1319, 0.14]],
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

/* ---------- искатель с сачком над головой (временный рисунок — заменится на настоящего героя) ---------- */
function Hero({ x, facing, happy, sad }: { x: number; facing: -1 | 1; happy: boolean; sad: boolean }) {
  return (
    <g className="hero" style={{ transform: `translateX(${x}px)` }}>
      <g transform={`scale(${facing} 1)`}>
        {/* сачок над головой */}
        <path d="M-12 250 L-6 240 M12 250 L6 240" stroke="#8a5a34" strokeWidth="4" strokeLinecap="round" />
        <g transform={`translate(0 ${HOOP_Y})`}>
          <path d="M-20 0 Q-16 14 0 15 Q16 14 20 0" fill="#fffdf6" stroke="#1c1917" strokeWidth="2.2" />
          <path d="M-10 3 L-6 13 M0 2 L0 15 M10 3 L6 13" stroke="#1c1917" strokeWidth="1" opacity=".35" />
          <ellipse rx="20" ry="5" fill="none" stroke="#1c1917" strokeWidth="2.8" className={happy ? "hoop-hit" : undefined} />
        </g>
        {/* тело */}
        <ellipse cx="-8" cy={GROUND - 1} rx="7" ry="3.5" fill="#1c1917" />
        <ellipse cx="8" cy={GROUND - 1} rx="7" ry="3.5" fill="#1c1917" />
        <path d="M0 250 C18 250 24 266 23 278 C22 290 12 294 0 294 C-12 294 -22 290 -23 278 C-24 266 -18 250 0 250 Z" fill="#c0c47c" stroke="#1c1917" strokeWidth="2.4" />
        <path d="M-12 258 L-14 246 M12 258 L14 246" stroke="#1c1917" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="-2" cy="266" rx="4.5" ry="6" fill="#fff" stroke="#1c1917" strokeWidth="1.6" />
        <ellipse cx="9" cy="266" rx="4.5" ry="6" fill="#fff" stroke="#1c1917" strokeWidth="1.6" />
        <circle cx="0" cy={sad ? 268 : 263} r="2.4" fill="#1c1917" />
        <circle cx="11" cy={sad ? 268 : 263} r="2.4" fill="#1c1917" />
        <path d={happy ? "M0 278 q5 6 10 0" : sad ? "M0 281 q5 -4 10 0" : "M1 279 q4 2 8 0"} fill="none" stroke="#1c1917" strokeWidth="2" strokeLinecap="round" />
      </g>
    </g>
  );
}

/* ---------- облачко, из которого выпадает вещичка ---------- */
const Cloud = ({ x, age }: { x: number; age: number }) => (
  <g transform={`translate(${x} ${CLOUD_Y})`} className={age === 0 ? "cloud-new" : age >= 3 ? "cloud-old" : undefined}>
    <path d="M-30 10 q-7 -15 9 -18 q3 -15 20 -11 q11 -11 24 2 q15 0 11 15 q7 11 -7 13 l-51 0 q-11 0 -6 -1z" fill="#e7defa" stroke="#1c1917" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M-9 0 l3 -3 l3 3 l-3 3z M9 4 l2 -2 l2 2 l-2 2z" fill="#8b5cf6" opacity=".8" />
  </g>
);

/* ---------- фон с параллаксом (временный; заменится рисунками художника) ---------- */
function Backdrop({ shift }: { shift: number }) {
  const t = (k: number) => ({ transform: `translateX(${shift * k}px)` });
  return (
    <>
      <g className="layer" style={t(PARALLAX.far)}>
        <rect x="-40" y="0" width={W + 80} height={H} fill="#e3ecd2" />
        <path d={`M-40 210 Q40 150 110 190 T260 170 T400 185 T${W + 40} 165 L${W + 40} ${H} L-40 ${H}Z`} fill="#d4e2bd" />
      </g>
      <g className="layer" style={t(PARALLAX.mid)}>
        <path d={`M-60 250 Q30 215 120 240 T300 232 T${W + 60} 238 L${W + 60} ${H} L-60 ${H}Z`} fill="#c6d8a6" />
        {[20, 150, 330, 455].map((x, i) => (
          <g key={x} transform={`translate(${x} ${238 - (i % 2) * 6})`} opacity=".9">
            <path d="M0 0 L0 22" stroke="#8a5a34" strokeWidth="4" />
            <circle cx="0" cy="-8" r="16" fill="#a9c98a" stroke="#1c1917" strokeWidth="1.6" opacity=".7" />
          </g>
        ))}
      </g>
    </>
  );
}
function Foreground({ shift }: { shift: number }) {
  return (
    <g className="layer" style={{ transform: `translateX(${shift * PARALLAX.near}px)` }}>
      {[-50, 30, 120, 200, 290, 370, 450, 520].map((x, i) => (
        <path key={x} d={`M${x} ${H} q4 -16 8 -20 q-1 10 3 20 q3 -13 9 -16 q-3 9 0 16z`} fill={i % 2 ? "#7cbf5a" : "#6aa84f"} stroke="#1c1917" strokeWidth="1.4" />
      ))}
    </g>
  );
}

/* ---------- магнит: подкова, красная с серебряными концами ---------- */
function MagnetShape() {
  return (
    <g>
      <circle r="21" fill="#f6d55c" opacity=".35" className="magnet-glow" />
      <path d="M-13 12 L-13 -2 A13 13 0 0 1 13 -2 L13 12 L5 12 L5 -2 A5 5 0 0 0 -5 -2 L-5 12 Z" fill="#e0604f" stroke="#1c1917" strokeWidth="2.4" strokeLinejoin="round" />
      <rect x="-13" y="6" width="8" height="8" fill="#e6e2da" stroke="#1c1917" strokeWidth="2.2" />
      <rect x="5" y="6" width="8" height="8" fill="#e6e2da" stroke="#1c1917" strokeWidth="2.2" />
      <path d="M-9 -9 q4 -4 9 -4" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".7" />
    </g>
  );
}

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
          if (e.first) setToasts((ts) => [...ts.slice(-1), { id: next.tick * 10 + e.lane, item: e.item, title: "Новая вещичка!", text: e.item.name }]);
        } else if (e.t === "bonus") {
          beep("magnet");
          setToasts((ts) => [...ts.slice(-1), { id: next.tick * 10 + 9, title: "Магнит!", text: "3 секунды всё летит к вам" }]);
        } else if (e.t === "miss") beep("miss");
        else if (e.t === "level") beep("level");
        else if (e.t === "over") beep("over");
      }
      if (!next.events.some((e) => e.t !== "spawn") && next.falling.length) beep("tick");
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

  /* ---------- управление: только влево и вправо ---------- */
  const go = useCallback(
    (dir: -1 | 1) => {
      const s = g.current;
      if (!s || s.phase !== "play") return start();
      if (paused) return setPaused(false);
      setGame(walk(s, dir));
    },
    [paused, start],
  );
  useEffect(() => {
    if (tab !== "play") return;
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest("input, textarea")) return;
      const k = e.key.toLowerCase();
      const s = g.current;
      const dir = k === "arrowleft" || k === "a" || k === "ф" ? -1 : k === "arrowright" || k === "d" || k === "в" ? 1 : 0;
      if (dir) {
        e.preventDefault();
        // зажатая клавиша ходит сама, но новую игру начинает только отдельное нажатие
        if (e.repeat && (!s || s.phase !== "play")) return;
        go(dir);
      } else if (k === " " || k === "enter") {
        e.preventDefault();
        if (!s || s.phase !== "play") start();
        else setPaused((p) => !p);
      } else if (k === "escape" && s?.phase === "play") setPaused(true);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [tab, go, start]);

  // кнопки на корпусе: зажал — искатель идёт дальше
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const press = (dir: -1 | 1) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    go(dir);
    if (holdTimer.current) clearInterval(holdTimer.current);
    holdTimer.current = setInterval(() => g.current?.phase === "play" && setGame((s) => (s ? walk(s, dir) : s)), 170);
  };
  const release = () => {
    if (holdTimer.current) clearInterval(holdTimer.current);
    holdTimer.current = null;
  };
  useEffect(() => release, []);

  /* ---------- экран игры ---------- */
  const screen = (() => {
    const s = game;
    const pos = s?.pos ?? Math.floor(LANES / 2);
    const shift = (Math.floor(LANES / 2) - pos) / 2;
    const brokenNow = s?.broken && s.tick - s.broken.tick < 3 ? s.broken : null;
    const happy = !!s && s.tick - s.caughtAt < 1;
    const magnet = !!s && magnetOn(s);
    return (
      <svg className="lcd" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Экран игры">
        <Backdrop shift={shift} />
        {/* «негорящие» места, как на экране электронной игры */}
        {LANE_X.map((x) =>
          Array.from({ length: STEPS }, (_, k) => <circle key={`${x}-${k}`} cx={x} cy={itemY(k)} r="11" fill="#1c1917" opacity=".04" />),
        )}
        {s?.clouds.map((c) => <Cloud key={c.uid} x={LANE_X[c.lane]} age={s.tick - c.born} />)}

        {/* падающие вещички */}
        {/* магнит: поле вокруг искателя */}
        {magnet && (
          <g className="magnet-field" style={{ transform: `translateX(${LANE_X[pos]}px)` }}>
            <ellipse cx="0" cy="250" rx="70" ry="44" />
            <ellipse cx="0" cy="250" rx="46" ry="30" />
          </g>
        )}
        {s?.falling.map((f) => (
          <g
            key={f.uid}
            className={(f.item && f.item.rarity >= 4 ? "glow " : "") + (magnet && f.item ? "pulled" : "") + (f.bonus ? " bonus" : "")}
            style={{ transform: `translate(${LANE_X[f.lane]}px, ${itemY(f.step)}px) rotate(${f.bonus ? (f.step % 2 ? 12 : -12) : f.step * 35}deg) scale(${f.bonus ? 0.75 : 0.6})` }}
          >
            {f.item ? <ItemShape item={f.item} /> : <MagnetShape />}
          </g>
        ))}

        {/* разбилось */}
        {brokenNow && (
          <g transform={`translate(${LANE_X[brokenNow.lane]} ${GROUND - 4})`} className="splat">
            <path d="M-20 4 l7 -9 l5 5 l6 -11 l6 9 l7 -5 l6 11z" fill={brokenNow.item.color} stroke="#1c1917" strokeWidth="2" strokeLinejoin="round" />
            <text x="0" y="-22" textAnchor="middle" className="lcd-text" fontSize="17">
              ой!
            </text>
          </g>
        )}

        <Hero x={LANE_X[pos]} facing={s?.facing ?? 1} happy={happy} sad={!!brokenNow || s?.phase === "over"} />
        <path d={`M0 ${GROUND + 1} L${W} ${GROUND + 1}`} stroke="#1c1917" strokeWidth="2.5" />
        <Foreground shift={shift} />

        {/* табло */}
        <rect x="0" y="0" width={W} height="36" fill="#e9efd6" opacity=".7" />
        <text x={W / 2} y="27" textAnchor="middle" className="lcd-digits">
          {String(s?.score ?? save.best).padStart(5, "0")}
        </text>
        {s && (
          <>
            <g transform="translate(22 19)">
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
            {magnet && (
              <g transform="translate(300 10)">
                <g transform="translate(8 9) scale(.32)">
                  <MagnetShape />
                </g>
                <rect x="20" y="4" width="70" height="10" rx="5" fill="#fff" stroke="#1c1917" strokeWidth="1.6" />
                <rect x="20" y="4" width={70 * magnetLeft(s)} height="10" rx="5" fill="#e0604f" className="magnet-bar" />
              </g>
            )}
            <text x={W - 16} y="25" textAnchor="end" className="lcd-text" fontSize="15">
              ур. {s.level}
            </text>
          </>
        )}

        {/* надписи поверх */}
        {(!s || paused || s.phase === "over") && <rect x="0" y="0" width={W} height={H} fill="#e9efd6" opacity=".72" />}
        {!s && (
          <g textAnchor="middle">
            <text x={W / 2} y="110" className="lcd-title">
              Лови вещички!
            </text>
            <text x={W / 2} y="138" className="lcd-text" fontSize="14">
              детектор «{detector.name}»{save.best > 0 ? ` · рекорд ${save.best}` : ""}
            </text>
            <text x={W / 2} y="174" className="lcd-text blink" fontSize="15">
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
            <text x={W / 2} y="166" className="lcd-text blink" fontSize="14">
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
              <div
                className="device-screen"
                onPointerDown={(e) => {
                  // нажатие на левую или правую половину экрана — шаг туда
                  const r = e.currentTarget.getBoundingClientRect();
                  go(e.clientX - r.left < r.width / 2 ? -1 : 1);
                }}
              >
                {screen}
                <div className="toasts" aria-live="polite">
                  {toasts.map((t) => (
                    <div key={t.id} className={"toast-new" + (t.item ? "" : " toast-bonus")}>
                      {t.item ? (
                        <ItemGlyph item={t.item} size={34} />
                      ) : (
                        <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true">
                          <circle r="16" fill="#fff" stroke="#e0604f" strokeWidth="2.5" />
                          <g transform="scale(.55)">
                            <MagnetShape />
                          </g>
                        </svg>
                      )}
                      <span>
                        <small>{t.title}</small>
                        <b>{t.text}</b>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="device-pad">
              <button aria-label="Влево" onPointerDown={press(-1)} onPointerUp={release} onPointerLeave={release} onPointerCancel={release}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
              <button aria-label="Вправо" onPointerDown={press(1)} onPointerUp={release} onPointerLeave={release} onPointerCancel={release}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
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
            Вставайте под облачко, пока вещичка не упала: стрелки ← → или A и D. На телефоне — большие кнопки или нажатие на левую и правую половину
            экрана. Три разбитых вещички — и игра окончена. Пробел — пауза.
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
