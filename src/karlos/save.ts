/* 1000 жизней Карлоса — сохранение в браузере: текущая жизнь (на любой карточке) и рекорды */

import { getCard } from "./cards";
import { FIRST_DETECTOR } from "./detectors";
import type { Run } from "./engine";
import { FIRST_WEAPON } from "./gear";

const KEY = "lyupriki:karlos";
/** формат Run поменялся — увеличьте: текущая жизнь начнётся заново, рекорды останутся */
const VERSION = 1;

export interface KarlosSave {
  v: number;
  run: Run | null;
  /** какая жизнь следующая, если текущей нет */
  life: number;
  bestDays: number;
  /** вещички, которые хоть раз побывали в инвентаре */
  found: string[];
}

export const EMPTY_KARLOS: KarlosSave = { v: VERSION, run: null, life: 1, bestDays: 0, found: [] };

export function loadKarlos(): KarlosSave {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || typeof raw !== "object") return EMPTY_KARLOS;
    const s: KarlosSave = { ...EMPTY_KARLOS, ...raw, v: VERSION };
    // жизни, начатые до появления оружия и детекторов, получают ржавый меч и Пищалку
    if (s.run) s.run = { ...s.run, detectors: s.run.detectors || [FIRST_DETECTOR], detector: s.run.detector || FIRST_DETECTOR, result: s.run.result && { ...s.run.result, items: s.run.result.items || [] }, weapons: s.run.weapons || [FIRST_WEAPON], weapon: s.run.weapon || FIRST_WEAPON, fight: s.run.fight || null };
    // карточку могли убрать или переименовать — тогда жизнь начинается заново
    const ok = raw.v === VERSION && s.run && (s.run.card === "travel" ? s.run.ways : getCard(s.run.card));
    return ok ? s : { ...s, run: null, life: s.run?.life || s.life };
  } catch {
    return EMPTY_KARLOS;
  }
}

export function writeKarlos(s: KarlosSave) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* приватный режим — играем без сохранения */
  }
}

/** запомнить ход: рекорд дней и новые вещички */
export function keep(s: KarlosSave, run: Run): KarlosSave {
  return { ...s, run, life: run.life, bestDays: Math.max(s.bestDays, run.days), found: [...new Set([...s.found, ...run.bag])] };
}
