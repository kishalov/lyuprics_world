/* 1000 жизней Карлоса — временные рисунки для тех, у кого ещё нет авторских.
   Внешность врагов нигде не описана, поэтому из темноты видны только глаза.
   Чтобы заменить рисунок, укажите карточке pic вместо doodle (src/karlos/cards.ts). */

import type { Doodle } from "@/karlos/cards";

const INK = "#1c1917";
const line = { stroke: INK, strokeWidth: 5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

const Eyes = ({ at, r = 13, fill = "#f6d55c" }: { at: [number, number][]; r?: number; fill?: string }) => (
  <g className="kar-eyes">
    {at.map(([x, y]) => (
      <g key={`${x}-${y}`}>
        <circle cx={x} cy={y} r={r} fill={fill} {...line} strokeWidth={4} />
        <circle cx={x + 2} cy={y + 1} r={r * 0.38} fill={INK} />
      </g>
    ))}
  </g>
);

/** лист крапивы остриём вверх, основание в (0,0) */
const NETTLE = "M0 0 C-34 -14 -40 -44 -30 -58 L-36 -66 L-22 -76 L-26 -86 L-12 -96 L0 -124 L12 -96 L26 -86 L22 -76 L36 -66 L30 -58 C40 -44 34 -14 0 0 Z";
const BUSH = "M-20 330 V214 Q-6 176 26 188 Q34 146 74 158 Q92 120 132 138 Q160 108 190 138 Q228 122 242 160 Q280 150 288 190 Q318 184 324 218 V330 Z";

/** спираль аномалии: дуги вокруг (0,0) */
const Swirl = ({ c }: { c: [string, string, string] }) => (
  <g className="kar-swirl">
    <path d="M0 -104 C74 -112 118 -40 98 26 C80 92 4 116 -56 84 C-116 50 -118 -36 -66 -78 C-46 -94 -24 -102 0 -104 Z" fill={c[0]} {...line} />
    <path d="M10 -72 C60 -66 78 -12 58 28 C36 68 -26 72 -56 36 C-82 2 -66 -52 -24 -68 C-12 -72 0 -74 10 -72 Z" fill={c[1]} />
    <path d="M6 -42 C36 -38 46 -6 32 18 C16 42 -20 40 -34 18 C-48 -6 -34 -34 -10 -41 C-4 -43 2 -43 6 -42 Z" fill={c[2]} />
    <path d="M-88 34 C-40 92 62 84 84 6 M76 -56 C40 -98 -44 -90 -70 -30 M-44 26 C-20 54 34 48 44 6 M36 -34 C10 -56 -34 -44 -40 -6" fill="none" {...line} strokeWidth={4} opacity=".55" />
  </g>
);

export function AnomalyShape() {
  return <Swirl c={["#b79be8", "#8b5cf6", "#3b2f4d"]} />;
}

export default function Art({ kind }: { kind: Doodle }) {
  return (
    <svg className={`kar-art kar-art-${kind}`} viewBox="0 0 300 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {kind === "nettle" && (
        <>
          <rect width="300" height="300" fill="#cfe3a4" />
          <circle cx="232" cy="66" r="30" fill="#fff3c4" />
          {[[40, 300, -14, 1.5], [262, 304, 12, 1.6], [96, 310, -5, 1.9], [206, 312, 6, 1.9]].map(([x, y, a, k]) => (
            <path key={x} d={NETTLE} transform={`translate(${x} ${y}) rotate(${a}) scale(${k})`} fill="#5f9a4c" {...line} strokeWidth={5 / k} />
          ))}
          <path d={NETTLE} transform="translate(150 330) scale(2.1)" fill="#3f7a45" {...line} strokeWidth={5 / 2.1} />
          <Eyes at={[[128, 204], [172, 204]]} />
        </>
      )}
      {kind === "burrow" && (
        <>
          <rect width="300" height="300" fill="#e6cfa0" />
          <path d="M-10 170 Q70 108 150 122 Q236 112 310 176 V310 H-10 Z" fill="#a8764c" {...line} />
          <ellipse cx="150" cy="212" rx="92" ry="58" fill="#2e2320" {...line} />
          <path d="M44 156 l18 10 M232 148 l20 -6 M36 262 l24 4 M244 268 l22 -8 M150 144 v-12" fill="none" {...line} strokeWidth={4} />
          <Eyes at={[[124, 210], [176, 210]]} fill="#fbe6c8" />
        </>
      )}
      {kind === "thicket" && (
        <>
          <rect width="300" height="300" fill="#3b4a63" />
          <circle cx="66" cy="62" r="26" fill="#f6e6a8" />
          <path d={BUSH} transform="translate(0 -46)" fill="#2f5b52" {...line} />
          <path d={BUSH} fill="#1f3f3b" {...line} />
          <Eyes at={[[122, 216], [178, 216]]} r={15} />
        </>
      )}
      {kind === "mutant" && (
        <>
          <rect width="300" height="300" fill="#7d4a5c" />
          <path d="M40 300 L52 120 L26 70 M52 150 L86 104 M262 300 L250 96 L276 44 M250 140 L214 92" fill="none" {...line} strokeWidth={9} />
          <path d={BUSH} transform="translate(0 -10)" fill="#3a2434" {...line} />
          <Eyes at={[[104, 206], [196, 200]]} r={17} fill="#e7609c" />
          <Eyes at={[[150, 186], [136, 232], [176, 238], [226, 236]]} r={10} fill="#f6d55c" />
        </>
      )}
      {kind === "leaves" && (
        <>
          <rect width="300" height="300" fill="#d9eab4" />
          <path d="M-10 250 Q150 222 310 250 V310 H-10 Z" fill="#a8bf62" {...line} />
          <path d="M70 262 C44 200 74 122 150 116 C228 122 256 200 230 262 Z" fill="#7bab4e" {...line} />
          {[[96, 230, -30], [128, 160, -12], [180, 156, 20], [206, 224, 34], [150, 240, 4], [150, 112, 0]].map(([x, y, a]) => (
            <path key={`${x}${y}`} d="M0 0 C-20 -10 -18 -36 0 -48 C18 -36 20 -10 0 0 Z M0 0 V-30" transform={`translate(${x} ${y}) rotate(${a})`} fill="#9bcf72" {...line} strokeWidth={4} />
          ))}
          <Eyes at={[[128, 192], [172, 192]]} fill="#fff" />
          <path className="kar-tear" d="M124 212 q-9 14 0 19 q9 -5 0 -19 Z" fill="#f2b83c" {...line} strokeWidth={3.5} />
        </>
      )}
      {kind === "sparks" && (
        <>
          <rect width="300" height="300" fill="#34506a" />
          <path d={BUSH} transform="translate(0 40)" fill="#1f3f3b" {...line} />
          {[[92, 96, 1.2], [198, 74, 0.9], [150, 164, 1.4], [236, 160, 0.8], [58, 182, 0.8]].map(([x, y, k], i) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
              <g className="kar-spark" style={{ animationDelay: `${-i * 0.7}s` }}>
                <circle r="40" fill="#ffe9a0" opacity=".25" />
                <path d="M-4 -4 C-30 -34 -44 -14 -8 2 M-4 4 C-28 22 -38 8 -8 0 M4 -4 C30 -34 44 -14 8 2 M4 4 C28 22 38 8 8 0" fill="#fff6d8" {...line} strokeWidth={3.5} />
                <circle r="11" fill="#f9bf4a" {...line} strokeWidth={4} />
              </g>
            </g>
          ))}
        </>
      )}
      {kind === "camp" && (
        <>
          <rect width="300" height="300" fill="#5b5f8c" />
          <path d="M-10 -10 H310 V60 Q250 96 238 176 Q232 236 262 262 H310 V310 H-10 V262 H44 Q72 236 62 170 Q50 92 -10 64 Z" fill="#6b4a3a" {...line} />
          <path d="M-10 254 H310 V310 H-10 Z" fill="#8a9a5b" {...line} />
          <circle cx="150" cy="214" r="78" fill="#f9bf4a" opacity=".22" />
          <g className="kar-fire">
            <path d="M150 246 C106 244 108 198 132 180 C132 198 144 196 144 158 C178 176 194 242 150 246 Z" fill="#e0604f" {...line} />
            <path d="M150 244 C132 242 134 218 150 204 C166 218 168 242 150 244 Z" fill="#f6d55c" />
          </g>
          <path d="M108 262 L192 240 M108 240 L192 262" {...line} stroke={INK} strokeWidth={17} />
          <path d="M108 262 L192 240 M108 240 L192 262" {...line} stroke="#a8764c" strokeWidth={8} />
        </>
      )}
      {kind === "anomaly" && (
        <>
          <rect width="300" height="300" fill="#dcd0f3" />
          <path d="M-10 262 Q150 236 310 262 V310 H-10 Z" fill="#a8bf62" {...line} />
          <g transform="translate(150 146)">
            <Swirl c={["#b79be8", "#8b5cf6", "#3b2f4d"]} />
            <path d="M0 -16 L4 -4 L16 0 L4 4 L0 16 L-4 4 L-16 0 L-4 -4 Z" fill="#fff6c4" className="kar-glint" />
          </g>
        </>
      )}
    </svg>
  );
}
