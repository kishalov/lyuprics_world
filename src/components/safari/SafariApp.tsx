"use client";

/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — ЭКРАН ИГРЫ
   Вкладки: Играть / Задания / Магазин / Герои.
   Забег живёт в ref-ах и рисуется на canvas каждый кадр; React отвечает
   только за меню, табло (обновляется ~10 раз в секунду) и итоги.
   ===================================================================== */

import { useCallback, useEffect, useRef, useState } from "react";
import "../game/game.css";
import "./safari.css";
import { BOARDS, BUFFS, CHARACTERS, getCharacter, type Board, type BuffId, type Character, type MissionStat } from "@/safari/content";
import { AVALANCHE, DT, PHYS, PICKUP, honeyAt, kmh, newRun, step, syrupAt, type Input, type RunState } from "@/safari/engine";
import { EMPTY_SAFARI, applyRun, currentMissions, loadSafari, missionProgress, writeSafari, type RunResult, type SafariSave } from "@/safari/save";
import { SafariAudio } from "./audio";
import { VIEW_H, VIEW_W, addDebris, addPopup, addSplash, carryEnv, boardAnimated, boardArt, draw, drawBoard, rainLevel, moveCamera, newLook, setHandFont, type Look } from "./render";

/** экраны меню: главное (задания и старт) и магазин с тремя вкладками */
type View = "main" | "shop";
type ShopTab = "buffs" | "heroes" | "boards";
type Phase = "menu" | "play" | "paused" | "over";

/** после падения столько мс кнопки не запускают новый забег — чтобы успеть посмотреть итоги */
const OVER_LOCK_MS = 1000;
/** в начале забега задания висят на экране, а время замедлено: сколько секунд и во сколько раз медленнее */
const INTRO_SECS = 3;
const INTRO_SLOW = 0.25;
/** прыжок над пропастью: время идёт медленнее (во столько раз), плавно входит и выходит */
const EPIC_SLOW = 0.35;
const EPIC_IN = 7;
const EPIC_OUT = 4;
/** последние столько секунд замедление плавно уходит */
const INTRO_EASE = 0.7;

