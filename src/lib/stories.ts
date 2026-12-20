/* =====================================================================
   РАССКАЗЫ. Каждый рассказ — отдельный файл content/stories/<адрес>.md:

   ---
   title: Шёпот и вечный рогалик
   lead: Одна-две фразы о рассказе — для списка и превью ссылки
   cover: /encyclopedia/shepot-h73n.jpg     (картинка обложки, можно не писать)
   characters: shepot                       (id карточек энциклопедии через запятую)
   places: ovrazhnaya-loshchina             (id мест карты через запятую)
   order: 1                                 (порядок в списке, можно не писать)
   ---

   ## Глава 1

   Абзацы — через пустую строку.

   Имя файла (латиница и дефисы) становится адресом: /stories/<адрес>.
   Файлы читаются при сборке сайта, так что после правки текста достаточно
   закоммитить файл — Vercel пересоберёт сайт сам.
   ===================================================================== */

import fs from "node:fs";
import path from "node:path";
import { countWords, parseStory } from "./story-format";

export interface Chapter {
  title: string;
  /** абзацы главы */
  paras: string[];
  words: number;
}

export interface Story {
  slug: string;
  title: string;
  lead: string;
  cover?: string;
  characters: string[];
  places: string[];
  order: number;
  chapters: Chapter[];
  words: number;
}

const DIR = path.join(process.cwd(), "content", "stories");

function parse(slug: string, raw: string): Story {
  const d = parseStory(slug, raw);
  const chapters = d.chapters
    .filter((c) => c.paras.length)
    .map((c) => ({ ...c, words: c.paras.reduce((n, p) => n + countWords(p), 0) }));
  return { ...d, order: d.order || 999, chapters, words: chapters.reduce((n, c) => n + c.words, 0) };
}

let cache: Story[] | null = null;

/** Все рассказы по порядку */
export function getStories(): Story[] {
  if (cache && process.env.NODE_ENV === "production") return cache;
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith(".md")) : [];
  cache = files
    .map((f) => parse(f.replace(/\.md$/, ""), fs.readFileSync(path.join(DIR, f), "utf8")))
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "ru"));
  return cache;
}

export const getStory = (slug: string) => getStories().find((s) => s.slug === slug);

/** Минут чтения: около 170 слов в минуту */
export const readingMinutes = (words: number) => Math.max(1, Math.round(words / 170));

export function minutesLabel(min: number) {
  const n = min % 100;
  const f = n % 10 === 1 && n !== 11 ? "минута" : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14) ? "минуты" : "минут";
  return `${min} ${f}`;
}

export function chaptersLabel(n: number) {
  const m = n % 100;
  const f = m % 10 === 1 && m !== 11 ? "глава" : m % 10 >= 2 && m % 10 <= 4 && (m < 12 || m > 14) ? "главы" : "глав";
  return `${n} ${f}`;
}
