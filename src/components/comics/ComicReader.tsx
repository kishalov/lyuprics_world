"use client";

/* =====================================================================
   ЧИТАЛКА КОМИКСОВ.
   «Страницы» — листаем по странице (на широком экране — разворот),
     свайп, стрелки, нажатие у края; двойное нажатие или щипок — увеличить.
   «Лента» — все страницы одна под другой, как вебтун.
   Посередине (после askAfter страниц) и в конце — «Поддержать авторов».
   Режим, тема и место, где остановился читатель, хранятся в браузере.
   ===================================================================== */

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { hasSupport, pageUrl, pagesLabel, type ComicPage, type SupportInfo } from "@/lib/comic-format";
import Support, { supportedRecently } from "./Support";
import "./comics.css";

export type ComicChip = { name: string; url: string; image?: string };
export type ReaderComic = {
  slug: string;
  title: string;
  series: string;
  lead: string;
  authors: string;
  pages: ComicPage[];
  askAfter: number;
  characters: ComicChip[];
  places: ComicChip[];
  prev?: { slug: string; title: string };
  next?: { slug: string; title: string };
};

type Screen = { kind: "pages"; pages: number[] } | { kind: "ask" } | { kind: "end" };
type Mode = "pages" | "strip";
type Theme = "light" | "dark";
type Zoom = { s: number; x: number; y: number };

const SET_KEY = "lyupriki:comic";
const posKey = (slug: string) => `lyupriki:comic:${slug}`;
const askKey = (slug: string) => `lyupriki:comic-ask:${slug}`;
const NO_ZOOM: Zoom = { s: 1, x: 0, y: 0 };
const MAX_ZOOM = 4;

const load = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
};
const save = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
};

/** Экраны листания: обложка отдельно, дальше по одной странице или разворотами; после askAfter — «поддержать»; в конце — финал */
function buildScreens(n: number, spread: boolean, ask: number): Screen[] {
  const out: Screen[] = [];
  let i = 0;
  while (i < n) {
    const g = spread && i > 0 && i + 1 < n ? [i, i + 1] : [i];
    out.push({ kind: "pages", pages: g });
    i += g.length;
    if (ask > 0 && i >= ask && i < n && !out.some((s) => s.kind === "ask")) out.push({ kind: "ask" });
  }
  out.push({ kind: "end" });
  return out;
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  strip: "M6 3h12v8H6zM6 13h12v8H6z",
  pages: "M3 5h8v14H3zM13 5h8v14h-8z",
  sun: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  heart: "M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.6 3.6 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.6 0 5.8 3.6 4.5 7.1-1.8 4.8-9.3 9.4-9.3 9.4z",
  plus: "M11 4v14M4 11h14M16 16l5 5",
  close: "M6 6l12 12M18 6L6 18",
};

