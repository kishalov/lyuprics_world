/* =====================================================================
   КОМИКСЫ на сайте: читаем content/comics/*.json и content/support.json
   при сборке. Формат — в comic-format.ts.
   ===================================================================== */

import fs from "node:fs";
import path from "node:path";
import { normalizeComic, normalizeSupport, type ComicDoc, type SupportInfo } from "./comic-format";

const DIR = path.join(process.cwd(), "content", "comics");
const SUPPORT = path.join(process.cwd(), "content", "support.json");

export type Comic = ComicDoc;
export interface Series {
  /** название серии; у комикса без серии — его собственное */
  name: string;
  parts: Comic[];
}

let cache: Comic[] | null = null;

const sortKey = (c: Comic) => c.order || 999;

/** Все комиксы по порядку: серии вместе, части по номеру */
export function getComics(): Comic[] {
  if (cache && process.env.NODE_ENV === "production") return cache;
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith(".json")) : [];
  const list = files.map((f) => normalizeComic(JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")), f.replace(/\.json$/, "")));
  // серия стоит там, где её первая по порядку часть
  const seriesOrder = new Map<string, number>();
  for (const c of list) {
    const k = c.series || c.slug;
    seriesOrder.set(k, Math.min(seriesOrder.get(k) ?? 1e9, sortKey(c)));
  }
  cache = list.sort((a, b) => {
    const sa = a.series || a.slug, sb = b.series || b.slug;
    if (sa !== sb) return seriesOrder.get(sa)! - seriesOrder.get(sb)! || sa.localeCompare(sb, "ru");
    return (a.part || 0) - (b.part || 0) || sortKey(a) - sortKey(b) || a.title.localeCompare(b.title, "ru");
  });
  return cache;
}

export const getComic = (slug: string) => getComics().find((c) => c.slug === slug);

/** Серии с частями — для библиотеки */
export function getSeries(): Series[] {
  const out: Series[] = [];
  for (const c of getComics()) {
    const name = c.series || c.title;
    const last = out[out.length - 1];
    if (last && c.series && last.name === c.series) last.parts.push(c);
    else out.push({ name, parts: [c] });
  }
  return out;
}

/** Предыдущая и следующая часть той же серии */
export function neighbours(c: Comic): { prev?: Comic; next?: Comic } {
  if (!c.series) return {};
  const parts = getComics().filter((x) => x.series === c.series);
  const i = parts.findIndex((x) => x.slug === c.slug);
  return { prev: parts[i - 1], next: parts[i + 1] };
}

export function getSupport(): SupportInfo {
  try {
    return normalizeSupport(JSON.parse(fs.readFileSync(SUPPORT, "utf8")));
  } catch {
    return normalizeSupport({});
  }
}