/** монетка в табло и меню — та же нарисованная картинка, что и в игре */
function Coin({ size = 20 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="coin" src="/game/safari/items/coin.png" width={size} height={size} alt="" aria-hidden="true" />;
}

const fmt = (n: number) => Math.round(n).toLocaleString("ru");

/** уведомление внизу: ход задания или «выполнено» */
interface Toast {
  id: string;
  key: string;
  text: string;
  done: boolean;
  have: number;
  need: number;
}
/** задания «на количество» — про них показываем, сколько сделано из скольких.
    Метры, монетки, очки и рекорды (комбо, время в воздухе, двойное сальто) — нет: они растут непрерывно или
    выполняются одним махом */
const COUNT_STATS = new Set<MissionStat>(["flips", "perfect", "rocks", "honey", "syrup", "chasms", "pickups", "bounces", "smashed", "flipHoney", "flipRock", "flipChasm", "flipRamp", "perfectFlips"]);

export default function SafariApp() {
  const [save, setSave] = useState<SafariSave>(EMPTY_SAFARI);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("main");
  const [shopTab, setShopTab] = useState<ShopTab>("buffs");
  const viewRef = useRef<View>("main");
  /** полноэкранный режим — везде; поворот экрана — только на телефонах и планшетах (touch) */
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [touch, setTouch] = useState(false);
  const [phase, setPhase] = useState<Phase>("menu");
  const [zen, setZen] = useState(false);
  const [hud, setHud] = useState({ score: 0, coins: 0, dist: 0, combo: 0, kmh: 0, power: 0, magnet: 0, feather: 0, totem: false, knocked: false, getUp: 0, danger: 0 });
  const [result, setResult] = useState<(RunResult & { score: number; dist: number; coins: number; zen: boolean; end?: "avalanche" | "chasm" | "quit" }) | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<RunState | null>(null);
  const look = useRef<Look | null>(null);
  const input = useRef<Input>({ down: false, pressed: false });
  const phaseRef = useRef<Phase>("menu");
  const lockUntil = useRef(0);
  /** уведомления внизу во время забега: какие задания уже выполнены в этом забеге */
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toasted = useRef(new Set<string>());
  /** сколько было по каждому заданию на прошлой проверке — чтобы показать «2 из 5», когда счётчик подрос */
  const lastProg = useRef(new Map<string, number>());
  const toastTimers = useRef(new Map<string, number>());
  /** сколько секунд ещё показывать задания в замедлении */
  const introLeft = useRef(0);
  const [intro, setIntro] = useState(false);
  const saveRef = useRef(save);
  /** музыка и звуки (синтез в браузере) */
  const audio = useRef<SafariAudio | null>(null);
  useEffect(() => {
    saveRef.current = save;
    phaseRef.current = phase;
    viewRef.current = view;
  }, [save, phase, view]);
  // из паузы вернулись в забег или забег кончился — меню снова открывается с главного экрана
  useEffect(() => {
    if (phase === "play" || phase === "over") setView("main");
  }, [phase]);

  /* ---------- звук ---------- */
  useEffect(() => {
    audio.current?.set(save.sound);
  }, [save.sound]);
  // пауза и другие вкладки сайта — тишина
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    // пауза теперь — то же меню: музыка играет, шелест доски стихает сам
    a.wake();
  }, [phase]);
  useEffect(() => {
    const vis = () => (document.hidden ? audio.current?.sleep() : audio.current?.wake());
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      audio.current?.destroy();
      audio.current = null;
    };
  }, []);
  /** браузер включает звук только после нажатия: зовём из любых нажатий в игре */
  const wakeSound = useCallback(() => {
    const a = (audio.current ||= new SafariAudio());
    a.set(saveRef.current.sound);
    a.unlock();
  }, []);

  /* ---------- сохранение ---------- */
  useEffect(() => {
    setSave(loadSafari());
    setReady(true);
    setHandFont(getComputedStyle(document.body).getPropertyValue("--hand"));
  }, []);
  useEffect(() => {
    if (ready) writeSafari(save);
  }, [save, ready]);

  const char = getCharacter(save.char);

  /** новый забег (или фон меню) вместо старого; время суток и погода переходят в него —
      не сбрасываются после проигрыша */
  const replaceRun = (next: RunState) => {
    const prev = look.current;
    const prevTime = run.current?.time ?? 0;
    run.current = next;
    const lk = newLook(next.terrain.seed);
    if (prev) carryEnv(prev, prevTime, lk);
    look.current = lk;
  };
  /* фон меню: тот же склон, герой катится сам в дзен-режиме */
  const demo = useCallback((charId?: string) => {
    replaceRun(newRun({ charId: charId || saveRef.current.char, board: saveRef.current.board, zen: true }));
  }, []);
  useEffect(() => {
    if (ready && !run.current) demo();
  }, [ready, demo]);

  /* ---------- старт и конец забега ---------- */
  const start = useCallback(() => {
    if (Date.now() < lockUntil.current) return;
    const s = saveRef.current;
    const buffs: Partial<Record<BuffId, boolean>> = {};
    if (!zen) for (const b of BUFFS) buffs[b.id] = !!s.equip[b.id] && (s.buffs[b.id] || 0) > 0;
    replaceRun(newRun({ charId: s.char, board: s.board, zen, buffs }));
    input.current = { down: false, pressed: false };
    setResult(null);
    toasted.current = new Set();
    lastProg.current = new Map();
    for (const tm of toastTimers.current.values()) window.clearTimeout(tm);
    toastTimers.current = new Map();
    setToasts([]);
    // задания в замедлении — только в обычном режиме и пока они есть
    const show = !zen && currentMissions(s).length > 0;
    introLeft.current = show ? INTRO_SECS : 0;
    setIntro(show);
    setPhase("play");
  }, [zen]);

  const finish = useCallback((r: RunState) => {
    const s = saveRef.current;
    const took = (id: BuffId) => !r.zen && !!s.equip[id] && (s.buffs[id] || 0) > 0;
    // щит тратится, только если спас; магнит и ветер — сразу за забег
    const used = { shield: took("shield") && !r.buffs.shield, magnet: took("magnet"), wind: took("wind") };
    const res = applyRun(s, r.stats, used, r.zen);
    setSave(res.save);
    setResult({ ...res, score: r.stats.score, dist: r.stats.distance, coins: r.stats.coins, zen: r.zen, end: r.end });
    lockUntil.current = Date.now() + OVER_LOCK_MS;
    setPhase("over");
  }, []);

  /* ---------- игровой цикл ---------- */
  useEffect(() => {
    if (!ready) return;
    const cv = canvas.current!;
    const ctx = cv.getContext("2d")!;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let hudT = 0;
    let demoJump = 0;
    // насколько сейчас включено замедление над пропастью: 0…1
    let epic = 0;
    let scale = 1;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = run.current;
      const lk = look.current;
      if (!s || !lk) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const ph = phaseRef.current;
      if (ph !== "paused") {
        // замедление в начале забега: время идёт в INTRO_SLOW раз медленнее, в конце плавно разгоняется
        scale = 1;
        if (ph === "play" && introLeft.current > 0) {
          introLeft.current = Math.max(0, introLeft.current - dt);
          const k = Math.min(1, introLeft.current / INTRO_EASE);
          scale = 1 - (1 - INTRO_SLOW) * k;
          if (introLeft.current === 0) setIntro(false);
        }
        // летим над пропастью и ещё можем долететь — эпичное замедление
        const p = s.rider;
        const c = s.terrain.chasmAt(p.x, 30);
        const over = ph === "play" && !s.over && !p.grounded && !!c && p.x < c.x + c.w && p.vx > 0 && p.y < s.terrain.y(c.x + c.w) + 30;
        epic = over ? Math.min(1, epic + dt * EPIC_IN) : Math.max(0, epic - dt * EPIC_OUT);
        scale *= 1 - (1 - EPIC_SLOW) * epic;
        // запас времени не копится больше четверти секунды: иначе после долгой паузы мир «догонял» бы
        // секунды разом
        acc = Math.min(acc + dt * scale, 0.25);
        // забег окончен и стоит экран итогов — время не копим вовсе. Раньше оно копилось всё время,
        // пока висели итоги, и новый забег сразу «проматывал» эти секунды: лавина накрывала или
        // герой улетал в пропасть, не успев начать
        if (ph === "over" && s.over) acc = 0;
        while (acc >= DT) {
          acc -= DT;
          let inp = input.current;
          if (ph !== "play") {
            // в меню и после падения склон катится сам: изредка прыжок
            demoJump -= DT;
            const jump = s.rider.grounded && demoJump <= 0;
            if (jump) demoJump = 2 + Math.random() * 3;
            inp = { down: false, pressed: jump };
          }
          step(s, inp);
          input.current.pressed = false;
          for (const e of s.events) {
            if (e.t === "smash") addDebris(lk, e.x, e.y);
            if (ph !== "play") continue;
            audio.current?.event(e);
            if (e.t === "land" && (e.flips || e.perfect)) {
              const title = e.flips ? (e.flips > 1 ? `Сальто ×${e.flips}!` : "Сальто!") : "Идеально!";
              const sub = `+${e.points}${e.combo > 1 ? ` · комбо ×${e.combo}` : ""}${e.flips && e.perfect ? " · идеально" : ""}`;
              addPopup(lk, s, title, e.flips ? "#e0604f" : "#2d8d5f", sub);
            } else if (e.t === "steep") addPopup(lk, s, "Крутой спуск!", "#3b6fb5");
            else if (e.t === "sticky") {
              addSplash(lk, s, s.rider.x, 6);
              // подсказку под надписью — только в первый раз за забег
              addPopup(lk, s, "Липко!", "#c98612", !lk.honeyHinted ? "мёд тормозит — прыгайте на него сверху" : undefined);
              lk.honeyHinted = true;
            }
            else if (e.t === "pickup")
              addPopup(
                lk,
                s,
                e.kind === "magnet" ? "Магнит!" : e.kind === "feather" ? "Пёрышко!" : "Тотем возврата!",
                e.kind === "magnet" ? "#d0434d" : e.kind === "feather" ? "#4f8fc0" : "#8a4fc2",
                e.kind === "magnet" ? "монетки летят к вам" : e.kind === "feather" ? "прыжки выше, падать мягче" : "спасёт от одной пропасти",
              );
            else if (e.t === "totem") addPopup(lk, s, "Тотем вернул!", "#8a4fc2", "вы на том краю");
            else if (e.t === "chasm" && e.saved && s.zen) addPopup(lk, s, "Уф, перелетели!", "#6b58a3");
            else if (e.t === "syrup") addPopup(lk, s, "Сироп!", "#d6458a", "разгон!");
            else if (e.t === "honey") {
              addSplash(lk, s, s.rider.x, 22 + Math.min(3, e.flips) * 4);
              const title = e.flips ? `Сальто ×${e.flips} в мёд!` : "Медовый прыжок!";
              addPopup(lk, s, title, "#c98612", s.zen ? undefined : `+${e.points}${e.combo > 1 ? ` · комбо ×${e.combo}` : ""}`);
            } else if (e.t === "ramp" && !s.zen) addPopup(lk, s, "Трамплин!", "#b06a2e");
            else if (e.t === "shield") addPopup(lk, s, "Термосок спас!", "#3b8fb5");
            else if (e.t === "smash" && e.by !== "fall") addPopup(lk, s, e.by === "power" ? "Вдребезги!" : "Бац!", "#8a6a4a", e.points && !s.zen ? `+${e.points}` : undefined);
            if (e.t === "tap" || e.t === "knock" || e.t === "getup") hudT = 1; // табло подъёма обновить сразу
            if (e.t === "knock") addPopup(lk, s, "Упал!", "#e0604f", "тапайте, чтобы подняться");
            else if (e.t === "getup") addPopup(lk, s, "Подъём!", "#2d8d5f");
            else if (e.t === "power") addPopup(lk, s, "Неуязвимость!", "#d18a12", `${e.secs} с — камни нипочём`);
            else if (e.t === "tumble") addPopup(lk, s, "Кувырок", "#8a8277");
            else if (e.t === "rock" && !s.zen) addPopup(lk, s, "+20", "#6b5f55");
            else if (e.t === "bounce") addPopup(lk, s, "Отскок!", "#b06a2e", s.zen ? undefined : `+${e.points}${e.combo > 1 ? ` · комбо ×${e.combo}` : ""}`);
          }
          s.events.length = 0;
          if (s.over && ph === "play") {
            finish(s);
            break;
          }
        }
        moveCamera(lk, s, dt);
      }

      // canvas под размер блока и плотность экрана
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(cv.clientWidth * dpr);
      const h = Math.round((w * VIEW_H) / VIEW_W);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      ctx.setTransform(w / VIEW_W, 0, 0, h / VIEW_H, 0, 0);
      draw(ctx, s, lk, ph === "paused" ? 0 : dt * scale);
      const au = audio.current;
      if (au) {
        au.slow(epic);
        const p = s.rider;
        const surface = honeyAt(s, p.x) ? "honey" : syrupAt(s, p.x) ? "syrup" : "grass";
        au.rideUpdate(p.speed, p.grounded && !s.knocked && !s.over, surface, ph === "play");
        au.rain(rainLevel(lk));
      }
      if (epic > 0.01 && ph !== "paused") {
        // кинематографичные полосы сверху и снизу и затемнение по краям
        const bar = 34 * epic;
        ctx.fillStyle = "#1c1917";
        ctx.fillRect(0, 0, VIEW_W, bar);
        ctx.fillRect(0, VIEW_H - bar, VIEW_W, bar);
        const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.35, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.62);
        vg.addColorStop(0, "rgba(28, 25, 23, 0)");
        vg.addColorStop(1, `rgba(28, 25, 23, ${0.4 * epic})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      }

      hudT += dt;
      if (hudT > 0.1 && ph === "play") {
        hudT = 0;
        // насколько близко лавина: 0 — далеко (на краю отпускания), 1 — вот-вот догонит
        const gap = s.rider.x - s.avalanche.x;
        setHud({
          score: s.stats.score,
          coins: s.stats.coins,
          dist: s.stats.distance,
          combo: s.combo,
          kmh: kmh(s),
          power: s.power > 0 ? s.power / s.powerFull : 0,
          magnet: s.magnet / PICKUP.magnetTime,
          feather: s.feather / PICKUP.featherTime,
          totem: s.totem,
          knocked: s.knocked,
          getUp: s.getUp,
          danger: s.zen ? 0 : Math.max(0, Math.min(1, 1 - (gap - 80) / (AVALANCHE.maxGap * 0.7))),
        });
        // уведомления внизу: у заданий на количество — «2 из 5» каждый раз, как счётчик подрос;
        // выполнено — «Задание выполнено» (засчитается в итогах забега)
        if (!s.zen) {
          const sv = saveRef.current;
          for (const m of currentMissions(sv)) {
            if (sv.done.includes(m.id) || toasted.current.has(m.id)) continue;
            const v = Math.floor(Number(s.stats[m.stat] || 0) + (m.scope === "total" ? sv.totals[m.id] || 0 : 0));
            const was = lastProg.current.get(m.id);
            lastProg.current.set(m.id, v);
            const done = v >= m.n;
            const counted = COUNT_STATS.has(m.stat) && m.n > 1;
            if (!done && !(counted && was !== undefined && v > was)) continue;
            if (done) {
              toasted.current.add(m.id);
              audio.current?.event({ t: "power", secs: 0 });
            }
            const toast: Toast = { id: m.id, text: m.text, done, have: Math.min(v, m.n), need: m.n, key: `${m.id}-${v}` };
            setToasts((t) => (t.some((x) => x.id === m.id) ? t.map((x) => (x.id === m.id ? toast : x)) : [...t, toast]));
            const old = toastTimers.current.get(m.id);
            if (old) window.clearTimeout(old);
            toastTimers.current.set(
              m.id,
              window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== m.id)), done ? 3200 : 2200),
            );
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ready, finish]);

  /* ---------- управление: одна кнопка ---------- */
  const press = useCallback(() => {
    wakeSound();
    const ph = phaseRef.current;
    // забег начинается и продолжается только кнопками («Поехали!», «Ещё раз», «Продолжить»):
    // случайное нажатие по экрану в меню, на паузе или на итогах ничего не запускает
    if (ph !== "play") return;
    // нажатие во время показа заданий сразу возвращает нормальное время
    if (introLeft.current > 0) {
      introLeft.current = 0;
      setIntro(false);
    }
    input.current.down = true;
    input.current.pressed = true;
  }, [wakeSound]);
  const release = useCallback(() => {
    input.current.down = false;
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "Escape" && (phaseRef.current === "menu" || phaseRef.current === "paused") && viewRef.current === "shop") return setView("main");
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW" || e.code === "Enter") {
        e.preventDefault();
        press();
      } else if (e.code === "Escape" || e.code === "KeyP") {
        if (phaseRef.current === "play") setPhase("paused");
        else if (phaseRef.current === "paused") setPhase("play");
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW" || e.code === "Enter") release();
    };
    const blur = () => {
      release();
      if (phaseRef.current === "play") setPhase("paused");
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [press, release]);

  /* ---------- полный экран и разворот: только телефоны и планшеты ---------- */
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const upd = () => setTouch(mq.matches || (navigator.maxTouchPoints > 1 && window.matchMedia("(hover: none)").matches));
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);
  useEffect(() => {
    // вышли из полного экрана жестом или кнопкой «назад» — выходим и из режима
    const fs = () => {
      const d = document as Document & { webkitFullscreenElement?: Element };
      if (!(document.fullscreenElement || d.webkitFullscreenElement)) setFull(false);
    };
    document.addEventListener("fullscreenchange", fs);
    document.addEventListener("webkitfullscreenchange", fs);
    return () => {
      document.removeEventListener("fullscreenchange", fs);
      document.removeEventListener("webkitfullscreenchange", fs);
    };
  }, []);
  useEffect(() => {
    // в полном экране страница под игрой не прокручивается
    document.documentElement.classList.toggle("safari-locked", full);
    return () => document.documentElement.classList.remove("safari-locked");
  }, [full]);
  const toggleFull = async () => {
    const el = root.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (!full) {
      // режим включаем сразу: где браузер не умеет полный экран (iPhone), игра всё равно растянется
      setFull(true);
      try {
        if (el?.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
        else await el?.webkitRequestFullscreen?.();
      } catch {}
      // разворот в альбомную ориентацию — только на телефонах и планшетах;
      // если браузер не даёт — игра повернётся сама (см. safari.css)
      if (touch)
        try {
          await orient?.lock?.("landscape");
        } catch {}
    } else {
      setFull(false);
      try {
        orient?.unlock?.();
      } catch {}
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (d.webkitFullscreenElement) await d.webkitExitFullscreen?.();
      } catch {}
    }
  };

  /* ---------- магазин и герои ---------- */
  const buyBuff = (id: BuffId) => {
    if (phase === "paused") return; // во время забега — нельзя
    const b = BUFFS.find((x) => x.id === id)!;
    if (save.coins < b.price) return;
    setSave({ ...save, coins: save.coins - b.price, buffs: { ...save.buffs, [id]: (save.buffs[id] || 0) + 1 }, equip: { ...save.equip, [id]: true } });
  };
  const buyBoard = (b: Board) => {
    if (save.boards.includes(b.id)) {
      setSave({ ...save, board: b.id });
    } else {
      if (save.coins < b.price) return;
      setSave({ ...save, coins: save.coins - b.price, boards: [...save.boards, b.id], board: b.id });
    }
    // фон меню сразу показывает новую доску
    // и на паузе — доска только для вида, её можно сменить прямо посреди забега
    if (run.current && phase !== "play") run.current.board = b.id;
  };
  const toggleEquip = (id: BuffId) => phase !== "paused" && setSave({ ...save, equip: { ...save.equip, [id]: !save.equip[id] } });
  const unlockState = (c: Character) => {
    if (save.chars.includes(c.id)) return "own";
    if (c.unlock.level && save.level < c.unlock.level) return "level";
    return "buy";
  };
  /** сброс прогресса: уровень, задания, монетки, рекорды, герои, бафы и доски — как в первый раз.
      Звук остаётся как был */
  const resetProgress = () => {
    const fresh: SafariSave = { ...structuredClone(EMPTY_SAFARI), sound: save.sound };
    setSave(fresh);
    saveRef.current = fresh;
    setResult(null);
    demo(fresh.char);
  };
  const pickChar = (c: Character) => {
    if (phase === "paused") return; // героя меняют только между забегами
    const st = unlockState(c);
    if (st === "own") {
      setSave({ ...save, char: c.id });
      if (phase !== "play") demo(c.id);
      return;
    }
    if (st === "level") return;
    const price = c.unlock.price || 0;
    if (save.coins < price) return;
    setSave({ ...save, coins: save.coins - price, chars: [...save.chars, c.id], char: c.id });
  };
  // персонажи, у которых условие — только уровень, открываются сами
  useEffect(() => {
    if (!ready) return;
    const free = CHARACTERS.filter((c) => !save.chars.includes(c.id) && !c.unlock.price && (c.unlock.level || 0) <= save.level);
    if (free.length) setSave((s) => ({ ...s, chars: [...s.chars, ...free.map((c) => c.id)] }));
  }, [ready, save.level, save.chars]);

  const missions = currentMissions(save);
  const allDone = false; // уровни заданий теперь бесконечные

  const inRun = phase === "play" || phase === "paused";
  const paused = phase === "paused";
  const records = (
    <p className="safari-small">
      Рекорд: {fmt(save.best)} очков · дальше всех: {fmt(save.bestDistance)} м · забегов: {save.runs}
    </p>
  );

  return (
    <div ref={root} className={`game safari${full ? " is-full" : ""}${touch ? " is-touch" : ""}`}>
      <div
        className="safari-screen"
        onPointerDown={(e) => {
          wakeSound();
          // кнопки и окна меню — сами по себе; тап по склону — прыжок или старт
          if ((e.target as HTMLElement).closest("button, [data-ui]")) return;
          e.preventDefault();
          press();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvas} className="safari-canvas" aria-label="Склон Земель Ыш" />

        {/* кнопки в углу: полный экран, звук, пауза */}
        <div className="safari-corner">
          <button className="safari-icon" aria-label={full ? "Выйти из полного экрана" : "Во весь экран"} title={full ? "Свернуть" : "Во весь экран"} onClick={toggleFull}>
            <FullIcon on={full} />
          </button>
          <button
            className="safari-icon"
            aria-label={save.sound ? "Выключить звук" : "Включить звук"}
            title={save.sound ? "Звук включён" : "Звук выключен"}
            onClick={() => {
              setSave({ ...save, sound: !save.sound });
              wakeSound();
            }}
          >
            <SoundIcon on={save.sound} />
          </button>
          {inRun && (
            <button className="safari-pause" onClick={() => setPhase(phase === "paused" ? "play" : "paused")}>
              {phase === "paused" ? "Дальше" : "Пауза"}
            </button>
          )}
        </div>

        {inRun ? (
          <>
            {!zen && !paused && (
              <div className="safari-hud wide-corner">
                <span className="hud-score">{fmt(hud.score)}</span>
                <span className="hud-right">
                  <span>
                    <Coin size={18} /> {hud.coins}
                  </span>
                  <span>{fmt(hud.dist)} м</span>
                </span>
                {hud.combo > 1 && <span className="hud-combo">комбо ×{hud.combo}</span>}
                {hud.danger > 0.35 && (
                  <span className="hud-avalanche" style={{ opacity: Math.min(1, (hud.danger - 0.35) * 2.5) }}>
                    ← Лавина!
                  </span>
                )}
                {(hud.magnet > 0 || hud.feather > 0 || hud.totem) && (
                  <span className="hud-bonus">
                    {hud.magnet > 0 && (
                      <span title="Магнит: монетки летят к вам">
                        <MagnetIcon />
                        <i style={{ width: `${hud.magnet * 64}px` }} />
                      </span>
                    )}
                    {hud.totem && (
                      <span className="totem" title="Тотем возврата: спасёт от одной пропасти">
                        <TotemIcon />
                        <small>при себе</small>
                      </span>
                    )}
                    {hud.feather > 0 && (
                      <span className="feather" title="Пёрышко: прыжки выше, падать мягче">
                        <FeatherIcon />
                        <i style={{ width: `${hud.feather * 64}px` }} />
                      </span>
                    )}
                  </span>
                )}
                {hud.power > 0 && (
                  <span className="hud-power" title="Неуязвимость: камни разбиваются">
                    <i style={{ width: `${hud.power * 100}%` }} />
                  </span>
                )}
              </div>
            )}
            {hud.knocked && phase === "play" && (
              <div className="safari-getup" aria-live="assertive">
                <b>Тапайте, чтобы подняться!</b>
                <span className="safari-getup-bar">
                  <i style={{ width: `${(hud.getUp / PHYS.getUpTaps) * 100}%` }} />
                </span>
              </div>
            )}
            {!zen && !paused && hud.danger > 0 && <div className="safari-danger" style={{ opacity: hud.danger }} aria-hidden="true" />}
            {toasts.length > 0 && !paused && (
              <div className="safari-toasts" aria-live="polite">
                {toasts.map((t) =>
                  t.done ? (
                    <div key={t.key} className="safari-toast">
                      <span className="mark">✓</span>
                      <span>
                        <b>Задание выполнено</b> {t.text}
                      </span>
                    </div>
                  ) : (
                    <div key={t.key} className="safari-toast progress">
                      <span className="count">
                        {t.have}/{t.need}
                      </span>
                      <span>
                        {t.text}
                        <i className="bar">
                          <i style={{ width: `${(t.have / t.need) * 100}%` }} />
                        </i>
                      </span>
                    </div>
                  ),
                )}
              </div>
            )}
            {intro && phase === "play" && (
              <div className="safari-intro" aria-live="polite">
                <b>Задания · уровень {save.level}</b>
                <MissionList save={save} missions={missions} />
              </div>
            )}
          </>
        ) : null}
        {(phase === "menu" || phase === "paused") && view === "main" ? (
          /* ---------- главное меню (и оно же — пауза): старт слева, задания справа ---------- */
          <div className="safari-menu">
            <div className="safari-menu-main">
              <h2>{paused ? "Пауза" : "Земли Ыш сафари"}</h2>
              <p className="safari-hint">
                <b>Тап</b> — прыжок, <b>держите</b> — сальто назад.
                <span className="safari-more"> Сзади катится лавина из листьев — не отставайте.</span>
              </p>
              {paused ? (
                <p className="safari-small">{zen ? "Дзен-режим" : `Сейчас: ${fmt(hud.score)} очков · ${fmt(hud.dist)} м`}</p>
              ) : (
                <div className="safari-modes" data-ui>
                  <button className={!zen ? "on" : undefined} onClick={() => setZen(false)}>
                    Обычный
                  </button>
                  <button className={zen ? "on" : undefined} onClick={() => setZen(true)}>
                    Дзен
                  </button>
                </div>
              )}
              <button className="safari-go" onClick={paused ? () => setPhase("play") : start}>
                {paused ? "Продолжить" : "Поехали!"}
              </button>
              <div className="safari-menu-row">
                <button className="safari-btn" onClick={() => setView("shop")}>
                  Магазин
                </button>
                <span className="safari-wallet">
                  <Coin size={18} /> {fmt(save.coins)}
                </span>
              </div>
              {paused ? (
                <button
                  className="safari-link"
                  onClick={() => {
                    const r = run.current;
                    if (!r) return;
                    r.over = true;
                    r.end = "quit";
                    finish(r);
                  }}
                >
                  Закончить забег
                </button>
              ) : (
                <p className="safari-who">
                  {char.name}: {char.skill}
                </p>
              )}
            </div>
            <div className="safari-menu-card" data-ui>
              {zen ? (
                <>
                  <b>Дзен</b>
                  <p className="safari-small">Без очков, монеток, лавины и падений — просто катиться и слушать музыку.</p>
                </>
              ) : (
                <>
                  <b>{allDone ? "Все задания выполнены!" : `Задания · уровень ${save.level}`}</b>
                  {!allDone && <MissionList save={save} missions={missions} />}
                  {!allDone && <p className="safari-small">Все три — +{100 * save.level} монеток и новый уровень.</p>}
                  <BuffLine save={save} />
                  {records}
                  {!paused && <ResetProgress onReset={resetProgress} />}
                </>
              )}
            </div>
          </div>
        ) : phase === "menu" || phase === "paused" ? (
          /* ---------- магазин: бафы, герои, доски ---------- */
          <div className="safari-shop" data-ui>
            <div className="safari-shop-top">
              <button className="safari-btn" onClick={() => setView("main")}>
                ← Назад
              </button>
              <h2>Магазин</h2>
              <span className="safari-wallet">
                <Coin size={18} /> {fmt(save.coins)}
              </span>
            </div>
            <nav className="safari-modes safari-shop-tabs" aria-label="Разделы магазина">
              {(
                [
                  ["buffs", "Бафы"],
                  ["heroes", "Герои"],
                  ["boards", "Доски"],
                ] as [ShopTab, string][]
              ).map(([k, label]) => (
                <button key={k} className={shopTab === k ? "on" : undefined} onClick={() => setShopTab(k)}>
                  {label}
                </button>
              ))}
            </nav>
            <div className="safari-shop-body">
              {shopTab === "buffs" && (
                <>
                  <p className={paused ? "safari-small safari-locked-note" : "safari-small"}>
                    {paused ? "Во время забега бафы не купить и не взять — загляните после него." : "Покупаются заранее и берутся в забег. В дзене не тратятся."}
                  </p>
                  <ul className="safari-cards">
                    {BUFFS.map((b) => {
                      const n = save.buffs[b.id] || 0;
                      return (
                        <li key={b.id}>
                          <b>{b.name}</b>
                          <span>{b.about}</span>
                          <span className="safari-small">В запасе: {n}</span>
                          <div className="safari-row">
                            <button className="safari-btn" disabled={paused || save.coins < b.price} onClick={() => buyBuff(b.id)}>
                              Купить · <Coin size={15} /> {b.price.toLocaleString("ru-RU")}
                            </button>
                            {n > 0 && (
                              <label className="safari-check">
                                <input type="checkbox" disabled={paused} checked={!!save.equip[b.id]} onChange={() => toggleEquip(b.id)} /> брать в забег
                              </label>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {shopTab === "heroes" && paused && <p className="safari-small safari-locked-note">Героя можно сменить или открыть после забега.</p>}
              {shopTab === "heroes" && (
                <ul className="safari-cards">
                  {CHARACTERS.map((c) => {
                    const st = unlockState(c);
                    return (
                      <li key={c.id} className={save.char === c.id ? "picked" : undefined}>
                        <span className="safari-swatch" style={{ background: c.body, borderColor: c.board }} aria-hidden="true" />
                        <b>{c.name}</b>
                        <span>{c.skill}</span>
                        {st === "own" ? (
                          <button className="safari-btn" disabled={paused || save.char === c.id} onClick={() => pickChar(c)}>
                            {save.char === c.id ? "Выбран" : "Выбрать"}
                          </button>
                        ) : st === "level" ? (
                          <span className="safari-small">
                            Откроется на {c.unlock.level} уровне заданий{c.unlock.price ? `, потом — за ${c.unlock.price.toLocaleString("ru-RU")} монеток` : ""}
                          </span>
                        ) : (
                          <button className="safari-btn" disabled={paused || save.coins < (c.unlock.price || 0)} onClick={() => pickChar(c)}>
                            Открыть · <Coin size={15} /> {(c.unlock.price || 0).toLocaleString("ru-RU")}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {shopTab === "boards" && (
                <>
                  <p className="safari-small">Только для красоты — на езду не влияют. Подходят любому герою.</p>
                  <ul className="safari-cards safari-boards">
                    {BOARDS.map((b) => {
                      const own = save.boards.includes(b.id);
                      const on = save.board === b.id;
                      return (
                        <li key={b.id} className={[on ? "picked" : "", b.legendary ? "legendary" : ""].join(" ").trim() || undefined}>
                          <BoardPreview board={b} own={char.board} />
                          <b>
                            {b.name}
                            {b.legendary && <em className="safari-legend">легендарная</em>}
                          </b>
                          <span>{b.about}</span>
                          {own ? (
                            <button className="safari-btn" disabled={on} onClick={() => buyBoard(b)}>
                              {on ? "Надета" : "Надеть"}
                            </button>
                          ) : (
                            <button className="safari-btn" disabled={save.coins < b.price} onClick={() => buyBoard(b)}>
                              Купить · <Coin size={15} /> {b.price}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          </div>
        ) : (
          phase === "over" &&
          result && (
            <div className="safari-overlay">
              <h2>{result.zen ? "Хорошо покатались" : result.end === "chasm" ? "Упал в пропасть!" : result.end === "quit" ? "Забег окончен" : "Лавина накрыла!"}</h2>
              {!result.zen && (
                <>
                  <p className="safari-big">{fmt(result.score)} очков</p>
                  <p>
                    {fmt(result.dist)} м · <Coin size={16} /> +{result.coins}
                    {result.score >= save.best && result.score > 0 ? " · рекорд!" : ""}
                  </p>
                  {result.completed.map((m) => (
                    <p key={m.id} className="safari-done">
                      ✓ {m.text}
                    </p>
                  ))}
                  {result.levelUp && (
                    <p className="safari-level">
                      Уровень {result.levelUp}! +{result.reward} монеток
                    </p>
                  )}
                  {result.levelUp &&
                    CHARACTERS.filter((c) => c.unlock.level === result.levelUp).map((c) => (
                      <p key={c.id} className="safari-level">
                        Новый герой: {c.name}! {c.unlock.price ? `Купить за ${c.unlock.price.toLocaleString("ru-RU")} монеток` : "Выбрать"} — в магазине, вкладка «Герои»
                      </p>
                    ))}
                </>
              )}
              <div className="safari-over-btns">
                <button className="safari-go" onClick={start}>
                  Ещё раз
                </button>
                <button
                  className="safari-go safari-go-alt"
                  onClick={() => {
                    setView("main");
                    setPhase("menu");
                  }}
                >
                  В меню
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

/** задания уровня с галочками и прогрессом */
function MissionList({ save, missions }: { save: SafariSave; missions: ReturnType<typeof currentMissions> }) {
  return (
    <ul className="safari-mission-list">
      {missions.map((m) => {
        const done = save.done.includes(m.id);
        const prog = missionProgress(save, m);
        return (
          <li key={m.id} className={done ? "done" : undefined}>
            <span className="mark">{done ? "✓" : ""}</span>
            <span>
              {m.text}
              {m.scope === "total" && !done && (
                <small>
                  {" "}
                  {fmt(prog)} / {fmt(m.n)}
                </small>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function FullIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        d={on ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"}
        fill="none"
        stroke="#1c1917"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** какие бафы возьмутся в забег */
function BuffLine({ save }: { save: SafariSave }) {
  const on = BUFFS.filter((b) => save.equip[b.id] && (save.buffs[b.id] || 0) > 0);
  if (!on.length) return <p className="safari-small">Бафы можно купить в магазине.</p>;
  return <p className="safari-small">С собой: {on.map((b) => b.name).join(", ")}</p>;
}

function MagnetIcon() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/game/safari/items/magnet.png" width={20} height={20} alt="" aria-hidden="true" />;
}
function FeatherIcon() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/game/safari/items/feather.png" width={20} height={20} alt="" aria-hidden="true" />;
}
function TotemIcon() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/game/safari/items/totem.png" width={20} height={20} alt="" aria-hidden="true" />;
}


/** доска в карточке магазина: крупно, с живыми переливами и мерцанием */
function BoardPreview({ board, own }: { board: Board; own: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 180 * dpr;
    cv.height = 56 * dpr;
    const t0 = performance.now();
    let raf = 0;
    const live = ["rainbow", "gold", "stars", "flame"].includes(board.pattern) || boardAnimated(board);
    const paint = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, 180, 56);
      const art = boardArt(board, (performance.now() - t0) / 1000);
      if (art) {
        // нарисованная доска — целиком в карточку
        const h = 54;
        const w = (art.img.width / art.img.height) * h;
        ctx.translate(90, 28);
        ctx.rotate(-0.06);
        ctx.drawImage(art.img, -w / 2, -h / 2, w, h);
        if (live) raf = requestAnimationFrame(paint);
        return;
      }
      ctx.translate(90, 34);
      ctx.scale(2.7, 2.7);
      ctx.rotate(-0.08);
      drawBoard(ctx, board, own, (performance.now() - t0) / 1000, 1.4);
      if (live) raf = requestAnimationFrame(paint);
    };
    paint();
    // картинка доски могла ещё грузиться — перерисуем, когда придёт
    const late = window.setTimeout(paint, 600);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(late);
    };
  }, [board, own]);
  return <canvas ref={ref} className="safari-board-pic" style={{ width: 180, height: 56 }} aria-hidden="true" />;
}

function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="#fffdf8" stroke="#1c1917" strokeWidth="1.8" strokeLinejoin="round" />
      {on ? (
        <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" fill="none" stroke="#1c1917" strokeWidth="1.8" strokeLinecap="round" />
      ) : (
        <path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="#1c1917" strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** «Сбросить прогресс» — с подтверждением в два нажатия */
function ResetProgress({ onReset }: { onReset: () => void }) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button className="safari-link safari-reset" onClick={() => setAsk(true)}>
        Сбросить прогресс
      </button>
    );
  return (
    <div className="safari-reset-ask">
      <span className="safari-small">Обнулятся уровень, задания, монетки, рекорды, герои, бафы и доски. Точно?</span>
      <div className="safari-row">
        <button
          className="safari-btn safari-danger-btn"
          onClick={() => {
            setAsk(false);
            onReset();
          }}
        >
          Да, сбросить
        </button>
        <button className="safari-link" onClick={() => setAsk(false)}>
          Отмена
        </button>
      </div>
    </div>
  );
}

