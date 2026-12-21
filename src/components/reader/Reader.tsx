"use client";

/* =====================================================================
   ЧИТАЛКА РАССКАЗОВ.
   Два режима: «Страницы» (листаем, как книгу; на широком экране — разворот)
   и «Прокрутка». Настройки как в Apple Books: тема, шрифт, размер,
   интервал, поля, выравнивание, абзацы, жирный текст. Настройки и место,
   где остановился читатель, хранятся в браузере (localStorage).
   ===================================================================== */

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { parseInline } from "@/data/encyclopedia-schema";
import "./reader.css";

export type ReaderChapter = { title: string; paras: string[]; words: number };
export type ReaderChip = { name: string; url: string; image?: string };
/** Куда ведут ссылки внутри текста: [[адрес|слова]] */
export type ReaderLinks = Record<string, { name: string; url: string; kind: string; hint?: string }>;
export type ReaderStory = {
  slug: string;
  title: string;
  lead: string;
  cover?: string;
  chapters: ReaderChapter[];
  words: number;
  meta: string; // «4 главы · 12 минут»
  characters: ReaderChip[];
  places: ReaderChip[];
  links: ReaderLinks;
};

/* ---------- настройки ---------- */
const THEMES = {
  light: { name: "Обычная", bg: "#fffdf8", fg: "#1c1917" },
  paper: { name: "Бумага", bg: "#f3ead6", fg: "#3a2d20" },
  meadow: { name: "Луг", bg: "#eef4dc", fg: "#22301a" },
  gray: { name: "Сумерки", bg: "#47474a", fg: "#ece7de" },
  night: { name: "Ночь", bg: "#141312", fg: "#d9d2c5" },
} as const;
type ThemeKey = keyof typeof THEMES;

const FONTS = {
  literata: { name: "Литерата", css: "'Literata', Georgia, serif" },
  ptserif: { name: "PT Serif", css: "'PT Serif', Georgia, serif" },
  inter: { name: "Inter", css: "'Inter', system-ui, sans-serif" },
  lyupriki: { name: "Люприки", css: "'Lyupriki Text', 'Inter', system-ui, sans-serif" },
} as const;
type FontKey = keyof typeof FONTS;

const LINE = [1.4, 1.6, 1.85];
const WIDTH = [30, 35, 42]; // ширина строки в em
const PAD = [14, 22, 34]; // поля по бокам на телефоне

type Settings = {
  theme: ThemeKey | "auto";
  font: FontKey;
  size: number;
  line: 0 | 1 | 2;
  width: 0 | 1 | 2;
  justify: boolean;
  indent: boolean;
  bold: boolean;
  mode: "pages" | "scroll";
};
const DEFAULTS: Settings = { theme: "auto", font: "literata", size: 19, line: 1, width: 1, justify: true, indent: true, bold: false, mode: "pages" };
/** На телефоне по умолчанию шрифт помельче и без выравнивания по ширине (в узкой строке оно даёт дыры) */
const deviceDefaults = (): Settings => (window.innerWidth < 600 ? { ...DEFAULTS, size: 18, justify: false } : DEFAULTS);
const SET_KEY = "lyupriki:reader";
const posKey = (slug: string) => `lyupriki:read:${slug}`;
const WPM = 170;

function load<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

type Geo = { padX: number; padTop: number; W: number; H: number; cols: number; colW: number; gap: number; step: number; pages: number; spreads: number };

/** Абзац: текст и ссылки на энциклопедию и карту */
function RichPara({ text, links }: { text: string; links: ReaderLinks }) {
  if (!text.includes("[[")) return <>{text}</>;
  return (
    <>
      {parseInline(text).map((x, i) => {
        if (x.t === "text") return x.s;
        const t = links[x.ref];
        const label = x.label || t?.name || "";
        if (!t) return <span key={i}>{label}</span>;
        return (
          <a key={i} className={`r-xref r-xref-${t.kind}`} href={t.url} title={t.hint ? `${t.name} · ${t.hint}` : t.name} target="_blank" rel="noopener">
            {label}
          </a>
        );
      })}
    </>
  );
}

