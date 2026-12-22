"use client";

/* =====================================================================
   ИГРА «ЛОВИ ВЕЩИЧКИ» — экран, управление, коллекция и детекторы.
   Правила — в src/game/engine.ts, вещички и детекторы — в src/game/items.ts,
   сохранение — в src/game/save.ts.
   ===================================================================== */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { LIVES, SPOTS, STEPS, isLeft, isUp, magnetLeft, magnetOn, move, newGame, step, stepMs, type GameState, type Spot } from "@/game/engine";
import { CATEGORIES, DETECTORS, ITEMS, RARITIES, getDetector, type Category, type GameItem } from "@/game/items";
import { EMPTY, addRun, loadSave, writeSave, type Save } from "@/game/save";
import ItemGlyph, { ItemShape } from "./ItemGlyph";
import "./game.css";

type Tab = "play" | "collection" | "detectors";
type Toast = { id: number; item?: GameItem; title: string; text: string };

/* ---------- экран: геометрия (480 × 300; художнику — то же × 4) ---------- */
const W = 480, H = 300;
/** облачка: два выше ближе к середине (0, 2), два ниже по краям (1, 3) */
const CLOUD: Record<Spot, [number, number]> = { 0: [126, 70], 1: [50, 122], 2: [354, 70], 3: [430, 122] };
/** где чемодан ловит вещичку у каждого облачка */
/* Дусоч рисуется на холсте 480×600, на экране — в 4 раза меньше (120×150), ногами на земле по центру.
   Точки, куда влетает вещичка, — проём чемодана на рисунках (top ≈ (345, 75), низ ≈ (290, 305) холста). */
const HERO_W = 120, HERO_H = 150;
const HERO_X = 240 - HERO_W / 2;
const fromArt = (x: number, y: number, left: boolean): [number, number] => {
  const sx = HERO_X + x / 4;
  return [left ? 480 - sx : sx, 294 - HERO_H + y / 4];
};
const CATCH: Record<Spot, [number, number]> = {
  0: fromArt(345, 75, true), 1: fromArt(290, 305, true), 2: fromArt(345, 75, false), 3: fromArt(290, 305, false),
};
/** Где вещичка на шаге k: от облачка к чемодану, с ускорением, как при падении */
const at = (sp: Spot, k: number): [number, number] => {
  const [cx, cy] = CLOUD[sp];
  const [px, py] = CATCH[sp];
  const t = (k + 0.55) / STEPS;
  // округляем до сотых: Math.pow на сервере и в браузере может дать разные последние знаки,
  // и React ругается, что разметка не совпала
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return [r2(cx + (px - cx) * t), r2(cy + 14 + (py - 6 - cy - 14) * Math.pow(t, 1.5))];
};
const GROUND = 294;
/** сколько после проигрыша кнопки не запускают новую игру, мс */
const OVER_LOCK_MS = 1500;
/** размер падающей вещички: значок ~48 × ITEM_SCALE в координатах экрана игры */
const ITEM_SCALE = 0.9;
/** параллакс: насколько слой уходит, когда искатель поворачивается к другой стороне */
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

/* ---------- искатель с чемоданом и детектором (временный рисунок — заменится на настоящего героя) ---------- */
// Дусоч — кадры художника из public/game/dusoch (смотрит вправо; влево — зеркально)
const FRAMES = {
  idle: [1, 2, 3, 4].map((n) => `/game/dusoch/idle-${n}.webp`),
  idleTop: [1, 2, 3, 4].map((n) => `/game/dusoch/idle-top-${n}.webp`),
  catch: [1, 2].map((n) => `/game/dusoch/catch-${n}.webp`),
  catchTop: [1, 2].map((n) => `/game/dusoch/catch-top-${n}.webp`),
  fail: [1, 2, 3, 4].map((n) => `/game/dusoch/fail-${n}.webp`), // проигрыш: понурился, над головой каракуля
};
const ALL_FRAMES = [...FRAMES.idle, ...FRAMES.idleTop, ...FRAMES.catch, ...FRAMES.catchTop, ...FRAMES.fail];
const IDLE_MS = 170; // ~6 кадров в секунду — дыхание
const CATCH_MS = 100; // 10 кадров в секунду — радость от поимки
const FAIL_MS = 200; // 5 кадров в секунду — грустит после проигрыша

