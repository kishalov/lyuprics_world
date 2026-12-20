/* =====================================================================
   ФОРМАТ ФАЙЛА РАССКАЗА (content/stories/<адрес>.md) — общий для сайта и редактора.

   ---
   title: Шёпот и вечный рогалик
   lead: Одна-две фразы о рассказе
   cover: /encyclopedia/shepot-h73n.jpg
   characters: shepot
   places: ovrazhnaya-loshchina
   order: 1
   ---

   ## Глава 1

   Абзац.

   Следующий абзац.
   ===================================================================== */

export interface StoryChapter {
  title: string;
  paras: string[];
}

export interface StoryDoc {
  slug: string;
  title: string;
  lead: string;
  cover?: string;
  /** id карточек энциклопедии */
  characters: string[];
  /** id мест карты */
  places: string[];
  /** порядок в списке; 0 — не задан */
  order: number;
  chapters: StoryChapter[];
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

/** Текст без разметки ссылок: [[адрес|слова]] → слова */
export const stripLinks = (s: string) => s.replace(/\[\[(?:[a-z]+:)?([a-z0-9-]+)(?:\|([^\]\n]*))?\]\]/g, (_, id: string, label?: string) => label?.trim() || id);

export const countWords = (s: string) => (stripLinks(s).match(/[\p{L}\p{N}]+/gu) || []).length;

const list = (v?: string) =>
  (v || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

/** Одна строка без переводов — для полей в шапке файла */
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();

export function parseStory(slug: string, raw: string): StoryDoc {
  const text = raw.replace(/\r\n?/g, "\n");
  const meta: Record<string, string> = {};
  let body = text;
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    body = text.slice(fm[0].length);
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
      if (m) meta[m[1].toLowerCase()] = m[2].trim();
    }
  }

  const chapters: StoryChapter[] = [];
  let cur: StoryChapter | null = null;
  for (const block of body.split(/\n\s*\n/)) {
    const b = block.trim();
    if (!b) continue;
    const h = b.match(/^#{1,3}\s+(.+)$/);
    if (h && !b.includes("\n")) {
      cur = { title: h[1].trim(), paras: [] };
      chapters.push(cur);
      continue;
    }
    if (!cur) {
      cur = { title: "", paras: [] };
      chapters.push(cur);
    }
    cur.paras.push(b.replace(/\s*\n\s*/g, " "));
  }

  return {
    slug,
    title: meta.title || slug,
    lead: meta.lead || "",
    cover: meta.cover || undefined,
    characters: list(meta.characters),
    places: list(meta.places),
    order: Number(meta.order) || 0,
    chapters,
  };
}

export function serializeStory(d: StoryDoc): string {
  const head = [
    "---",
    `title: ${oneLine(d.title)}`,
    d.lead ? `lead: ${oneLine(d.lead)}` : "",
    d.cover ? `cover: ${d.cover}` : "",
    d.characters.length ? `characters: ${d.characters.join(", ")}` : "",
    d.places.length ? `places: ${d.places.join(", ")}` : "",
    d.order ? `order: ${d.order}` : "",
    "---",
  ].filter(Boolean);
  const body = d.chapters
    .map((c) => {
      const paras = c.paras.map((p) => oneLine(p)).filter(Boolean);
      return [c.title ? `## ${oneLine(c.title)}` : "", ...paras].filter(Boolean).join("\n\n");
    })
    .filter(Boolean)
    .join("\n\n");
  return `${head.join("\n")}\n\n${body}\n`;
}

/** Что мешает сохранить рассказ */
export function storyProblems(d: StoryDoc, all: StoryDoc[]): string[] {
  const p: string[] = [];
  const name = d.title || d.slug || "без названия";
  if (!d.title.trim()) p.push(`У рассказа «${d.slug}» нет названия`);
  if (!SLUG_RE.test(d.slug)) p.push(`«${name}»: адрес — только латиница, цифры и дефис`);
  if (all.filter((x) => x.slug === d.slug).length > 1) p.push(`Адрес «${d.slug}» занят другим рассказом`);
  if (!d.chapters.some((c) => c.paras.some((x) => x.trim()))) p.push(`«${name}»: в рассказе пока нет текста`);
  if (d.cover && !/^\/(story-covers|encyclopedia)\/[\w.-]+$/.test(d.cover)) p.push(`«${name}»: странный путь к обложке`);
  return p;
}

/**
 * Разбить вставленный текст на главы. Главой считается отдельная строка
 * «Глава 1», «Глава первая», «Пролог», «Эпилог», «Часть 2» или «## Что угодно».
 * Каждая непустая строка — отдельный абзац.
 */
export function splitIntoChapters(text: string): StoryChapter[] {
  const HEAD = /^(?:#{1,3}\s+.+|(?:глава|часть)\s+[\p{L}\p{N}]+[.:]?(?:\s+.{0,60})?|пролог|эпилог|интерлюдия)$/iu;
  const out: StoryChapter[] = [];
  let cur: StoryChapter | null = null;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (HEAD.test(line) && line.length < 80) {
      cur = { title: line.replace(/^#{1,3}\s+/, ""), paras: [] };
      out.push(cur);
      continue;
    }
    if (!cur) {
      cur = { title: "", paras: [] };
      out.push(cur);
    }
    cur.paras.push(line);
  }
  return out;
}
