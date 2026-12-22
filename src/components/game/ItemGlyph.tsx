/* Значок вещички: растение — плод с листком, минерал — кристалл, артефакт — сияющий шар.
   Пока рисунков вещичек нет, значок собирается из формы по категории и цвета вещички. */

import { RARITIES, type GameItem } from "@/game/items";

const INK = "#1c1917";

/** Рисунки художника: id вещички → картинка 256×256 в public/game/items.
    Вещички без рисунка рисуются временным значком по категории. */
const ITEM_ART: Record<string, string> = {
  ovsyanka: "/game/items/ovsyanka.webp",
  serdceyagoda: "/game/items/serdceyagoda.webp",
};
/** размер рисунка внутри значка (временные значки — около 40) */
const ART_SIZE = 48;
/** силуэт для ещё не найденной вещички: рисунок, залитый серым */
const SILHOUETTE_ID = "item-silhouette";
export function ItemSilhouetteFilter() {
  return (
    <filter id={SILHOUETTE_ID}>
      <feFlood floodColor="#d9d3c7" />
      <feComposite in2="SourceAlpha" operator="in" />
    </filter>
  );
}

/** Рисует вещичку с центром в (0,0), размером ~ 40×40. Для вставки внутрь <svg> */
export function ItemShape({ item, unknown }: { item: GameItem; unknown?: boolean }) {
  const art = ITEM_ART[item.id];
  if (art)
    return (
      <image
        href={art}
        x={-ART_SIZE / 2}
        y={-ART_SIZE / 2}
        width={ART_SIZE}
        height={ART_SIZE}
        filter={unknown ? `url(#${SILHOUETTE_ID})` : undefined}
      />
    );
  const fill = unknown ? "#d9d3c7" : item.color;
  const s = { stroke: INK, strokeWidth: 2.4, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  const shine = unknown ? null : <path d="M-7 -8 q3 -4 8 -4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".75" />;
  if (item.category === "plant")
    return (
      <g>
        <path {...s} fill={unknown ? "#c9c2b5" : "#7cbf5a"} d="M2 -13 q9 -9 15 -4 q-5 8 -15 4z" />
        <path {...s} fill="none" d="M0 -10 q1 -4 3 -6" />
        <circle {...s} fill={fill} cx="0" cy="3" r="13" />
        {shine}
      </g>
    );
  if (item.category === "mineral")
    return (
      <g>
        <path {...s} fill={fill} d="M0 -17 L13 -5 L8 15 L-8 15 L-13 -5 Z" />
        <path {...s} fill="none" d="M-13 -5 L0 0 L13 -5 M0 0 L0 15" opacity=".55" />
        {shine}
      </g>
    );
  return (
    <g>
      {!unknown && <circle cx="0" cy="0" r="18" fill={fill} opacity=".25" />}
      {!unknown &&
        [0, 60, 120, 180, 240, 300].map((a) => (
          <path key={a} d="M0 -19 L0 -16" stroke={INK} strokeWidth="2.2" strokeLinecap="round" transform={`rotate(${a})`} />
        ))}
      <circle {...s} fill={fill} cx="0" cy="0" r="12" />
      <path d="M-4 -2 l4 -5 l4 5 l-4 5 z" fill={unknown ? "#bdb5a7" : "#fff"} opacity=".85" />
    </g>
  );
}

/** Отдельный значок (для коллекции и сообщений) */
export default function ItemGlyph({ item, size = 56, unknown }: { item: GameItem; size?: number; unknown?: boolean }) {
  const r = RARITIES[item.rarity];
  return (
    <svg className="glyph" width={size} height={size} viewBox="-26 -26 52 52" aria-hidden="true">
      {unknown && ITEM_ART[item.id] && (
        <defs>
          <ItemSilhouetteFilter />
        </defs>
      )}
      {unknown ? (
        <circle cx="0" cy="0" r="24" fill="#efe9dd" stroke="#c9c2b5" strokeWidth="2.5" strokeDasharray="4 4" />
      ) : (
        <>
          {/* свечение цвета редкости: от центра к полной прозрачности */}
          <defs>
            <radialGradient id={`item-glow-${item.rarity}`}>
              <stop offset="0" stopColor={r.color} stopOpacity="1" />
              <stop offset=".6" stopColor={r.color} stopOpacity=".45" />
              <stop offset="1" stopColor={r.color} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="0" cy="0" r="26" fill={`url(#item-glow-${item.rarity})`} />
        </>
      )}
      <ItemShape item={item} unknown={unknown} />
      {unknown && (
        <text x="0" y="6" textAnchor="middle" fontSize="18" fontWeight="900" fill="#8a8277" fontFamily="var(--hand)">
          ?
        </text>
      )}
    </svg>
  );
}
