/* =====================================================================
   КОМИКСЫ: формат данных — общий для сайта и редактора.
   Каждая часть комикса — файл content/comics/<адрес>.json,
   страницы — картинки public/comic-pages/<имя>.webp (и <имя>@2x.webp покрупнее).
   Реквизиты для доната — content/support.json.
   ===================================================================== */

export interface ComicPage {
  /** имя файла без расширения в public/comic-pages/ */
  src: string;
  /** размер обычной картинки — чтобы страница не прыгала при загрузке */
  w: number;
  h: number;
  /** есть ли крупная картинка <src>@2x.webp — для увеличения и больших экранов */
  hd?: boolean;
  /** jpg — если браузер, в котором загружали, не умеет сохранять WebP */
  ext?: "jpg";
}

export interface ComicDoc {
  slug: string;
  title: string;
  /** серия: несколько частей с одинаковой серией идут вместе («Репа памяти») */
  series: string;
  /** номер части в серии; 0 — без номера */
  part: number;
  lead: string;
  authors: string;
  /** id карточек энциклопедии */
  characters: string[];
  /** id мест карты */
  places: string[];
  /** порядок в библиотеке; 0 — не задан */
  order: number;
  /** после какой страницы мягко предложить поддержать авторов; 0 — не предлагать посередине */
  askAfter: number;
  pages: ComicPage[];
}

export interface SupportInfo {
  /** кому переводить: «Николай К.» */
  recipient: string;
  /** телефон для перевода по СБП */
  phone: string;
  /** банк для СБП: «Т-Банк» */
  bank: string;
  /** номер карты */
  card: string;
  /** ссылка на перевод/страницу доната (необязательно) */
  link: string;
  /** минимальная сумма, ₽; 0 — не указывать */
  min: number;
  /** подсказки сумм, ₽ */
  amounts: number[];
  /** обращение к читателю */
  text: string;
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
export const PAGE_NAME_RE = /^[a-z0-9][a-z0-9-]*(@2x)?\.(webp|jpg)$/;
export const PAGES_URL = "/comic-pages/";

/** Имена файлов страницы: обычный и (если есть) крупный */
export const pageFiles = (p: ComicPage) => [`${p.src}.${p.ext || "webp"}`, ...(p.hd ? [`${p.src}@2x.${p.ext || "webp"}`] : [])];
export const pageUrl = (p: ComicPage, hd = false) => `${PAGES_URL}${p.src}${hd && p.hd ? "@2x" : ""}.${p.ext || "webp"}`;

export const EMPTY_SUPPORT: SupportInfo = {
  recipient: "",
  phone: "",
  bank: "",
  card: "",
  link: "",
  min: 0,
  amounts: [],
  text: "Комиксы бесплатные. Если вам нравится — поддержите авторов любой суммой: так новые части выходят быстрее.",
};

const str = (v: unknown, max = 400) => (typeof v === "string" ? v.slice(0, max) : "");
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[a-z0-9-]+$/.test(x)).slice(0, 60) : []);
const int = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

/** Приводит данные комикса к надёжному виду (то, что пришло из файла или от редактора) */
export function normalizeComic(raw: unknown, slug?: string): ComicDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pages = (Array.isArray(r.pages) ? r.pages : []).slice(0, 400).flatMap((x): ComicPage[] => {
    const p = (x || {}) as Record<string, unknown>;
    const src = str(p.src, 120);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(src)) return [];
    return [{ src, w: int(p.w, 20000) || 1000, h: int(p.h, 40000) || 1250, ...(p.hd ? { hd: true } : {}), ...(p.ext === "jpg" ? { ext: "jpg" as const } : {}) }];
  });
  return {
    slug: slug ?? str(r.slug, 100),
    title: str(r.title, 200),
    series: str(r.series, 200),
    part: int(r.part, 9999),
    lead: str(r.lead, 600),
    authors: str(r.authors, 300),
    characters: ids(r.characters),
    places: ids(r.places),
    order: int(r.order, 9999),
    askAfter: r.askAfter === undefined ? 2 : int(r.askAfter, 400),
    pages,
  };
}

export function normalizeSupport(raw: unknown): SupportInfo {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    recipient: str(r.recipient, 120),
    phone: str(r.phone, 40),
    bank: str(r.bank, 80),
    card: str(r.card, 40),
    link: /^https:\/\/\S+$/.test(str(r.link, 400)) ? str(r.link, 400) : "",
    min: int(r.min, 1_000_000),
    amounts: (Array.isArray(r.amounts) ? r.amounts : []).map((x) => int(x, 1_000_000)).filter(Boolean).slice(0, 6),
    text: str(r.text, 600) || EMPTY_SUPPORT.text,
  };
}

/** Есть ли куда переводить */
export const hasSupport = (s: SupportInfo) => !!(s.phone || s.card || s.link);

/** Файл комикса на диске (без адреса — он в имени файла) */
export function serializeComic(d: ComicDoc): string {
  const { slug: _slug, ...rest } = d;
  void _slug;
  return JSON.stringify(rest, null, 2) + "\n";
}

/** Что мешает сохранить комикс */
export function comicProblems(d: ComicDoc, all: ComicDoc[]): string[] {
  const p: string[] = [];
  const name = d.title || d.slug || "без названия";
  if (!d.title.trim()) p.push(`У комикса «${d.slug}» нет названия`);
  if (!SLUG_RE.test(d.slug)) p.push(`«${name}»: адрес — только латиница, цифры и дефис`);
  if (all.filter((x) => x.slug === d.slug).length > 1) p.push(`Адрес «${d.slug}» занят другим комиксом`);
  if (!d.pages.length) p.push(`«${name}»: нет ни одной страницы`);
  return p;
}

/** «Репа памяти. Часть 1» */
export const fullTitle = (d: Pick<ComicDoc, "title" | "series" | "part">) =>
  d.series && d.series !== d.title ? `${d.series}. ${d.title}` : d.title;

export function pagesLabel(n: number): string {
  const a = n % 10, b = n % 100;
  const w = a === 1 && b !== 11 ? "страница" : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? "страницы" : "страниц";
  return `${n} ${w}`;
}

/** Номер телефона красиво: +7 912 345-67-89 */
export function prettyPhone(s: string): string {
  const d = s.replace(/\D/g, "");
  const n = d.length === 11 && (d[0] === "7" || d[0] === "8") ? d.slice(1) : d.length === 10 ? d : "";
  return n ? `+7 ${n.slice(0, 3)} ${n.slice(3, 6)}-${n.slice(6, 8)}-${n.slice(8)}` : s;
}
export const prettyCard = (s: string) => s.replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
