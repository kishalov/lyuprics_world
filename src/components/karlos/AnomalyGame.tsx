"use client";
/* Мини-игра с детектором: подвести точку вещички к перекрестию и удержать.
   Правила — src/karlos/anomaly.ts, детекторы — src/karlos/detectors.ts */

import { useEffect, useRef, useState } from "react";
import { newHunt, stepHunt, TUNE, type Tier } from "@/karlos/anomaly";
import { detectorPic, type KarlosDetector } from "@/karlos/detectors";

/** экран прибора в координатах рисунка 300×372 */
const C = { x: 150, y: 140, r: 112 };
/** скорость от стрелок, экранов в секунду */
const KEY_SPEED = 1.5;
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
};
const INK = "#1c1917";
const line = { stroke: INK, strokeWidth: 5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** рука в варежке: какого цвета Карлос, пока неизвестно */
const Mitten = () => (
  <g>
    <path d="M-34 96 C-36 60 -34 34 -22 20 C-10 6 14 8 20 26 C24 40 20 60 16 96 Z" fill="#7d8fb3" {...line} />
    <path d="M10 44 C14 26 30 14 40 20 C50 28 38 48 18 64" fill="#7d8fb3" {...line} />
    <path d="M-38 74 H20 V104 H-38 Z" fill="#f3e4c4" {...line} />
  </g>
);

export default function AnomalyGame({ tier, detector, paused, onSignal, onEnd }: { tier: Tier; detector: KarlosDetector; paused: boolean; onSignal: (near: number) => void; onEnd: (how: "won" | "burst" | "left") => void }) {
  const [h, setH] = useState(() => newHunt(tier, () => 0.62));
  const [started, setStarted] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const grab = useRef<{ id: number; x: number; y: number } | null>(null);
  /** сдвиг пальцем, накопленный с прошлого кадра */
  const push = useRef({ x: 0, y: 0 });
  const keys = useRef(new Set<string>());
  const live = useRef(false);
  const still = useRef(paused);
  const end = useRef(onEnd);
  const signal = useRef(onSignal);
  useEffect(() => {
    end.current = onEnd;
    signal.current = onSignal;
    still.current = paused;
    if (paused) {
      keys.current.clear();
      grab.current = null;
    }
  });

  const wake = () => {
    live.current = true;
    setStarted(true);
  };

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let state = newHunt(tier, () => 0.62);
    const tick = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      // пока точку ни разу не тронули, аномалия ждёт
      if (live.current && !still.current) {
        let { x, y } = push.current;
        push.current = { x: 0, y: 0 };
        let kx = 0;
        let ky = 0;
        for (const k of keys.current) {
          kx += KEYS[k][0];
          ky += KEYS[k][1];
        }
        const n = Math.hypot(kx, ky) || 1;
        x += (kx / n) * KEY_SPEED * dt;
        y += (ky / n) * KEY_SPEED * dt;
        state = stepHunt(state, tier, detector, dt, x, y);
        setH(state);
        signal.current(state.inside ? 1 : Math.max(0, 0.85 * (1 - Math.hypot(state.x, state.y))));
        if (state.end) return end.current(state.end);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const down = (e: KeyboardEvent) => {
      if (!KEYS[e.code] || still.current) return;
      e.preventDefault();
      keys.current.add(e.code);
      wake();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const drop = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", drop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", drop);
    };
  }, [tier, detector]);

  const left = h.time / TUNE[tier].time;
  const hurry = started && left < 0.3;
  const say = !started ? "Тяните точку к перекрестию и держите там" : h.inside ? "Есть сигнал! Держите" : hurry ? "Аномалия закрывается!" : "Верните точку в круг";
  const R = detector.zone * C.r;
  const px = C.x + h.x * C.r;
  const py = C.y + h.y * C.r;

  return (
    <div className="kar-pull">
      <p className={`kar-mood${h.inside ? " good" : hurry ? " angry" : ""}`} role="status">
        {say}
      </p>
      <div className="kar-device">
        <svg
          ref={svg}
          viewBox="0 0 300 372"
          role="application"
          aria-label="Экран детектора. Стрелками подведите точку к перекрестию"
          onPointerDown={(e) => {
            if (e.button || grab.current) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            wake();
          }}
          onPointerMove={(e) => {
            const g = grab.current;
            if (!g || g.id !== e.pointerId) return;
            const k = 300 / (svg.current?.clientWidth || 300) / C.r;
            push.current.x += (e.clientX - g.x) * k;
            push.current.y += (e.clientY - g.y) * k;
            g.x = e.clientX;
            g.y = e.clientY;
          }}
          onPointerUp={(e) => grab.current?.id === e.pointerId && (grab.current = null)}
          onPointerCancel={(e) => grab.current?.id === e.pointerId && (grab.current = null)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <defs>
            <clipPath id="kar-screen">
              <circle cx={C.x} cy={C.y} r={C.r} />
            </clipPath>
          </defs>
          {/* корпус */}
          <path d="M150 6 C232 6 290 62 290 142 C290 190 270 216 256 244 L250 330 Q248 348 230 348 H70 Q52 348 50 330 L44 244 C30 216 10 190 10 142 C10 62 68 6 150 6 Z" fill={detector.body} {...line} />
          <circle cx={C.x} cy={C.y} r={C.r + 9} fill="#fffdf6" {...line} />
          {/* экран */}
          <g clipPath="url(#kar-screen)">
            <circle cx={C.x} cy={C.y} r={C.r} fill={detector.screen} />
            <g fill="none" stroke="#fff" strokeOpacity=".17" strokeWidth="2">
              <circle cx={C.x} cy={C.y} r={C.r * 0.5} />
              <circle cx={C.x} cy={C.y} r={C.r * 0.76} />
            </g>
            <g className="kar-sweep" style={{ transformOrigin: `${C.x}px ${C.y}px` }}>
              <path d={`M${C.x} ${C.y} L${C.x} ${C.y - C.r} A${C.r} ${C.r} 0 0 1 ${C.x + C.r * 0.64} ${C.y - C.r * 0.77} Z`} fill="#fff" opacity=".09" />
            </g>
            {/* перекрестие */}
            <circle cx={C.x} cy={C.y} r={R} fill="#fff" fillOpacity={h.inside ? 0.26 : 0.1} />
            <path d={`M${C.x - C.r} ${C.y} H${C.x - 7} M${C.x + 7} ${C.y} H${C.x + C.r} M${C.x} ${C.y - C.r} V${C.y - 7} M${C.x} ${C.y + 7} V${C.y + C.r}`} stroke="#fff" strokeOpacity=".6" strokeWidth="2.5" />
            <circle cx={C.x} cy={C.y} r={R} fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="3" strokeDasharray="7 6" />
            <circle cx={C.x} cy={C.y} r={R + 6} fill="none" stroke="#b6e86a" strokeWidth="8" strokeLinecap="round" pathLength="100" strokeDasharray={`${h.lock * 100} 100`} opacity={h.lock > 0.01 ? 1 : 0} transform={`rotate(-90 ${C.x} ${C.y})`} />
            {/* вещичка */}
            <g transform={`translate(${px} ${py})`}>
              <circle className="kar-blip" r="11" fill="none" stroke="#f6d55c" strokeWidth="3" />
              <circle r="9.5" fill={h.inside ? "#b6e86a" : "#f6d55c"} stroke={INK} strokeWidth="3.5" />
            </g>
          </g>
          <circle cx={C.x} cy={C.y} r={C.r} fill="none" {...line} />
          {/* сколько осталось до закрытия аномалии */}
          <rect x="76" y="270" width="148" height="17" rx="8.5" fill="#fffdf6" {...line} strokeWidth={4} />
          <rect x="79" y="273" width={Math.max(0, 142 * left)} height="11" rx="5.5" fill={hurry ? "#e0604f" : "#c3abee"} />
          <image href={detectorPic(detector.id)} x="118" y="290" width="64" height="54" />
          <g transform="translate(40 268)">
            <Mitten />
          </g>
          <g transform="translate(260 268) scale(-1 1)">
            <Mitten />
          </g>
        </svg>
      </div>
      <div className="kar-btns one">
        <button type="button" className="game-btn" onClick={() => onEnd("left")}>
          Отойти
        </button>
      </div>
    </div>
  );
}
