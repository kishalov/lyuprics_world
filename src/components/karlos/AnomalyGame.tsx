"use client";
/* Мини-игра «вытащить вещичку». Правила — src/karlos/anomaly.ts */

import { useEffect, useRef, useState } from "react";
import { newPull, stepPull, type Mood, type Tier } from "@/karlos/anomaly";
import { AnomalyShape } from "./Art";

const SAY: Record<Mood, string> = { calm: "Спокойна. Тяните!", warn: "Просыпается…", angry: "Злится! Отпустите!" };

export default function AnomalyGame({ tier, onEnd }: { tier: Tier; onEnd: (how: "won" | "burst" | "left") => void }) {
  const [p, setP] = useState(() => newPull(tier));
  const [started, setStarted] = useState(false);
  const [holding, setHolding] = useState(false);
  const hold = useRef(false);
  const live = useRef(false);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });

  const press = (on: boolean) => {
    hold.current = on;
    setHolding(on);
    if (on) {
      live.current = true;
      setStarted(true);
    }
  };

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let state = newPull(tier);
    const tick = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      // пока ни разу не потянули, аномалия ждёт
      if (live.current) {
        state = stepPull(state, dt, hold.current);
        setP(state);
        if (state.end) return end.current(state.end);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const key = (on: boolean) => (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement)?.closest?.("[data-leave]")) return;
      e.preventDefault();
      if (!e.repeat) press(on);
    };
    const down = key(true);
    const up = key(false);
    const drop = () => press(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
    window.addEventListener("blur", drop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      window.removeEventListener("blur", drop);
    };
  }, [tier]);

  return (
    <div className="kar-pull">
      <p className={`kar-mood ${p.mood}`} role="status">
        {started ? SAY[p.mood] : "Держите, чтобы тянуть. Разозлится — отпускайте."}
      </p>
      <div
        className={`kar-card kar-pull-card ${p.mood}${holding ? " hold" : ""}`}
        onPointerDown={(e) => {
          e.preventDefault();
          press(true);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg viewBox="0 0 300 372" aria-hidden="true">
          <g transform={`translate(150 150) scale(${1 + p.rage * 0.28})`}>
            <AnomalyShape />
          </g>
          <circle cx="150" cy="150" r="140" fill="none" stroke="rgba(28,25,23,.15)" strokeWidth="10" />
          <circle cx="150" cy="150" r="140" fill="none" stroke="#e0604f" strokeWidth="10" strokeLinecap="round" pathLength="100" strokeDasharray={`${p.rage * 100} 100`} opacity={p.rage > 0.01 ? 1 : 0} transform="rotate(-90 150 150)" />
          <g transform={`translate(150 ${150 + p.out * 150}) scale(${0.45 + p.out * 0.75})`}>
            <path d="M0 -34 L30 -12 L20 30 L-20 30 L-30 -12 Z" fill="#fdf3c8" stroke="#1c1917" strokeWidth="5" strokeLinejoin="round" />
            <text y="16" textAnchor="middle" fontSize="38" fontFamily="var(--hand)" fill="#1c1917">
              ?
            </text>
          </g>
        </svg>
      </div>
      <div className="kar-btns">
        <button type="button" className="game-btn" data-leave onClick={() => onEnd("left")}>
          Убрать руку
        </button>
        <button type="button" className="game-btn primary kar-hold" onPointerDown={() => press(true)} onContextMenu={(e) => e.preventDefault()}>
          Тянуть
        </button>
      </div>
    </div>
  );
}
