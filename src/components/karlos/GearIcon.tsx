/* 1000 жизней Карлоса — временные значки оружия и квестовых предметов.
   Готовый рисунок: положите квадратную картинку в public/game/karlos/
   и впишите её в GEAR_ART — она встанет вместо временного значка. */

import type { ReactNode } from "react";

const GEAR_ART: Record<string, string> = {
  // "rusty-sword": "/game/karlos/rusty-sword.webp",
};

const INK = "#1c1917";
const s = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** рисуется остриём вверх в поле 64×64, потом поворачивается */
const sword = (blade: string, hilt: string, extra?: ReactNode) => (
  <>
    <path d="M32 2 L38 10 V40 H26 V10 Z" fill={blade} {...s} />
    <path d="M32 12 V34" fill="none" {...s} strokeWidth={2} opacity=".45" />
    {extra}
    <path d="M18 40 H46 V46 H18 Z" fill={hilt} {...s} />
    <path d="M28 46 H36 V57 H28 Z" fill="#8a5a3a" {...s} />
    <circle cx="32" cy="59" r="4" fill={hilt} {...s} />
  </>
);

const TILTED: Record<string, ReactNode> = {
  "rusty-sword": sword("#c9a58a", "#a8764c", (
    <>
      <path d="M38 17 l-5 3 l5 4 Z" fill="#fffdf6" {...s} strokeWidth={2.4} />
      <path d="M28 14 h4 v5 h-4 Z M30 28 h5 v6 h-5 Z M27 36 h3 v3 h-3 Z" fill="#b5562f" />
    </>
  )),
  "crystal-blade": sword("#c3abee", "#8b5cf6", <path d="M26 24 L32 18 L38 26 M26 34 L33 28 L38 36" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />),
  club: (
    <>
      <path d="M27 60 L24 24 Q20 4 33 4 Q46 5 41 24 L37 60 Z" fill="#a8764c" {...s} />
      <path d="M41 20 q9 -3 9 -11 M25 30 q-8 -1 -9 -8" fill="none" {...s} strokeWidth={5} />
      <path d="M31 14 q4 4 1 9 M33 34 v10" fill="none" {...s} strokeWidth={2.2} opacity=".6" />
    </>
  ),
  spear: (
    <>
      <path d="M30 20 H34 V63 H30 Z" fill="#c98a5a" {...s} />
      <path d="M32 0 L42 15 L32 25 L22 15 Z" fill="#cfd8dc" {...s} />
      <path d="M27 27 H37 M28 31 H36" {...s} stroke="#e0604f" strokeWidth={4} />
    </>
  ),
  axe: (
    <>
      <path d="M29 4 H35 V62 H29 Z" fill="#c98a5a" {...s} />
      <path d="M35 10 Q50 4 57 8 Q61 21 55 34 Q48 28 35 28 Z" fill="#cfd8dc" {...s} />
      <path d="M29 13 H22 V25 H29 Z" fill="#9aa5ab" {...s} />
    </>
  ),
  hammer: (
    <>
      <path d="M28 20 H36 V62 H28 Z" fill="#8a5a3a" {...s} />
      <path d="M10 4 H54 V25 H10 Z" fill="#9aa5ab" {...s} />
      <path d="M19 4 V25 M45 4 V25" fill="none" {...s} strokeWidth={2.4} />
    </>
  ),
};
const STRAIGHT: Record<string, ReactNode> = {
  parcel: (
    <>
      <path d="M25 9 H39 V24 Q53 30 53 43 Q53 60 32 60 Q11 60 11 43 Q11 30 25 24 Z" fill="#fffdf6" {...s} />
      <path d="M14 40 Q23 35 32 40 T50 40 Q52 57 32 57 Q12 57 14 40 Z" fill="#e7609c" />
      <path d="M24 46 q3 3 5 0 M35 46 q3 3 5 0 M28 51 q4 4 8 0" fill="none" {...s} strokeWidth={2.4} />
      <path d="M24 3 H40 V11 H24 Z" fill="#c98a5a" {...s} />
    </>
  ),
  flower: (
    <>
      <path d="M32 34 Q35 48 30 62 M32 50 Q42 42 47 46 Q43 55 32 53" fill="#7cbf5a" {...s} />
      {["#e0604f", "#f6b545", "#f6e05c", "#7cc46a", "#5aa7e0", "#a678e0"].map((c, i) => (
        <path key={c} d="M32 24 C22 18 24 5 32 3 C40 5 42 18 32 24 Z" transform={`rotate(${i * 60} 32 24)`} fill={c} {...s} strokeWidth={2.6} />
      ))}
      <circle cx="32" cy="24" r="5.5" fill="#fffdf6" {...s} />
    </>
  ),
};

export default function GearIcon({ id, size = 52 }: { id: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (GEAR_ART[id]) return <img src={GEAR_ART[id]} width={size} height={size} alt="" draggable={false} />;
  return (
    <svg className="glyph" width={size} height={size} viewBox="-3 -3 70 70" aria-hidden="true">
      {TILTED[id] ? <g transform="rotate(38 32 32)">{TILTED[id]}</g> : STRAIGHT[id]}
    </svg>
  );
}