export default function Reader({ story }: { story: ReaderStory }) {
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [ready, setReady] = useState(false); // настройки прочитаны, разметка посчитана
  const [ui, setUi] = useState(true); // видны ли панели
  const [panel, setPanel] = useState<null | "aa" | "toc">(null);
  const [darkSys, setDarkSys] = useState(false);
  const [spread, setSpread] = useState(0);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [anchor, setAnchor] = useState(0); // индекс абзаца, с которого начинается видимый текст
  const [pct, setPct] = useState(0);
  const [drag, setDrag] = useState(0);
  const [animate, setAnimate] = useState(false);

  const vpRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef(0);
  const spreadRef = useRef(0);
  const geoRef = useRef<Geo | null>(null);
  const restoreRef = useRef<number | null>(null); // к какому абзацу вернуться после пересчёта

  const paged = s.mode === "pages";
  const themeKey: ThemeKey = s.theme === "auto" ? (darkSys ? "night" : "light") : s.theme;

  /* абзацы: глобальный номер → глава */
  const flat = useMemo(() => {
    const chOf: number[] = [];
    const words: number[] = [];
    story.chapters.forEach((c, ci) =>
      c.paras.forEach((p) => {
        chOf.push(ci);
        words.push((p.match(/[\p{L}\p{N}]+/gu) || []).length);
      }),
    );
    return { chOf, words };
  }, [story]);
  const total = flat.chOf.length;

  /* ---------- загрузка настроек и места ---------- */
  useLayoutEffect(() => {
    const saved = load<Partial<Settings>>(SET_KEY);
    const next = { ...deviceDefaults(), ...(saved || {}) };
    // шрифты, которых больше нет: «Нунито» → Inter, «Рукописный» → «Люприки»
    const old = next.font as string;
    if (!(next.font in FONTS)) next.font = old === "nunito" ? "inter" : old === "neucha" ? "lyupriki" : DEFAULTS.font;
    setS(next);
    const pos = load<{ p: number }>(posKey(story.slug));
    restoreRef.current = pos && pos.p > 0 && pos.p < total ? pos.p : 0;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setDarkSys(mq.matches);
    const on = () => setDarkSys(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [story.slug, total]);

  const update = (patch: Partial<Settings>) =>
    setS((x) => {
      const n = { ...x, ...patch };
      save(SET_KEY, n);
      return n;
    });

  /* цвет полосы браузера под тему */
  useEffect(() => {
    const m = document.querySelector('meta[name="theme-color"]');
    if (!m) return;
    const prev = m.getAttribute("content");
    m.setAttribute("content", THEMES[themeKey].bg);
    return () => {
      if (prev) m.setAttribute("content", prev);
    };
  }, [themeKey]);

  /* ---------- где мы сейчас ---------- */
  const paraEls = () => Array.from(flowRef.current?.querySelectorAll<HTMLElement>("p[data-p]") || []);

  const findAnchorPaged = useCallback((sp: number) => {
    const g = geoRef.current;
    const flow = flowRef.current;
    if (!g || !flow) return 0;
    // координаты считаем от начала текста, так что сдвиг страниц не мешает
    const left = flow.getBoundingClientRect().left;
    const start = sp * g.step;
    for (const p of paraEls()) {
      for (const r of Array.from(p.getClientRects())) {
        if (r.right - left > start + 2) return Number(p.dataset.p);
      }
    }
    return total - 1;
  }, [total]);

  const findAnchorScroll = useCallback(() => {
    const box = scrollRef.current?.getBoundingClientRect();
    if (!box) return 0;
    for (const p of paraEls()) if (p.getBoundingClientRect().bottom > box.top + 70) return Number(p.dataset.p);
    return total - 1;
  }, [total]);

  const remember = useCallback(
    (p: number, percent: number) => {
      anchorRef.current = p;
      setAnchor(p);
      setPct(percent);
      save(posKey(story.slug), { p, pct: Math.round(percent * 100), t: Date.now() });
    },
    [story.slug],
  );

  /* ---------- раскладка страниц ---------- */
  const layout = useCallback(() => {
    const vp = vpRef.current;
    const flow = flowRef.current;
    if (!vp || !flow) return;
    const target = restoreRef.current ?? anchorRef.current;
    restoreRef.current = null;
    anchorRef.current = target;

    if (!paged) {
      flow.style.cssText = "";
      geoRef.current = null;
      setGeo(null);
      const el = flow.querySelector<HTMLElement>(`p[data-p="${target}"]`);
      const sc = scrollRef.current;
      if (sc) sc.scrollTop = target > 0 && el ? el.offsetTop - 80 : 0;
      return;
    }

    const vw = vp.clientWidth;
    const vh = vp.clientHeight;
    const em = s.size;
    const phone = vw < 600;
    const padTop = phone ? 52 : 64;
    const padBottom = phone ? 44 : 56;
    const colMax = WIDTH[s.width] * em;
    const cols = vw >= 1000 && vw > vh * 1.15 ? 2 : 1;
    const innerGap = cols === 2 ? Math.max(56, em * 3) : 0;
    const base = phone ? PAD[s.width] : Math.max(vw >= 760 ? 76 : 32, PAD[s.width] * 1.6); // на компьютере место под стрелки
    const W = Math.floor(Math.min(vw - 2 * base, cols * colMax + (cols - 1) * innerGap));
    const padX = Math.floor((vw - W) / 2);
    const H = Math.max(200, vh - padTop - padBottom);
    const gap = cols === 2 ? innerGap : 40;
    const colW = (W - (cols - 1) * gap) / cols;
    flow.style.width = `${W}px`;
    flow.style.height = `${H}px`;
    flow.style.columnWidth = `${colW}px`;
    flow.style.columnGap = `${gap}px`;
    flow.style.setProperty("--page-h", `${H}px`);
    // сколько колонок получилось
    const step = W + gap;
    const pages = Math.max(1, Math.round((flow.scrollWidth + gap) / (colW + gap)));
    const spreads = Math.max(1, Math.ceil(pages / cols));
    const g: Geo = { padX, padTop, W, H, cols, colW, gap, step, pages, spreads };
    geoRef.current = g;
    setGeo(g);

    // вернуться к абзацу
    let sp = 0;
    const el = flow.querySelector<HTMLElement>(`p[data-p="${target}"]`);
    if (target > 0 && el) {
      const r = el.getClientRects()[0];
      const left = flow.getBoundingClientRect().left;
      if (r) sp = Math.floor((r.left - left + 1) / step);
    }
    sp = Math.min(Math.max(0, sp), spreads - 1);
    spreadRef.current = sp;
    setAnimate(false);
    setSpread(sp);
  }, [paged, s.size, s.width]);

  // пересчёт при смене настроек, размера окна и после загрузки шрифтов
  useLayoutEffect(() => {
    if (!ready) {
      setReady(true);
      return;
    }
    restoreRef.current = restoreRef.current ?? anchorRef.current;
    layout();
  }, [ready, layout, s.font, s.line, s.justify, s.indent, s.bold, s.mode]);

  useEffect(() => {
    if (!ready) return;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        restoreRef.current = anchorRef.current;
        layout();
      }, 120);
    });
    if (vpRef.current) ro.observe(vpRef.current);
    document.fonts?.ready.then(() => {
      restoreRef.current = anchorRef.current;
      layout();
    });
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, [ready, layout]);

  // после перелистывания — запомнить место
  useEffect(() => {
    if (!paged || !geo) return;
    const id = requestAnimationFrame(() => {
      const p = findAnchorPaged(spread);
      remember(p, geo.spreads > 1 ? spread / (geo.spreads - 1) : 1);
    });
    return () => cancelAnimationFrame(id);
  }, [spread, geo, paged, findAnchorPaged, remember]);

  /* ---------- листание ---------- */
  const goSpread = useCallback((n: number, anim = true) => {
    const g = geoRef.current;
    if (!g) return;
    const sp = Math.min(Math.max(0, n), g.spreads - 1);
    setAnimate(anim);
    spreadRef.current = sp;
    setSpread(sp);
  }, []);
  const next = useCallback(() => {
    if (spreadRef.current < (geoRef.current?.spreads || 1) - 1) setUi(false);
    goSpread(spreadRef.current + 1);
  }, [goSpread]);
  const prev = useCallback(() => goSpread(spreadRef.current - 1), [goSpread]);

  const goPara = useCallback(
    (p: number) => {
      setPanel(null);
      if (!paged) {
        const el = flowRef.current?.querySelector<HTMLElement>(`p[data-p="${p}"]`);
        const sc = scrollRef.current;
        if (sc && el) sc.scrollTo({ top: p === 0 ? 0 : el.offsetTop - 80, behavior: "smooth" });
        return;
      }
      const g = geoRef.current;
      const el = flowRef.current?.querySelector<HTMLElement>(`p[data-p="${p}"]`);
      if (!g || !el) return;
      // ищем страницу, где начинается заголовок главы этого абзаца
      const target = (el.closest("section")?.querySelector("h2") as HTMLElement) || el;
      const left = flowRef.current!.getBoundingClientRect().left;
      const r = target.getClientRects()[0];
      goSpread(r ? Math.floor((r.left - left + 1) / g.step) : 0, false);
    },
    [paged, goSpread],
  );

  /* клавиатура */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (e.key === "Escape") {
        if (panel) setPanel(null);
        else setUi((v) => !v);
        return;
      }
      if (!paged || panel) return;
      if (["ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && !e.shiftKey)) {
        e.preventDefault();
        next();
      } else if (["ArrowLeft", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey)) {
        e.preventDefault();
        prev();
      } else if (e.key === "Home") goSpread(0);
      else if (e.key === "End") goSpread(1e9);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paged, panel, next, prev, goSpread]);

  /* касания и мышь: свайп, нажатие по краям, колесо */
  const pointer = useRef<{ x: number; y: number; t: number; id: number } | null>(null);
  const wheelAt = useRef(0);
  const onDown = (e: React.PointerEvent) => {
    if (!paged || panel || (e.target as HTMLElement).closest("a, button, input")) return;
    pointer.current = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId };
  };
  const onMove = (e: React.PointerEvent) => {
    const p = pointer.current;
    if (!p || e.pointerType === "mouse") return;
    const dx = e.clientX - p.x;
    if (Math.abs(dx) > 8) {
      setAnimate(false);
      setDrag(dx);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const p = pointer.current;
    pointer.current = null;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    setDrag(0);
    if (e.pointerType !== "mouse" && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) next();
      else prev();
      return;
    }
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8 || Date.now() - p.t > 600) {
      setAnimate(true);
      return;
    }
    if (window.getSelection()?.toString()) return;
    const w = vpRef.current?.clientWidth || 1;
    const x = e.clientX / w;
    if (x < 0.28) prev();
    else if (x > 0.72) next();
    else setUi((v) => !v);
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!paged || panel) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) < 12) return;
    const now = Date.now();
    if (now - wheelAt.current < 450) return;
    wheelAt.current = now;
    if (d > 0) next();
    else prev();
  };

  /* прокрутка: прятать панели при чтении, помнить место */
  const lastTop = useRef(0);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onScroll = () => {
    const sc = scrollRef.current;
    if (!sc) return;
    const top = sc.scrollTop;
    if (top > lastTop.current + 8 && top > 120) setUi(false);
    else if (top < lastTop.current - 24) setUi(true);
    lastTop.current = top;
    const max = sc.scrollHeight - sc.clientHeight;
    setPct(max > 0 ? top / max : 1);
    clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => remember(findAnchorScroll(), max > 0 ? top / max : 1), 200);
  };
  const onScrollClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a, button") || window.getSelection()?.toString()) return;
    setUi((v) => !v);
  };

  /* ---------- что показать в панелях ---------- */
  const ch = flat.chOf[anchor] ?? 0;
  const leftInChapter = useMemo(() => {
    let w = 0;
    for (let i = anchor; i < total && flat.chOf[i] === ch; i++) w += flat.words[i];
    return Math.ceil(w / WPM);
  }, [anchor, ch, flat, total]);

  // номера страниц у глав (для оглавления)
  const chapterPages = useMemo(() => {
    const flow = flowRef.current;
    if (!paged || !geo || !flow) return [] as number[];
    const left = flow.getBoundingClientRect().left;
    return Array.from(flow.querySelectorAll<HTMLElement>("section h2")).map((h) => {
      const r = h.getClientRects()[0];
      return r ? Math.floor((r.left - left + 1) / (geo.colW + geo.gap)) + 1 : 1;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged, geo, panel]);

  const page = geo ? Math.min(spread * geo.cols + 1, geo.pages) : 1;
  const status = paged && geo
    ? `${page}${geo.cols === 2 && page < geo.pages ? `–${page + 1}` : ""} из ${geo.pages}`
    : `${Math.round(pct * 100)}%`;
  const leftLabel = leftInChapter <= 1 ? "меньше минуты до конца главы" : `${leftInChapter} мин до конца главы`;

  const theme = THEMES[themeKey];
  const style = {
    "--r-bg": theme.bg,
    "--r-fg": theme.fg,
    "--r-font": FONTS[s.font].css,
    "--r-size": `${s.size}px`,
    "--r-lh": LINE[s.line],
    "--r-width": `${WIDTH[s.width]}em`,
    "--r-weight": s.bold ? 600 : 400,
  } as React.CSSProperties;

  const flowTransform = paged && geo ? `translate3d(${-spread * geo.step + drag}px,0,0)` : undefined;

  let pi = 0;
  return (
    <div
      className={`reader theme-${themeKey}${paged ? " paged" : " scrolled"}${ui ? " ui" : ""}${s.justify ? " justify" : ""}${s.indent ? " indent" : " spaced"}${ready && (geo || !paged) ? " ready" : ""}`}
      style={style}
    >
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,400&family=PT+Serif:ital,wght@0,400;0,700;1,400&display=swap"
        precedence="default"
      />

      <noscript>
        <style>{".r-flow{opacity:1!important}"}</style>
      </noscript>

      {/* верхняя панель */}
      <header className="r-bar r-top">
        <Link href="/stories" className="r-btn r-back" aria-label="К списку рассказов">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M12.5 4 L6.5 10 L12.5 16" />
          </svg>
          <span>Рассказы</span>
        </Link>
        <div className="r-title">{story.title}</div>
        <button className={`r-btn${panel === "toc" ? " on" : ""}`} aria-label="Оглавление" onClick={() => setPanel(panel === "toc" ? null : "toc")}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 5.5 H16 M4 10 H16 M4 14.5 H12" />
          </svg>
        </button>
        <button className={`r-btn r-aa${panel === "aa" ? " on" : ""}`} aria-label="Настройки текста" onClick={() => setPanel(panel === "aa" ? null : "aa")}>
          <span aria-hidden="true">
            <small>А</small>А
          </span>
        </button>
      </header>

      {/* колонтитулы, когда панели спрятаны */}
      <div className="r-runhead" aria-hidden="true">
        {story.chapters[ch]?.title || story.title}
      </div>
      <div className="r-runfoot" aria-hidden="true">
        {status}
      </div>
      {!paged && <div className="r-progress" style={{ transform: `scaleX(${pct})` }} aria-hidden="true" />}

      {/* текст */}
      <div
        className="r-vp"
        ref={vpRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          pointer.current = null;
          setDrag(0);
        }}
        onWheel={onWheel}
      >
        <div
          className="r-scroll"
          ref={scrollRef}
          onScroll={paged ? undefined : onScroll}
          onClick={paged ? undefined : onScrollClick}
        >
          <div
            className="r-clip"
            ref={clipRef}
            style={paged && geo ? { left: geo.padX, top: geo.padTop, width: geo.W, height: geo.H } : undefined}
          >
            <article
              className={`r-flow${animate ? " anim" : ""}`}
              ref={flowRef}
              lang="ru"
              style={{ transform: flowTransform }}
            >
              <div className="r-cover">
                {story.cover && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={story.cover} alt="" />
                )}
                <h1>{story.title}</h1>
                {story.lead && <p className="r-lead">{story.lead}</p>}
                <p className="r-meta">{story.meta}</p>
              </div>

              {story.chapters.map((c, ci) => (
                <section key={ci} id={`chapter-${ci + 1}`}>
                  {c.title && <h2>{c.title}</h2>}
                  {c.paras.map((p, k) => {
                    const i = pi++;
                    return (
                      <p key={k} data-p={i} className={k === 0 ? "first" : undefined}>
                        <RichPara text={p} links={story.links} />
                      </p>
                    );
                  })}
                </section>
              ))}

              <footer className="r-end">
                <div className="r-fin">Конец</div>
                {story.characters.length > 0 && (
                  <div className="r-cast">
                    <b>Герои рассказа</b>
                    <div>
                      {story.characters.map((c) => (
                        <Link key={c.url} href={c.url} className="r-chip">
                          {c.image && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={c.image} alt="" />
                          )}
                          {c.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                {story.places.length > 0 && (
                  <div className="r-cast">
                    <b>Места на карте</b>
                    <div>
                      {story.places.map((c) => (
                        <Link key={c.url} href={c.url} className="r-chip r-chip-map">
                          {c.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                <div className="r-end-links">
                  <button type="button" className="r-pill" onClick={() => goPara(0)}>
                    Читать сначала
                  </button>
                  <Link href="/stories" className="r-pill">
                    Все рассказы
                  </Link>
                </div>
              </footer>
            </article>
          </div>
        </div>
      </div>

      {/* нижняя панель */}
      <footer className="r-bar r-bottom">
        {paged && geo && geo.spreads > 1 ? (
          <input
            type="range"
            className="r-scrub"
            min={0}
            max={geo.spreads - 1}
            value={spread}
            aria-label="Страница"
            onChange={(e) => goSpread(Number(e.target.value), false)}
          />
        ) : (
          <div className="r-scrub-static">
            <i style={{ width: `${pct * 100}%` }} />
          </div>
        )}
        <div className="r-status">
          <span>{story.chapters[ch]?.title}</span>
          <span>{status}</span>
          <span>{leftLabel}</span>
        </div>
      </footer>

      {/* оглавление */}
      {panel === "toc" && (
        <>
          <div className="r-shade" onClick={() => setPanel(null)} />
          <div className="r-panel r-toc" role="dialog" aria-label="Оглавление">
            <div className="r-panel-head">
              <b>Оглавление</b>
              <button className="r-x" aria-label="Закрыть" onClick={() => setPanel(null)}>
                ×
              </button>
            </div>
            <ol>
              {story.chapters.map((c, ci) => {
                const firstP = flat.chOf.indexOf(ci);
                return (
                  <li key={ci}>
                    <button className={ci === ch ? "on" : undefined} onClick={() => goPara(firstP)}>
                      <span>{c.title || `Часть ${ci + 1}`}</span>
                      <small>{paged && chapterPages[ci] ? `стр. ${chapterPages[ci]}` : `${Math.ceil(c.words / WPM)} мин`}</small>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      )}

      {/* настройки текста */}
      {panel === "aa" && (
        <>
          <div className="r-shade" onClick={() => setPanel(null)} />
          <div className="r-panel r-aa-panel" role="dialog" aria-label="Настройки текста">
            <div className="r-panel-head">
              <b>Текст</b>
              <button className="r-x" aria-label="Закрыть" onClick={() => setPanel(null)}>
                ×
              </button>
            </div>

            <div className="r-size">
              <button aria-label="Мельче" onClick={() => update({ size: Math.max(14, s.size - 1) })}>
                <small>А</small>
              </button>
              <input
                type="range"
                min={14}
                max={32}
                value={s.size}
                aria-label="Размер шрифта"
                onChange={(e) => update({ size: Number(e.target.value) })}
              />
              <button aria-label="Крупнее" onClick={() => update({ size: Math.min(32, s.size + 1) })}>
                <big>А</big>
              </button>
            </div>

            <div className="r-themes" role="radiogroup" aria-label="Тема">
              {(Object.keys(THEMES) as ThemeKey[]).map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={s.theme === k}
                  className={s.theme === k ? "on" : undefined}
                  style={{ background: THEMES[k].bg, color: THEMES[k].fg, fontFamily: FONTS[s.font].css }}
                  onClick={() => update({ theme: k })}
                >
                  <span>Аа</span>
                  <small>{THEMES[k].name}</small>
                </button>
              ))}
            </div>
            <label className="r-switch">
              <span>Как на устройстве: днём светлая, ночью тёмная</span>
              <input type="checkbox" checked={s.theme === "auto"} onChange={(e) => update({ theme: e.target.checked ? "auto" : themeKey })} />
              <i />
            </label>

            <div className="r-fonts" role="radiogroup" aria-label="Шрифт">
              {(Object.keys(FONTS) as FontKey[]).map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={s.font === k}
                  className={s.font === k ? "on" : undefined}
                  style={{ fontFamily: FONTS[k].css }}
                  onClick={() => update({ font: k })}
                >
                  {FONTS[k].name}
                </button>
              ))}
            </div>

            <Seg
              label="Интервал"
              value={s.line}
              options={[
                { v: 0, title: "Плотный", icon: <Lines gap={3.2} /> },
                { v: 1, title: "Обычный", icon: <Lines gap={4.4} /> },
                { v: 2, title: "Свободный", icon: <Lines gap={5.6} /> },
              ]}
              onChange={(v) => update({ line: v as Settings["line"] })}
            />
            <Seg
              label="Поля"
              value={s.width}
              options={[
                { v: 0, title: "Широкие", icon: <Margins w={8} /> },
                { v: 1, title: "Средние", icon: <Margins w={11} /> },
                { v: 2, title: "Узкие", icon: <Margins w={14} /> },
              ]}
              onChange={(v) => update({ width: v as Settings["width"] })}
            />
            <Seg
              label="Абзацы"
              value={s.indent ? 1 : 0}
              options={[
                { v: 1, title: "С отступом", icon: <Para indent /> },
                { v: 0, title: "Через строку", icon: <Para /> },
              ]}
              onChange={(v) => update({ indent: v === 1 })}
            />
            <Seg
              label="Режим"
              value={paged ? 1 : 0}
              options={[
                { v: 1, title: "Страницы", icon: <ModeIcon pages /> },
                { v: 0, title: "Прокрутка", icon: <ModeIcon /> },
              ]}
              onChange={(v) => update({ mode: v === 1 ? "pages" : "scroll" })}
            />

            <label className="r-switch">
              <span>Выравнивать по ширине</span>
              <input type="checkbox" checked={s.justify} onChange={(e) => update({ justify: e.target.checked })} />
              <i />
            </label>
            <label className="r-switch">
              <span>Жирный текст</span>
              <input type="checkbox" checked={s.bold} onChange={(e) => update({ bold: e.target.checked })} />
              <i />
            </label>

            <button className="r-reset" onClick={() => update(deviceDefaults())}>
              Вернуть как было
            </button>
          </div>
        </>
      )}

      {/* стрелки на компьютере */}
      {paged && geo && (
        <>
          <button className="r-arrow r-prev" aria-label="Назад" onClick={prev} disabled={spread === 0}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M12.5 4 L6.5 10 L12.5 16" />
            </svg>
          </button>
          <button className="r-arrow r-next" aria-label="Дальше" onClick={next} disabled={spread >= geo.spreads - 1}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M7.5 4 L13.5 10 L7.5 16" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}

/* ---------- мелкие части панели настроек ---------- */
function Seg({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: number;
  options: { v: number; title: string; icon: React.ReactNode }[];
  onChange: (v: number) => void;
}) {
  return (
    <div className="r-seg" role="radiogroup" aria-label={label}>
      <span className="r-seg-label">{label}</span>
      <div>
        {options.map((o) => (
          <button key={o.v} role="radio" aria-checked={value === o.v} className={value === o.v ? "on" : undefined} title={o.title} onClick={() => onChange(o.v)}>
            {o.icon}
            <small>{o.title}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

const Lines = ({ gap }: { gap: number }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {[0, 1, 2].map((i) => (
      <path key={i} d={`M4 ${12 + (i - 1) * gap} H20`} />
    ))}
  </svg>
);
const Margins = ({ w }: { w: number }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" className="frame" />
    {[8, 11, 14, 17].map((y) => (
      <path key={y} d={`M${12 - w / 2} ${y - 1} H${12 + w / 2}`} />
    ))}
  </svg>
);
const Para = ({ indent }: { indent?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {indent ? <path d="M8 6 H20 M4 10 H20 M8 14 H20 M4 18 H20" /> : <path d="M4 5 H20 M4 9 H14 M4 15 H20 M4 19 H14" />}
  </svg>
);
const ModeIcon = ({ pages }: { pages?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {pages ? (
      <>
        <rect x="3" y="5" width="8" height="14" rx="1.5" className="frame" />
        <rect x="13" y="5" width="8" height="14" rx="1.5" className="frame" />
      </>
    ) : (
      <>
        <rect x="6" y="3" width="12" height="18" rx="1.5" className="frame" />
        <path d="M12 7 V12 M10 10 L12 12 L14 10" />
      </>
    )}
  </svg>
);