function useClock(ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((v) => v + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

/* Детектор на поясе. В каждом кадре Дусоча на поясе есть коричневая петелька —
   BELT хранит её центр (в пикселях холста 480×600), посчитан по рисункам.
   Кадры детектора выровнены так, что розовая точка художника (место крепления)
   стоит в BELT_DOT их холста 144×144; сама точка из кадров убрана. */
const BELT: Record<string, [number, number]> = {
  "catch-1": [154, 390], "catch-2": [154, 390], "catch-top-1": [194, 361], "catch-top-2": [194, 361],
  "fail-1": [152, 341], "fail-2": [150, 340], "fail-3": [150, 339], "fail-4": [149, 339],
  "idle-1": [154, 390], "idle-2": [154, 390], "idle-3": [153, 391], "idle-4": [152, 391],
  "idle-top-1": [198, 361], "idle-top-2": [196, 362], "idle-top-3": [194, 361], "idle-top-4": [194, 362],
};
const BELT_SIZE = 144;
const BELT_DOT: [number, number] = [64, 28];
/** анимации детекторов на поясе; детектор без рисунка на поясе не показывается */
const BELT_ART: Partial<Record<string, { frames: string[]; ms: number; dot?: [number, number] }>> = {
  pishchalka: { frames: Array.from({ length: 18 }, (_, i) => `/game/belt/pishchalka-${i + 1}.webp`), ms: 100 },
  zvonar: { frames: Array.from({ length: 11 }, (_, i) => `/game/belt/zvonar-${i + 1}.webp`), ms: 100 },
  // у Чуйки точка крепления на лбу, а сверху уши — поэтому точка в кадре стоит ниже
  chuyka: { frames: Array.from({ length: 10 }, (_, i) => `/game/belt/chuyka-${i + 1}.webp`), ms: 100, dot: [72, 52] },
  veshichkometr: { frames: Array.from({ length: 10 }, (_, i) => `/game/belt/veshichkometr-${i + 1}.webp`), ms: 100 },
};

function BeltDetector({ detectorId, heroFrame }: { detectorId: string; heroFrame: string }) {
  const art = BELT_ART[detectorId];
  const n = useClock(art?.ms ?? 1000);
  const key = heroFrame.split("/").pop()!.replace(".webp", "");
  const pt = BELT[key];
  if (!art || !pt) return null;
  const cur = art.frames[n % art.frames.length];
  const dot = art.dot ?? BELT_DOT;
  const x = HERO_X + (pt[0] - dot[0]) / 4;
  const y = 294 - HERO_H + (pt[1] - dot[1]) / 4;
  return (
    <>
      {art.frames.map((src) => (
        <image key={src} href={src} x={x} y={y} width={BELT_SIZE / 4} height={BELT_SIZE / 4} opacity={src === cur ? 1 : 0} />
      ))}
    </>
  );
}

function Hero({ pos, happy, over = false, detectorId }: { pos: Spot; happy: boolean; over?: boolean; detectorId: string }) {
  const left = isLeft(pos);
  const up = isUp(pos);
  const idleN = useClock(IDLE_MS);
  const catchN = useClock(CATCH_MS);
  const failN = useClock(FAIL_MS);
  const set = happy ? (up ? FRAMES.catchTop : FRAMES.catch) : up ? FRAMES.idleTop : FRAMES.idle;
  const cur = over ? FRAMES.fail[failN % FRAMES.fail.length] : set[(happy ? catchN : idleN) % set.length];
  // все кадры лежат в документе сразу — так они загружаются заранее и не мигают при смене
  return (
    <g className="hero" transform={left ? "translate(480 0) scale(-1 1)" : undefined}>
      {ALL_FRAMES.map((src) => (
        <image key={src} href={src} x={HERO_X} y={294 - HERO_H} width={HERO_W} height={HERO_H} opacity={src === cur ? 1 : 0} />
      ))}
      <BeltDetector detectorId={detectorId} heroFrame={cur} />
    </g>
  );
}

/* ---------- облачко; когда из него что-то выпадает — «пыхает» ---------- */
/* Облачка художника: у каждого места своё облако со своей анимацией (холст 360×240).
   Места без рисунка пока показывают временное облачко. */
const CLOUD_ART: Partial<Record<Spot, { frames: string[]; ms: number; glow: string }>> = {
  0: { frames: Array.from({ length: 12 }, (_, i) => `/game/clouds/storm-${i + 1}.webp`), ms: 90, glow: "#bfefff" }, // грозовое
  1: { frames: Array.from({ length: 12 }, (_, i) => `/game/clouds/rain-${i + 1}.webp`), ms: 90, glow: "#bfefff" }, // дождевое
  2: { frames: Array.from({ length: 12 }, (_, i) => `/game/clouds/third-${i + 1}.webp`), ms: 90, glow: "#bfefff" }, // третье, справа сверху
  3: { frames: Array.from({ length: 12 }, (_, i) => `/game/clouds/fourth-${i + 1}.webp`), ms: 90, glow: "#bfefff" }, // четвёртое, справа снизу (кадры повёрнуты на 90° по часовой)
};
const CLOUD_W = 90, CLOUD_H = 60; // на экране игры = холст 360×240 один к одному (на экране 1920×1200 — 360×240)
const GLOW_DEFAULT = "#fff3b0";

function CloudArt({ frames, ms }: { frames: string[]; ms: number }) {
  const n = useClock(ms);
  const cur = frames[n % frames.length];
  return (
    <>
      {frames.map((src) => (
        <image key={src} href={src} x={-CLOUD_W / 2} y={-CLOUD_H / 2 - 4} width={CLOUD_W} height={CLOUD_H} opacity={src === cur ? 1 : 0} />
      ))}
    </>
  );
}

/* вспышка, когда из облачка выпадает вещичка: свечение позади и свет поверх.
   glowKey меняется при каждом выпадении — элемент пересоздаётся и анимация играет заново */
function CloudGlow({ glowKey, color, front }: { glowKey: number; color: string; front?: boolean }) {
  if (glowKey < 0) return null;
  const id = `cg-${front ? "f" : "b"}-${color.slice(1)}`;
  return (
    <g key={glowKey} className={front ? "cloud-light" : "cloud-glow"}>
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor="#fff" stopOpacity={front ? 0.9 : 1} />
          <stop offset=".35" stopColor={color} stopOpacity={front ? 0.6 : 0.9} />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="0" cy="-2" rx={front ? 46 : 74} ry={front ? 30 : 52} fill={`url(#${id})`} />
    </g>
  );
}

const Cloud = ({ spot, x, y, puff, flip, glowKey }: { spot: Spot; x: number; y: number; puff: boolean; flip: boolean; glowKey: number }) => {
  const art = CLOUD_ART[spot];
  const color = art?.glow ?? GLOW_DEFAULT;
  return (
    <g transform={`translate(${x} ${y})`}>
      <CloudGlow key={`b${glowKey}`} glowKey={glowKey} color={color} />
      <g className={puff ? "cloud-puff" : undefined}>
        {art ? (
          <CloudArt frames={art.frames} ms={art.ms} />
        ) : (
          <g transform={`scale(${(flip ? -1 : 1) * 1.36} 1.36)`}>
            <path d="M-30 10 q-7 -15 9 -18 q3 -15 20 -11 q11 -11 24 2 q15 0 11 15 q7 11 -7 13 l-51 0 q-11 0 -6 -1z" fill="#e7defa" stroke="#1c1917" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M-9 0 l3 -3 l3 3 l-3 3z M9 4 l2 -2 l2 2 l-2 2z" fill="#8b5cf6" opacity=".8" />
          </g>
        )}
      </g>
      <CloudGlow key={`f${glowKey}`} glowKey={glowKey} color={color} front />
    </g>
  );
};

/* ---------- фон художника: небо, облака, три слоя параллакса и анимированная земля ----------
   Все рисунки — на холсте 1920×1200 (экран ×4). Слои обрезаны сверху по пустому месту:
   TOP — сколько пикселей срезано, чтобы поставить слой на своё место. */
const BG = "/game/bg";
const LAYERS = [
  { src: `${BG}/back.webp`, top: 400, k: PARALLAX.far }, // горы
  { src: `${BG}/middle.webp`, top: 592, k: PARALLAX.mid }, // светлые холмы с кустами
  { src: `${BG}/front.webp`, top: 704, k: PARALLAX.near }, // холмы с деревьями
];
const GROUND_TOP = 848;
const GROUND_FRAMES = [1, 2, 3, 4].map((n) => `${BG}/ground-${n}.webp`);
const GROUND_MS = 220; // трава колышется ~4–5 кадров в секунду

function Backdrop({ shift }: { shift: number }) {
  return (
    <>
      <image href={`${BG}/sky.webp`} x="0" y="0" width={W} height={H} preserveAspectRatio="none" />
      <SkyClouds />
      {LAYERS.map(({ src, top, k }) => {
        // слой нарисован ровно по экрану, поэтому чуть увеличиваем его (от низа),
        // чтобы при сдвиге параллакса не открывались края
        const pad = Math.abs(shift) * k + 1;
        const scale = (W + pad * 2) / W;
        const h = ((1200 - top) / 4) * scale;
        return (
          <g key={src} className="layer" style={{ transform: `translateX(${shift * k}px)` }}>
            <image href={src} x={-pad} y={H - h} width={W + pad * 2} height={h} preserveAspectRatio="none" />
          </g>
        );
      })}
    </>
  );
}

/* земля, на которой стоит Дусоч: не сдвигается, только колышется трава */
function Ground() {
  const n = useClock(GROUND_MS);
  const cur = GROUND_FRAMES[n % GROUND_FRAMES.length];
  const h = (1200 - GROUND_TOP) / 4;
  return (
    <g>
      {GROUND_FRAMES.map((src) => (
        <image key={src} href={src} x="0" y={H - h} width={W} height={h} opacity={src === cur ? 1 : 0} />
      ))}
    </g>
  );
}

/* облака на небе: время от времени выплывают справа и уплывают влево,
   на случайной высоте и через случайные промежутки */
const SKY_CLOUDS = [
  { src: `${BG}/cloud-1.webp`, w: 418 / 4, h: 99 / 4 },
  { src: `${BG}/cloud-2.webp`, w: 185 / 4, h: 86 / 4 },
];
const SKY = {
  yMin: 38, yMax: 92, // по высоте — между табло и вершинами гор
  durMin: 26, durMax: 46, // секунд на перелёт через экран
  gapMin: 4, gapMax: 12, // секунд между облаками
};
type SkyCloud = { id: number; kind: number; y: number; size: number; dur: number; delay: number };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function SkyClouds() {
  const [list, setList] = useState<SkyCloud[]>([]);
  useEffect(() => {
    let id = 0;
    const make = (delay: number): SkyCloud => ({
      id: id++,
      kind: Math.random() < 0.5 ? 0 : 1,
      y: rnd(SKY.yMin, SKY.yMax),
      size: rnd(0.8, 1.15),
      dur: rnd(SKY.durMin, SKY.durMax),
      delay,
    });
    // при открытии в небе уже плывут пара облаков (отрицательная задержка — «уже в пути»)
    setList([make(-rnd(4, 14)), make(-rnd(16, 30))]);
    let timer: ReturnType<typeof setTimeout>;
    const spawn = () => {
      setList((l) => [...l, make(0)]);
      timer = setTimeout(spawn, rnd(SKY.gapMin, SKY.gapMax) * 1000);
    };
    timer = setTimeout(spawn, rnd(2, 6) * 1000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      {list.map((c) => {
        const t = SKY_CLOUDS[c.kind];
        const w = t.w * c.size;
        return (
          <g
            key={c.id}
            className="sky-cloud"
            style={
              {
                "--from": `${W + 4}px`,
                "--to": `${-w - 4}px`,
                animationDuration: `${c.dur}s`,
                animationDelay: `${c.delay}s`,
              } as CSSProperties
            }
            onAnimationEnd={() => setList((l) => l.filter((x) => x.id !== c.id))}
          >
            <image href={t.src} x="0" y={c.y} width={w} height={t.h * c.size} />
          </g>
        );
      })}
    </>
  );
}

/** «10 секунд», «3 секунды», «1,5 секунды» */
function secondsText(ms: number) {
  const sec = ms / 1000;
  if (!Number.isInteger(sec)) return `${String(sec).replace(".", ",")} секунды`;
  const n10 = sec % 10, n100 = sec % 100;
  const word = n10 === 1 && n100 !== 11 ? "секунду" : n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14) ? "секунды" : "секунд";
  return `${sec} ${word}`;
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

  /* после проигрыша кнопки ненадолго не запускают новую игру — чтобы успеть увидеть счёт и улов */
  const overLock = useRef(0);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!locked) return;
    const t = setTimeout(() => setLocked(false), Math.max(0, overLock.current - Date.now()));
    return () => clearTimeout(t);
  }, [locked]);

  const start = useCallback(() => {
    if (Date.now() < overLock.current) return;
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
          if (e.first) setToasts((ts) => [...ts.slice(-1), { id: next.tick * 10 + e.spot, item: e.item, title: "Новая вещичка!", text: e.item.name }]);
        } else if (e.t === "bonus") {
          beep("magnet");
          setToasts((ts) => [...ts.slice(-1), { id: next.tick * 10 + 9, title: "Магнит!", text: `${secondsText(next.magnetFor)} всё летит к вам` }]);
        } else if (e.t === "miss") beep("miss");
        else if (e.t === "level") beep("level");
        else if (e.t === "over") beep("over");
      }
      if (!next.events.some((e) => e.t !== "spawn") && next.falling.length) beep("tick");
      if (next.phase === "over") {
        overLock.current = Date.now() + OVER_LOCK_MS;
        setLocked(true);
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

  /* ---------- управление: чемодан к одному из четырёх облачков ---------- */
  const go = useCallback(
    (sp: Spot) => {
      const s = g.current;
      if (!s || s.phase !== "play") return start();
      if (paused) return setPaused(false);
      setGame(move(s, sp));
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
      // как в «Ну, погоди!»: Q и A — слева сверху и снизу, P и L — справа
      const map: Record<string, Spot> = { q: 0, "й": 0, a: 1, "ф": 1, p: 2, "з": 2, l: 3, "д": 3 };
      let sp: Spot | null = k in map ? map[k] : null;
      // стрелки: влево-вправо — сторона, вверх-вниз — высота
      if (k === "arrowleft") sp = isUp(pos) ? 0 : 1;
      if (k === "arrowright") sp = isUp(pos) ? 2 : 3;
      if (k === "arrowup") sp = isLeft(pos) ? 0 : 2;
      if (k === "arrowdown") sp = isLeft(pos) ? 1 : 3;
      if (sp !== null) {
        e.preventDefault();
        if (e.repeat) return;
        go(sp);
      } else if (k === " " || k === "enter") {
        e.preventDefault();
        if (!s || s.phase !== "play") start();
        else setPaused((p) => !p);
      } else if (k === "escape" && s?.phase === "play") setPaused(true);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [tab, go, start]);

  const press = (sp: Spot) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    go(sp);
  };

  /* ---------- экран игры ---------- */
  const screen = (() => {
    const s = game;
    const pos: Spot = s?.pos ?? 1;
    const shift = isLeft(pos) ? 0.5 : -0.5;
    const brokenNow = s?.broken && s.tick - s.broken.tick < 3 ? s.broken : null;
    const happy = !!s && s.tick - s.caughtAt < 1;
    const magnet = !!s && magnetOn(s);
    return (
      <svg className="lcd" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Экран игры">
        <Backdrop shift={shift} />
        <Ground />
        {/* «негорящие» места, как на экране электронной игры */}
        {SPOTS.map((sp) =>
          Array.from({ length: STEPS }, (_, k) => {
            const [x, y] = at(sp, k);
            return <circle key={`${sp}-${k}`} cx={x} cy={y} r="11" fill="#1c1917" opacity=".045" />;
          }),
        )}
        {SPOTS.map((sp) => (
          <Cloud key={sp} spot={sp} x={CLOUD[sp][0]} y={CLOUD[sp][1]} flip={!isLeft(sp)} puff={!!s && s.tick - s.puffAt[sp] < 1} glowKey={s ? s.puffAt[sp] : -1} />
        ))}

        {/* магнит: поле вокруг чемодана */}
        {magnet && (
          <g className="magnet-field" style={{ transform: `translate(${CATCH[pos][0]}px, ${CATCH[pos][1] + 8}px)` }}>
            <ellipse rx="44" ry="30" />
            <ellipse rx="28" ry="19" />
          </g>
        )}

        {/* разбилось */}
        {brokenNow && (
          <g transform={`translate(${CATCH[brokenNow.spot][0] + (isLeft(brokenNow.spot) ? -34 : 34)} ${GROUND - 4})`} className="splat">
            <path d="M-20 4 l7 -9 l5 5 l6 -11 l6 9 l7 -5 l6 11z" fill={brokenNow.item.color} stroke="#1c1917" strokeWidth="2" strokeLinejoin="round" />
            <text x="0" y="-22" textAnchor="middle" className="lcd-text" fontSize="17">
              ой!
            </text>
          </g>
        )}

        {s?.phase !== "over" && <Hero pos={pos} happy={happy} detectorId={detector.id} />}

        {/* летящие вещички — поверх Дусоча и чемодана */}
        {s?.falling.map((f) => {
          const [x, y] = at(f.spot, f.step);
          return (
            <g
              key={f.uid}
              className={(f.item && f.item.rarity >= 4 ? "glow " : "") + (f.pulled ? "pulled" : "") + (f.bonus ? " bonus" : "")}
              style={{ transform: `translate(${x}px, ${y}px) rotate(${f.bonus ? (f.step % 2 ? 12 : -12) : (isLeft(f.spot) ? 1 : -1) * f.step * 60}deg) scale(${f.bonus ? 0.75 : ITEM_SCALE})` }}
            >
              {f.item ? <ItemShape item={f.item} /> : <MagnetShape />}
            </g>
          );
        })}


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
              Охота за вещичками!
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
            <text x={W / 2} y="80" className="lcd-title">
              Игра окончена
            </text>
            <text x={W / 2} y="106" className="lcd-text" fontSize="16">
              {last?.best ? "новый рекорд! " : ""}
              {s.score} очков · +{s.coins} монеток
            </text>
            {!locked && (
              <text x={W / 2} y="130" className="lcd-text blink" fontSize="14">
                ещё раз — любая кнопка
              </text>
            )}
          </g>
        )}
        {/* после проигрыша Дусоч стоит поверх затемнения — чтобы было видно, как он грустит */}
        {s?.phase === "over" && <Hero pos={pos} happy={false} over detectorId={detector.id} />}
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
                <button aria-label="Слева сверху (Q)" onPointerDown={press(0)}>
                  <i>Q</i>
                </button>
                <button aria-label="Слева снизу (A)" onPointerDown={press(1)}>
                  <i>A</i>
                </button>
              </div>
              <div
                className="device-screen"
                onPointerDown={(e) => {
                  // нажатие на четверть экрана — чемодан туда
                  const r = e.currentTarget.getBoundingClientRect();
                  const left = e.clientX - r.left < r.width / 2;
                  const up = e.clientY - r.top < r.height * 0.6;
                  go((left ? (up ? 0 : 1) : up ? 2 : 3) as Spot);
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
              <div className="device-btns">
                <button aria-label="Справа сверху (P)" onPointerDown={press(2)}>
                  <i>P</i>
                </button>
                <button aria-label="Справа снизу (L)" onPointerDown={press(3)}>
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
            Подставляйте чемодан к облачку, пока вещичка не упала: Q и A — слева сверху и снизу, P и L — справа, или стрелки. На телефоне —
            кнопки по бокам или нажатие на угол экрана. Три разбитых вещички — и игра окончена. Пробел — пауза.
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

      {tab === "collection" && (
        <Collection
          save={save}
          links={links}
          onReset={() => {
            setSave({ ...EMPTY });
            setGame(null);
            setLast(null);
            setToasts([]);
            setTab("play");
          }}
        />
      )}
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
function Collection({ save, links, onReset }: { save: Save; links: Record<string, string>; onReset: () => void }) {
  const [confirm, setConfirm] = useState(false);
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
      {/* сброс прогресса: в два нажатия, чтобы не стереть всё случайно */}
      <div className="reset">
        {!confirm ? (
          <button className="reset-btn" onClick={() => setConfirm(true)}>
            Сбросить прогресс
          </button>
        ) : (
          <div className="reset-confirm" role="alertdialog" aria-label="Сбросить прогресс">
            <span>Начать заново? Пропадут коллекция, монетки, купленные детекторы и рекорд.</span>
            <button className="reset-btn danger" onClick={() => { setConfirm(false); onReset(); }}>
              Да, сбросить
            </button>
            <button className="reset-btn" onClick={() => setConfirm(false)}>
              Отмена
            </button>
          </div>
        )}
      </div>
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
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="det-pic" src={`/game/detectors/${d.id}.webp`} alt="" width={256} height={256} />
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