export default function ComicReader({ comic, support }: { comic: ReaderComic; support: SupportInfo }) {
  const n = comic.pages.length;
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("pages");
  const [theme, setTheme] = useState<Theme>("light");
  const [ui, setUi] = useState(true);
  const [panel, setPanel] = useState<null | "pages" | "support">(null);
  const [vp, setVp] = useState({ w: 1200, h: 800 });
  const [askOn, setAskOn] = useState(false);
  /** текущая страница (в «Ленте» — та, что сейчас на экране) */
  const [page, setPage] = useState(0);
  /** экран листания: страницы, «поддержать» или финал */
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const [drag, setDrag] = useState(0);

  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const canSupport = hasSupport(support);

  /* ---------- размеры экрана и разворот ---------- */
  useLayoutEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const ratio = comic.pages[0] ? comic.pages[0].w / comic.pages[0].h : 0.8;
  // разворот — когда две страницы рядом крупнее одной
  const spread = vp.w >= 900 && vp.w / vp.h > ratio * 1.6;
  const screens = useMemo(() => buildScreens(n, spread, askOn ? comic.askAfter : 0), [n, spread, askOn, comic.askAfter]);
  const screenOf = useCallback(
    (p: number) => Math.max(0, screens.findIndex((s) => s.kind === "pages" && s.pages.includes(p))),
    [screens],
  );
  const screen = screens[Math.min(at, screens.length - 1)];

  /* ---------- настройки и место чтения ---------- */
  useEffect(() => {
    const st = load<{ mode?: Mode; theme?: Theme }>(SET_KEY);
    if (st?.mode) setMode(st.mode);
    if (st?.theme) setTheme(st.theme);
    else if (matchMedia("(prefers-color-scheme: dark)").matches) setTheme("dark");
    setAskOn(canSupport && comic.askAfter > 0 && comic.askAfter < n && !supportedRecently() && !load(askKey(comic.slug)));
    const pos = load<{ p: number; done?: boolean }>(posKey(comic.slug));
    if (pos && !pos.done && pos.p > 0 && pos.p < n) setPage(pos.p);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready) save(SET_KEY, { mode, theme });
  }, [ready, mode, theme]);

  // экран листания следует за страницей (после загрузки, смены разворота, режима)
  const syncedFor = useRef("");
  useLayoutEffect(() => {
    if (!ready) return;
    const key = `${spread}|${askOn}|${mode}`;
    if (syncedFor.current === key) return;
    syncedFor.current = key;
    setAt(screenOf(page));
    if (mode === "strip") requestAnimationFrame(() => strip.current?.querySelector(`[data-i="${page}"]`)?.scrollIntoView({ block: "start" }));
  }, [ready, spread, askOn, mode, page, screenOf]);

  const finished = mode === "pages" ? screen?.kind === "end" : page >= n - 1;
  useEffect(() => {
    if (!ready) return;
    save(posKey(comic.slug), { p: page, done: finished, t: Date.now() });
  }, [ready, page, finished, comic.slug]);

  /* ---------- листание ---------- */
  const goScreen = useCallback(
    (i: number) => {
      const j = Math.max(0, Math.min(screens.length - 1, i));
      if (j === at) return;
      setDir(j > at ? 1 : -1);
      setAt(j);
      setZoom(NO_ZOOM);
      const s = screens[j];
      if (s.kind === "pages") setPage(s.pages[0]);
      else if (s.kind === "end") setPage(n - 1);
      setUi(false);
    },
    [screens, at, n],
  );
  const next = useCallback(() => goScreen(at + 1), [goScreen, at]);
  const prev = useCallback(() => goScreen(at - 1), [goScreen, at]);
  const goPage = (p: number) => {
    setPanel(null);
    setPage(p);
    if (mode === "pages") goScreen(screenOf(p));
    else strip.current?.querySelector(`[data-i="${p}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const dismissAsk = () => save(askKey(comic.slug), Date.now());

  /* ---------- увеличение ---------- */
  const clampZoom = useCallback((z: Zoom): Zoom => {
    const el = stage.current;
    if (!el || z.s <= 1.001) return NO_ZOOM;
    const W = el.clientWidth, H = el.clientHeight;
    const s = Math.min(MAX_ZOOM, z.s);
    return { s, x: Math.min(0, Math.max(W * (1 - s), z.x)), y: Math.min(0, Math.max(H * (1 - s), z.y)) };
  }, []);
  /** Увеличить в k раз так, чтобы точка (px, py) осталась на месте */
  const zoomAt = useCallback(
    (z: Zoom, s: number, px: number, py: number) => clampZoom({ s, x: px - ((px - z.x) * s) / z.s, y: py - ((py - z.y) * s) / z.s }),
    [clampZoom],
  );
  const local = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toggleZoom = (px: number, py: number) => setZoom((z) => (z.s > 1 ? NO_ZOOM : zoomAt(z, 2.5, px, py)));

  /* ---------- жесты: свайп, нажатия, перетаскивание, щипок ---------- */
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef<{ x0: number; y0: number; t0: number; z0: Zoom; d0: number; mx: number; my: number; moved: boolean; pinch: boolean } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const uiTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = local(e);
    pts.current.set(e.pointerId, p);
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      g.current = { x0: p.x, y0: p.y, t0: Date.now(), z0: zoom, d0: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, moved: true, pinch: true };
    } else if (pts.current.size === 1) {
      g.current = { x0: p.x, y0: p.y, t0: Date.now(), z0: zoom, d0: 0, mx: 0, my: 0, moved: false, pinch: false };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !g.current) return;
    const p = local(e);
    pts.current.set(e.pointerId, p);
    const G = g.current;
    if (G.pinch && pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const s = Math.max(1, Math.min(MAX_ZOOM, (G.z0.s * d) / G.d0));
      const z = zoomAt(G.z0, s, G.mx, G.my);
      setZoom(clampZoom({ ...z, x: z.x + mx - G.mx, y: z.y + my - G.my }));
      return;
    }
    const dx = p.x - G.x0, dy = p.y - G.y0;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) G.moved = true;
    if (G.z0.s > 1) setZoom(clampZoom({ ...G.z0, x: G.z0.x + dx, y: G.z0.y + dy }));
    else if (G.moved && Math.abs(dx) > Math.abs(dy)) setDrag(dx);
  };
  const onUp = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    const p = local(e);
    pts.current.delete(e.pointerId);
    const G = g.current;
    if (!G) return;
    if (G.pinch) {
      if (pts.current.size === 0) g.current = null;
      else {
        // один палец остался — продолжаем двигать от текущего места
        const [rest] = [...pts.current.values()];
        g.current = { ...G, pinch: false, x0: rest.x, y0: rest.y, z0: zoom, moved: true };
      }
      return;
    }
    g.current = null;
    setDrag(0);
    const dx = p.x - G.x0, dy = p.y - G.y0;
    if (G.z0.s <= 1 && G.moved) {
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) (dx < 0 ? next : prev)();
      return;
    }
    if (G.moved || Date.now() - G.t0 > 500) return;
    tap(p.x, p.y);
  };
  const tap = (x: number, y: number) => {
    const W = stage.current!.clientWidth;
    const now = Date.now();
    const dbl = lastTap.current && now - lastTap.current.t < 300 && Math.hypot(x - lastTap.current.x, y - lastTap.current.y) < 40;
    if (dbl) {
      lastTap.current = null;
      if (uiTimer.current) clearTimeout(uiTimer.current);
      if (screen.kind === "pages") toggleZoom(x, y);
      return;
    }
    lastTap.current = { t: now, x, y };
    if (zoom.s <= 1 && x < W * 0.28) return prev();
    if (zoom.s <= 1 && x > W * 0.72) return next();
    if (uiTimer.current) clearTimeout(uiTimer.current);
    uiTimer.current = setTimeout(() => setUi((u) => !u), 280);
  };

  // колесо: с Ctrl — увеличение, при увеличении — сдвиг, иначе — листание
  const wheelAt = useRef(0);
  useEffect(() => {
    const el = stage.current;
    if (!el || mode !== "pages") return;
    const on = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      if (e.ctrlKey) return setZoom((z) => zoomAt(z, Math.max(1, Math.min(MAX_ZOOM, z.s * Math.exp(-e.deltaY * 0.01))), p.x, p.y));
      if (zoom.s > 1) return setZoom((z) => clampZoom({ ...z, x: z.x - e.deltaX, y: z.y - e.deltaY }));
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(d) < 25 || Date.now() - wheelAt.current < 450) return;
      wheelAt.current = Date.now();
      (d > 0 ? next : prev)();
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, [mode, zoom.s, next, prev, zoomAt, clampZoom]);

  // клавиатура
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (e.key === "Escape") {
        if (panel) setPanel(null);
        else if (zoom.s > 1) setZoom(NO_ZOOM);
        else setUi((u) => !u);
        return;
      }
      if (mode !== "pages" || panel) return;
      const el = stage.current;
      const c = { x: (el?.clientWidth || 0) / 2, y: (el?.clientHeight || 0) / 2 };
      if (["ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && !e.shiftKey)) (e.preventDefault(), next());
      else if (["ArrowLeft", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey)) (e.preventDefault(), prev());
      else if (e.key === "Home") goScreen(0);
      else if (e.key === "End") goScreen(screens.length - 1);
      else if (e.key === "+" || e.key === "=") setZoom((z) => zoomAt(z, Math.min(MAX_ZOOM, z.s * 1.5), c.x, c.y));
      else if (e.key === "-") setZoom((z) => zoomAt(z, Math.max(1, z.s / 1.5), c.x, c.y));
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [mode, panel, zoom.s, next, prev, goScreen, screens.length, zoomAt]);

  /* ---------- «Лента»: какая страница сейчас на экране ---------- */
  useEffect(() => {
    if (mode !== "strip" || !ready) return;
    const root = strip.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setPage(Number((e.target as HTMLElement).dataset.i));
      },
      { root, rootMargin: "-45% 0px -45% 0px" },
    );
    root.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [mode, ready]);

  /* ---------- картинки: какой размер грузить ---------- */
  const topPad = 0;
  const box = { w: spread ? vp.w / 2 : vp.w, h: vp.h - topPad };
  const shownW = Math.min(box.w, box.h * ratio);
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const wantHd = (w: number) => w * dpr > 1500;
  const src = (p: ComicPage, hd: boolean) => pageUrl(p, hd);

  // заранее грузим соседние экраны
  useEffect(() => {
    if (mode !== "pages") return;
    for (const j of [at + 1, at + 2, at - 1]) {
      const s = screens[j];
      if (s?.kind === "pages") for (const p of s.pages) new Image().src = src(comic.pages[p], wantHd(shownW));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, mode, screens]);

  /* ---------- куски интерфейса ---------- */
  const title = comic.series && comic.series !== comic.title ? `${comic.series} · ${comic.title}` : comic.title;
  const endCard = (
    <div className="cr-card cr-end">
      <div className="cr-fin">{comic.next ? "Продолжение следует…" : comic.series ? "Конец части" : "Конец"}</div>
      {comic.next && (
        <Link className="cr-next" href={`/comics/${comic.next.slug}`}>
          Читать дальше: {comic.next.title} →
        </Link>
      )}
      {canSupport && <Support info={support} />}
      {comic.characters.length > 0 && (
        <div className="cr-chips">
          <b>Герои</b>
          <div>
            {comic.characters.map((c) => (
              <a key={c.url} href={c.url} className="cr-chip">
                {c.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image} alt="" />
                )}
                {c.name}
              </a>
            ))}
          </div>
        </div>
      )}
      {comic.places.length > 0 && (
        <div className="cr-chips">
          <b>Места</b>
          <div>
            {comic.places.map((c) => (
              <a key={c.url} href={c.url} className="cr-chip cr-chip-map">
                {c.name}
              </a>
            ))}
          </div>
        </div>
      )}
      <div className="cr-end-links">
        <button type="button" className="cr-pill" onClick={() => (mode === "pages" ? goScreen(0) : goPage(0))}>
          Читать сначала
        </button>
        <Link className="cr-pill" href="/comics">
          Все комиксы
        </Link>
      </div>
    </div>
  );
  const askCard = (onGo: () => void) => (
    <div className="cr-card cr-ask">
      <Support
        info={support}
        onContinue={() => {
          dismissAsk();
          onGo();
        }}
      />
    </div>
  );

  const pct = n > 1 ? Math.round((page / (n - 1)) * 100) : 100;
  const counter =
    mode === "pages" && screen?.kind === "pages"
      ? screen.pages.length > 1
        ? `${screen.pages[0] + 1}–${screen.pages[1] + 1} из ${n}`
        : `${screen.pages[0] + 1} из ${n}`
      : mode === "pages" && screen?.kind === "end"
        ? "Конец"
        : mode === "pages"
          ? "Поддержать авторов"
          : `${page + 1} из ${n}`;

  return (
    <div className={`cr theme-${theme} mode-${mode}${ui ? " ui" : ""}${ready ? " ready" : ""}${zoom.s > 1 ? " zoomed" : ""}`}>
      <header className="cr-bar cr-top">
        <Link className="cr-btn cr-back" href="/comics" aria-label="Ко всем комиксам">
          <Icon d={I.back} />
          <span>Комиксы</span>
        </Link>
        <div className="cr-title">{title}</div>
        <button type="button" className={`cr-btn${panel === "pages" ? " on" : ""}`} aria-label="Все страницы" title="Все страницы" onClick={() => setPanel(panel === "pages" ? null : "pages")}>
          <Icon d={I.grid} />
        </button>
        <button
          type="button"
          className="cr-btn"
          aria-label={mode === "pages" ? "Читать лентой" : "Читать по страницам"}
          title={mode === "pages" ? "Лента: страницы одна под другой" : "По страницам"}
          onClick={() => setMode(mode === "pages" ? "strip" : "pages")}
        >
          <Icon d={mode === "pages" ? I.strip : I.pages} />
        </button>
        <button type="button" className="cr-btn" aria-label="Светлая или тёмная тема" title="Тема" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
          <Icon d={theme === "light" ? I.moon : I.sun} />
        </button>
        {canSupport && (
          <button type="button" className={`cr-btn cr-heart${panel === "support" ? " on" : ""}`} aria-label="Поддержать авторов" title="Поддержать авторов" onClick={() => setPanel(panel === "support" ? null : "support")}>
            <Icon d={I.heart} />
          </button>
        )}
      </header>

      {mode === "pages" ? (
        <div className="cr-stage" ref={stage} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="cr-zoom" style={{ transform: `translate3d(${zoom.x + drag * 0.35}px, ${zoom.y}px, 0) scale(${zoom.s})` }}>
            {screen && (
              <div key={at} className={`cr-screen in-${dir > 0 ? "next" : "prev"}${screen.kind !== "pages" ? " cr-screen-card" : ""}`}>
                {screen.kind === "pages" &&
                  screen.pages.map((i) => {
                    const p = comic.pages[i];
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={i}
                        className={`cr-page${screen.pages.length > 1 ? (i === screen.pages[0] ? " left" : " right") : ""}`}
                        src={src(p, zoom.s > 1.2 || wantHd(shownW))}
                        width={p.w}
                        height={p.h}
                        alt={`Страница ${i + 1}`}
                        draggable={false}
                        fetchPriority="high"
                      />
                    );
                  })}
                {screen.kind === "ask" && askCard(next)}
                {screen.kind === "end" && endCard}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          className="cr-strip"
          ref={strip}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("button, a, .cr-card")) return;
            setUi((u) => !u);
          }}
        >
          <div className="cr-strip-in">
            {comic.pages.map((p, i) => (
              <div key={i} className="cr-strip-page" data-i={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src(p, false)}
                  srcSet={p.hd ? `${src(p, false)} ${p.w}w, ${src(p, true)} ${Math.round(p.w * (2400 / 1400))}w` : undefined}
                  sizes="min(100vw, 900px)"
                  width={p.w}
                  height={p.h}
                  alt={`Страница ${i + 1}`}
                  loading={Math.abs(i - page) < 3 ? "eager" : "lazy"}
                />
                {askOn && i === comic.askAfter - 1 && askCard(() => goPage(i + 1))}
              </div>
            ))}
            {endCard}
          </div>
        </div>
      )}

      {mode === "pages" && (
        <>
          <button className="cr-arrow cr-prev" aria-label="Назад" onClick={prev} disabled={at === 0}>
            <Icon d={I.back} />
          </button>
          <button className="cr-arrow cr-next-btn" aria-label="Дальше" onClick={next} disabled={at >= screens.length - 1}>
            <Icon d={I.next} />
          </button>
        </>
      )}

      <footer className="cr-bar cr-bottom">
        <input
          className="cr-scrub"
          type="range"
          min={0}
          max={Math.max(0, n - 1)}
          value={page}
          aria-label="Страница"
          onChange={(e) => goPage(Number(e.target.value))}
          style={{ ["--pct" as string]: `${pct}%` }}
        />
        <div className="cr-status">
          <span>{comic.authors}</span>
          <span>{counter}</span>
          <span>{zoom.s > 1 ? "двойное нажатие — уменьшить" : pagesLabel(n)}</span>
        </div>
      </footer>

      {panel && (
        <>
          <div className="cr-shade" onClick={() => setPanel(null)} />
          <div className={`cr-panel cr-panel-${panel}`} role="dialog" aria-label={panel === "pages" ? "Все страницы" : "Поддержать авторов"}>
            <div className="cr-panel-head">
              <b>{panel === "pages" ? "Страницы" : "Поддержать авторов"}</b>
              <button type="button" className="cr-x" aria-label="Закрыть" onClick={() => setPanel(null)}>
                <Icon d={I.close} />
              </button>
            </div>
            {panel === "pages" ? (
              <ul className="cr-thumbs">
                {comic.pages.map((p, i) => (
                  <li key={i}>
                    <button type="button" className={i === page || (screen?.kind === "pages" && screen.pages.includes(i)) ? "on" : undefined} onClick={() => goPage(i)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src(p, false)} alt="" loading="lazy" width={p.w} height={p.h} />
                      <span>{i === 0 ? "Обложка" : i + 1}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Support info={support} compact />
            )}
          </div>
        </>
      )}
    </div>
  );
}
