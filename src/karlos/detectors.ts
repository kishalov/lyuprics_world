/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — ДЕТЕКТОРЫ
   Те же, что в «Охоте за вещичками»: названия, описания, потолок
   редкости и boost — в src/game/items.ts, рисунки — public/game/detectors.
   Здесь только то, что важно для мини-игры с аномалией.
   ===================================================================== */

import { DETECTORS as BASE, type Detector } from "@/game/items";

export interface KarlosDetector extends Detector {
  grade: string;
  /** радиус перекрестия, доля экрана: чем больше, тем легче попасть */
  zone: number;
  /** сколько секунд продержать точку в перекрестии */
  hold: number;
  /** множитель скорости точки: меньше — спокойнее */
  calm: number;
  /** шанс вытащить сразу две вещички, 0…1 */
  twin: number;
  /** чем помогает — для инвентаря */
  perk: string;
  /** цвета прибора: корпус и экран */
  body: string;
  screen: string;
}

const TUNE: Record<string, Omit<KarlosDetector, keyof Detector>> = {
  pishchalka: { grade: "Обычный", zone: 0.21, hold: 2.5, calm: 1, twin: 0, perk: "Перекрестие узкое, точка скачет.", body: "#d9a06a", screen: "#24433c" },
  zvonar: { grade: "Необычный", zone: 0.24, hold: 2.3, calm: 0.86, twin: 0, perk: "Перекрестие шире, точка чуть спокойнее.", body: "#f2c04a", screen: "#3b3a5c" },
  chuyka: { grade: "Редкий", zone: 0.29, hold: 2, calm: 0.74, twin: 0, perk: "Перекрестие широкое, точка послушнее.", body: "#8fb673", screen: "#4a3428" },
  veshichkometr: { grade: "Легендарный", zone: 0.35, hold: 1.7, calm: 0.62, twin: 0.3, perk: "Перекрестие огромное, точка почти ручная. Иногда вытягивает сразу две вещички.", body: "#c3abee", screen: "#33245c" },
};

export const FIRST_DETECTOR = "pishchalka";
export const DETECTORS: KarlosDetector[] = BASE.filter((d) => TUNE[d.id]).map((d) => ({ ...d, ...TUNE[d.id] }));
export const getDetector = (id: string) => DETECTORS.find((d) => d.id === id) || DETECTORS[0];
export const detectorPic = (id: string) => `/game/detectors/${id}.webp`;
