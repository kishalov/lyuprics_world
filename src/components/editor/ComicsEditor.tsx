"use client";

/* =====================================================================
   РЕДАКТОР КОМИКСОВ (вкладка «Комиксы» в /editor)
   Страницы — картинками или целым PDF: браузер сам уменьшит их и сохранит
   в WebP. Правки копятся в браузере; «Сохранить» (или Ctrl+S) сначала
   загружает новые страницы по одной, потом сохраняет комикс одним коммитом.
   Здесь же — реквизиты для доната («Поддержать авторов»).
   ===================================================================== */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { slugify, type Entry, type Section } from "@/data/encyclopedia-schema";
import {
  EMPTY_SUPPORT,
  comicProblems,
  fullTitle,
  normalizeSupport,
  pageUrl,
  pagesLabel,
  prettyCard,
  prettyPhone,
  type ComicDoc,
  type ComicPage,
  type SupportInfo,
} from "@/lib/comic-format";
import Support from "@/components/comics/Support";
import "@/components/comics/comics.css";
import { processFile, toBase64, type Processed } from "./comic-pages";
import type { Place } from "./Editor";

interface Item {
  key: string;
  doc: ComicDoc;
  /** как комикс выглядел при загрузке/последнем сохранении */
  saved: string;
  /** адрес файла на сервере; "" — ещё не сохранён */
  oldSlug: string;
  version: string;
}
/** Новые страницы этой сессии: готовые файлы и (после загрузки) их токены */
type Pending = Record<string, { p: Processed; tokens?: Record<string, string>; saved?: boolean }>;

export interface ComicsApi {
  save: () => Promise<void>;
}

const rand = () => Math.random().toString(36).slice(2, 8);
const snap = (d: ComicDoc) => JSON.stringify(d);
const plural = (n: number, f: [string, string, string]) => {
  const a = n % 10, b = n % 100;
  return f[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 1 : 2];
};
const swap = <T,>(arr: T[], i: number, j: number): T[] => {
  if (j < 0 || j >= arr.length) return arr;
  const a = arr.slice();
  [a[i], a[j]] = [a[j], a[i]];
  return a;
};
const move = <T,>(arr: T[], from: number, to: number): T[] => {
  const a = arr.slice();
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x);
  return a;
};
const autoSlug = (d: ComicDoc) => slugify([d.series || d.title, d.series && d.part ? String(d.part) : ""].join(" ")) || "komiks";
function uniqueSlug(base: string, taken: Set<string>) {
  let s = base;
  for (let i = 2; taken.has(s); i++) s = `${base}-${i}`;
  return s;
}

interface Props {
  active: boolean;
  mode: "local" | "github" | "off";
  imageBase: string;
  entries: Entry[];
  sections: Section[];
  places: Place[];
  say: (kind: "ok" | "err", text: string) => void;
  onDirty: (dirty: boolean) => void;
  onSaving: (saving: boolean) => void;
}

const ComicsEditor = forwardRef<ComicsApi, Props>(function ComicsEditor({ active, mode, imageBase, entries, sections, places, say, onDirty, onSaving }, ref) {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [loadError, setLoadError] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [cur, setCur] = useState("");
  /** «support» — открыты реквизиты для доната */
  const [view, setView] = useState<"comic" | "support">("comic");
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Pending>({});
  const [support, setSupport] = useState<{ info: SupportInfo; saved: string; version: string }>({ info: EMPTY_SUPPORT, saved: "", version: "" });
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [dragPage, setDragPage] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [fileOver, setFileOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const dirtyItems = items.filter((it) => !it.oldSlug || snap(it.doc) !== it.saved);
  const supportDirty = status === "ready" && JSON.stringify(support.info) !== support.saved;
  const dirty = dirtyItems.length > 0 || supportDirty;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => onSaving(saving), [saving, onSaving]);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await fetch("/api/editor/comics", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      const list = (j.comics as { doc: ComicDoc; version: string }[]).map((c) => ({ key: c.doc.slug, doc: c.doc, saved: snap(c.doc), oldSlug: c.doc.slug, version: c.version }));
      setItems(list);
      setCur((c) => (list.some((x) => x.key === c) ? c : list[0]?.key || ""));
      setSupport({ info: j.support.info, saved: JSON.stringify(j.support.info), version: j.support.version });
      setStatus("ready");
    } catch (e) {
      setLoadError((e as Error).message);
      setStatus("error");
    }
  }, []);
  useEffect(() => {
    if (active && status === "idle") load();
  }, [active, status, load]);

  const item = items.find((x) => x.key === cur);
  const doc = item?.doc;

  const patch = (key: string, p: Partial<ComicDoc>) =>
    setItems((list) =>
      list.map((x) => {
        if (x.key !== key) return x;
        const d = { ...x.doc, ...p };
        // адрес нового комикса следует за серией, номером и названием, пока его не меняли вручную
        if (fresh.has(key) && !("slug" in p)) d.slug = uniqueSlug(autoSlug(d), new Set(list.filter((y) => y.key !== key).map((y) => y.doc.slug)));
        return { ...x, doc: d };
      }),
    );
  const setSlug = (it: Item, raw: string) => {
    setFresh((f) => {
      const n = new Set(f);
      n.delete(it.key);
      return n;
    });
    patch(it.key, { slug: raw.toLowerCase().replace(/[^a-z0-9-]/g, "") });
  };

  const add = () => {
    const key = "new-" + rand();
    // новая часть той же серии — сразу со следующим номером и теми же авторами
    const last = doc;
    const d: ComicDoc = {
      slug: "",
      title: last?.series ? `Часть ${(last.part || 1) + 1}` : "",
      series: last?.series || "",
      part: last?.series ? (last.part || 1) + 1 : 0,
      lead: "",
      authors: last?.authors || "",
      characters: [],
      places: [],
      order: 0,
      askAfter: 3,
      pages: [],
    };
    d.slug = uniqueSlug(autoSlug(d), new Set(items.map((x) => x.doc.slug)));
    setItems((l) => [...l, { key, doc: d, saved: "", oldSlug: "", version: "" }]);
    setFresh((f) => new Set(f).add(key));
    setCur(key);
    setView("comic");
  };

  const remove = async (it: Item) => {
    if (!confirm(`Удалить комикс «${fullTitle(it.doc) || "без названия"}» вместе со всеми страницами?${it.oldSlug ? "\n\nОн сразу пропадёт с сайта." : ""}`)) return;
    if (it.oldSlug) {
      try {
        const res = await fetch("/api/editor/comics", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: it.oldSlug, version: it.version }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || res.statusText);
        say("ok", mode === "github" ? "Комикс удалён на GitHub. Сайт обновится через пару минут." : "Комикс удалён.");
      } catch (e) {
        return say("err", (e as Error).message);
      }
    }
    const rest = items.filter((x) => x.key !== it.key);
    setItems(rest);
    setCur(rest[0]?.key || "");
  };

  /* ---------- страницы ---------- */

  const addFiles = async (files: File[]) => {
    if (!doc || !item || busy) return;
    const list = files.slice().sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }));
    const added: ComicPage[] = [];
    const made: Pending = {};
    try {
      for (let k = 0; k < list.length; k++) {
        const f = list[k];
        const pre = list.length > 1 ? `Файл ${k + 1} из ${list.length}: ` : "";
        setBusy(`${pre}обрабатываю…`);
        const ready = await processFile(f, (done, total) => setBusy(`${pre}страница ${done} из ${total}…`));
        for (const p of ready) {
          const src = `${slugify(doc.slug) || "komiks"}-${rand()}`;
          made[src] = { p };
          added.push({ src, w: p.w, h: p.h, ...(p.hd ? { hd: true } : {}), ...(p.ext === "jpg" ? { ext: "jpg" as const } : {}) });
        }
      }
      setPending((m) => ({ ...m, ...made }));
      setItems((l) => l.map((x) => (x.key === item.key ? { ...x, doc: { ...x.doc, pages: [...x.doc.pages, ...added] } } : x)));
      say("ok", `Добавлено: ${pagesLabel(added.length)}. Не забудьте сохранить.`);
    } catch (e) {
      say("err", "Не получилось обработать файл: " + (e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const setPages = (pages: ComicPage[]) => doc && patch(cur, { pages });
  const dropPage = (i: number) => {
    if (!doc) return;
    if (!confirm(`Убрать страницу ${i + 1}?`)) return;
    setPages(doc.pages.filter((_, k) => k !== i));
  };
  const pageSrc = (p: ComicPage) => pending[p.src]?.p.preview || imageBase + pageUrl(p);

  /* ---------- сохранение ---------- */

  const upload = async (name: string, blob: Blob): Promise<string> => {
    const res = await fetch("/api/editor/comics/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, base64: await toBase64(blob) }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || res.statusText);
    return j.token;
  };

  const save = async () => {
    if (saving || !dirty) return;
    const all = items.map((x) => x.doc);
    const errs = dirtyItems.flatMap((it) => comicProblems(it.doc, all));
    setProblems(errs);
    if (errs.length) return say("err", "Не сохранено: поправьте отмеченное вверху.");
    setSaving(true);
    let done = 0;
    try {
      for (const it of dirtyItems) {
        const d = it.doc;
        // 1. новые страницы — по одной
        const todo = d.pages.filter((p) => pending[p.src] && !pending[p.src].saved);
        const uploads: { name: string; token: string }[] = [];
        for (let k = 0; k < todo.length; k++) {
          const p = todo[k];
          const entry = pending[p.src];
          const tokens = { ...(entry.tokens || {}) };
          const ext = entry.p.ext;
          const files: [string, Blob | undefined][] = [
            [`${p.src}.${ext}`, entry.p.normal],
            [`${p.src}@2x.${ext}`, entry.p.big],
          ];
          for (const [name, blob] of files) {
            if (!blob) continue;
            if (!tokens[name]) {
              setBusy(`Загружаю страницы «${fullTitle(d)}»: ${k + 1} из ${todo.length}…`);
              tokens[name] = await upload(name, blob);
            }
            uploads.push({ name, token: tokens[name] });
          }
          // запоминаем, чтобы при повторной попытке не грузить заново
          pending[p.src] = { ...entry, tokens };
        }
        // 2. сам комикс — одним коммитом
        setBusy(`Сохраняю «${fullTitle(d)}»…`);
        const res = await fetch("/api/editor/comics", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ doc: d, oldSlug: it.oldSlug, version: it.version, uploads }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(`«${fullTitle(d)}»: ${j.error || res.statusText}`);
        for (const p of todo) pending[p.src] = { ...pending[p.src], saved: true };
        setPending((m) => ({ ...m }));
        setItems((list) => list.map((x) => (x.key === it.key ? { ...x, saved: snap(x.doc), oldSlug: d.slug, version: j.version } : x)));
        setFresh((f) => {
          const n = new Set(f);
          n.delete(it.key);
          return n;
        });
        done++;
      }
      if (supportDirty) {
        setBusy("Сохраняю реквизиты…");
        const res = await fetch("/api/editor/support", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ info: support.info, version: support.version }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || res.statusText);
        setSupport((s) => ({ ...s, saved: JSON.stringify(s.info), version: j.version }));
      }
      // после сохранения новые страницы уже лежат там же, где старые
      say("ok", mode === "github" ? "Сохранено на GitHub. Сайт обновится через пару минут." : "Сохранено в файлы проекта.");
    } catch (e) {
      say("err", (done ? `Часть сохранена (${done}), но дальше ошибка:\n` : "") + (e as Error).message);
    } finally {
      setSaving(false);
      setBusy("");
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useImperativeHandle(ref, () => ({ save: () => saveRef.current() }), []);

  /* ---------- экран ---------- */

  if (!active) return null;
  if (status !== "ready") {
    return (
      <div className="ed-body ed-body-one">
        <div className="ed-empty">
          {status === "error" ? (
            <>
              <p>Не получилось загрузить комиксы.</p>
              <p className="ed-hint">{loadError}</p>
              <button className="ed-btn" onClick={load}>
                Попробовать ещё раз
              </button>
            </>
          ) : (
            "Загружаю комиксы…"
          )}
        </div>
      </div>
    );
  }

  const heroes = entries.filter((e) => doc?.characters.includes(e.id));
  const spots = places.filter((p) => doc?.places.includes(p.id));
  const s = support.info;
  const setS = (p: Partial<SupportInfo>) => setSupport((x) => ({ ...x, info: { ...x.info, ...p } }));

  return (
    <div className="ed-body">
      <aside className="ed-side">
        <div className="ed-side-title">Комиксы</div>
        <ul>
          {items.map((it, i) => {
            const changed = !it.oldSlug || snap(it.doc) !== it.saved;
            return (
              <li key={it.key} className={view === "comic" && it.key === cur ? "on" : ""} style={{ ["--sec-bg" as string]: "#fdf3c8" }}>
                <button
                  className="ed-sec ed-story-btn"
                  onClick={() => {
                    setCur(it.key);
                    setView("comic");
                  }}
                >
                  <span>
                    {changed && <i className="ed-dot" title="Есть несохранённые правки" />}
                    {fullTitle(it.doc) || "Без названия"}
                  </span>
                  <small>{pagesLabel(it.doc.pages.length)}</small>
                </button>
                <span className="ed-arrows">
                  <button aria-label="Выше" disabled={i === 0} onClick={() => setItems((l) => renumber(swap(l, i, i - 1)))}>
                    ▲
                  </button>
                  <button aria-label="Ниже" disabled={i === items.length - 1} onClick={() => setItems((l) => renumber(swap(l, i, i + 1)))}>
                    ▼
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        <button className="ed-btn add" onClick={add}>
          + Новый комикс
        </button>
        <button className={"ed-btn add ed-support-btn" + (view === "support" ? " on" : "")} onClick={() => setView("support")}>
          ♥ Реквизиты для доната{supportDirty && <i className="ed-dot" />}
        </button>
      </aside>

      <main className="ed-main">
        {problems.length > 0 && (
          <div className="ed-problems">
            <b>Перед сохранением поправьте:</b>
            <ul>
              {problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        {busy && <div className="ed-busy">{busy}</div>}

        {view === "support" ? (
          <section className="ed-card-box">
            <h2 className="ed-box-title">Поддержать авторов</h2>
            <p className="ed-hint ed-tight">
              Комиксы бесплатные. В середине комикса и в конце читателю предложат перевести любую сумму — сюда. Деньги приходят напрямую, сайт их не видит.
              Если ничего не заполнить, блок «Поддержать» не появится.
            </p>
            <label className="ed-field">
              <span>Обращение к читателю</span>
              <textarea rows={3} value={s.text} onChange={(e) => setS({ text: e.target.value })} />
            </label>
            <div className="ed-grid2">
              <label className="ed-field">
                <span>Телефон для перевода по СБП</span>
                <input value={s.phone} inputMode="tel" placeholder="+7 900 123-45-67" onChange={(e) => setS({ phone: e.target.value })} />
                {s.phone && <small>Читатель увидит: {prettyPhone(s.phone)}</small>}
              </label>
              <label className="ed-field">
                <span>Банк</span>
                <input value={s.bank} placeholder="Например, Т-Банк или Сбер" onChange={(e) => setS({ bank: e.target.value })} />
              </label>
            </div>
            <div className="ed-grid2">
              <label className="ed-field">
                <span>Номер карты</span>
                <input value={s.card} inputMode="numeric" placeholder="можно оставить пустым" onChange={(e) => setS({ card: e.target.value })} />
                {s.card && <small>Читатель увидит: {prettyCard(s.card)}</small>}
              </label>
              <label className="ed-field">
                <span>Получатель</span>
                <input value={s.recipient} placeholder="Имя и первая буква фамилии — как покажет банк" onChange={(e) => setS({ recipient: e.target.value })} />
              </label>
            </div>
            <label className="ed-field">
              <span>Ссылка на перевод (необязательно)</span>
              <input value={s.link} placeholder="https://… — например, ссылка на сбор из приложения банка" onChange={(e) => setS({ link: e.target.value.trim() })} />
              {s.link && !/^https:\/\/\S+$/.test(s.link) && <small className="ed-warn">Ссылка должна начинаться с https://</small>}
            </label>
            <div className="ed-grid2">
              <label className="ed-field">
                <span>Минимальная сумма, ₽</span>
                <input type="number" min={0} step={10} value={s.min || ""} placeholder="не указывать" onChange={(e) => setS({ min: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <label className="ed-field">
                <span>Подсказки сумм, ₽ (через запятую)</span>
                <input
                  value={s.amounts.join(", ")}
                  placeholder="100, 300, 500"
                  onChange={(e) =>
                    setS({
                      amounts: e.target.value
                        .split(/[,; ]+/)
                        .map((x) => Math.round(Number(x)))
                        .filter((x) => x > 0)
                        .slice(0, 6),
                    })
                  }
                />
              </label>
            </div>
            <p className="ed-hint ed-tight">
              Номер телефона и карты будет виден всем читателям. Лучше завести для донатов отдельную карту, а не основную: банки иногда задают вопросы, когда
              приходит много переводов от разных людей.
            </p>
            <div className="ed-field">
              <span>Как увидит читатель</span>
              <div className="ed-sup-preview">
                {s.phone || s.card || s.link ? (
                  <Support info={normalizeSupport(s)} onContinue={() => {}} />
                ) : (
                  <p className="ed-hint">Заполните телефон, карту или ссылку — и здесь появится блок «Поддержать авторов».</p>
                )}
              </div>
            </div>
          </section>
        ) : !item || !doc ? (
          <div className="ed-empty">Комиксов пока нет. Добавьте первый слева.</div>
        ) : (
          <>
            <section className="ed-card-box">
              <div className="ed-grid2">
                <label className="ed-field">
                  <span>Серия</span>
                  <input value={doc.series} placeholder="Например, Репа памяти" onChange={(e) => patch(item.key, { series: e.target.value })} />
                </label>
                <div className="ed-row ed-part">
                  <label className="ed-field ed-grow">
                    <span>Название части</span>
                    <input value={doc.title} placeholder="Часть 1" onChange={(e) => patch(item.key, { title: e.target.value })} autoFocus={!doc.title} />
                  </label>
                  <label className="ed-field ed-num">
                    <span>№</span>
                    <input type="number" min={0} value={doc.part || ""} onChange={(e) => patch(item.key, { part: Math.max(0, Number(e.target.value) || 0) })} />
                  </label>
                </div>
              </div>
              <p className="ed-hint ed-tight">
                Части с одинаковой серией идут вместе, по номеру. В конце части будет кнопка «Читать дальше» на следующую. Без серии — просто отдельный комикс.
              </p>
              <label className="ed-field">
                <span>Пара слов о комиксе</span>
                <textarea rows={2} value={doc.lead} placeholder="Видно в списке комиксов и в превью ссылки" onChange={(e) => patch(item.key, { lead: e.target.value })} />
              </label>
              <div className="ed-grid2">
                <label className="ed-field">
                  <span>Авторы</span>
                  <input value={doc.authors} placeholder="Имя Фамилия, Имя Фамилия" onChange={(e) => patch(item.key, { authors: e.target.value })} />
                </label>
                <label className="ed-field">
                  <span>Адрес</span>
                  <div className="ed-prefix">
                    <i>/comics/</i>
                    <input value={doc.slug} onChange={(e) => setSlug(item, e.target.value)} spellCheck={false} />
                  </div>
                  {item.oldSlug && item.oldSlug !== doc.slug && <small className="ed-warn">Старая ссылка /comics/{item.oldSlug} перестанет работать.</small>}
                </label>
              </div>

              <div className="ed-grid2">
                <div className="ed-field">
                  <span>Герои</span>
                  <div className="ed-where">
                    {heroes.map((e) => (
                      <span key={e.id} className="ed-where-chip">
                        {e.name}
                        <button aria-label="Убрать" onClick={() => patch(item.key, { characters: doc.characters.filter((x) => x !== e.id) })}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <select value="" onChange={(e) => e.target.value && patch(item.key, { characters: [...doc.characters, e.target.value] })}>
                    <option value="">+ добавить карточку из энциклопедии</option>
                    {sections.map((sec) => {
                      const list = entries.filter((e) => e.section === sec.id && !doc.characters.includes(e.id));
                      return list.length ? (
                        <optgroup key={sec.id} label={sec.name}>
                          {list.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                            </option>
                          ))}
                        </optgroup>
                      ) : null;
                    })}
                  </select>
                </div>
                <div className="ed-field">
                  <span>Места</span>
                  <div className="ed-where">
                    {spots.map((p) => (
                      <span key={p.id} className="ed-where-chip">
                        {p.short}
                        <button aria-label="Убрать" onClick={() => patch(item.key, { places: doc.places.filter((x) => x !== p.id) })}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <select value="" onChange={(e) => e.target.value && patch(item.key, { places: [...doc.places, e.target.value] })}>
                    <option value="">+ добавить место с карты</option>
                    {places
                      .filter((p) => !doc.places.includes(p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <p className="ed-hint ed-tight">Герои и места появятся в конце комикса как ссылки на энциклопедию и карту.</p>

              <label className="ed-field ed-ask">
                <span>Предложить поддержать авторов после страницы</span>
                <input type="number" min={0} max={doc.pages.length} value={doc.askAfter} onChange={(e) => patch(item.key, { askAfter: Math.max(0, Number(e.target.value) || 0) })} />
                <small>
                  0 — только в конце. Это не замок: читатель может сразу листать дальше. Тот, кто нажал «Я поддержал(а)», 2 месяца не увидит напоминание.
                </small>
              </label>

              <div className="ed-row">
                {item.oldSlug ? (
                  <a className="ed-link" href={`/comics/${item.oldSlug}`} target="_blank" rel="noreferrer">
                    Открыть в читалке ↗
                  </a>
                ) : (
                  <span className="ed-hint">Появится на сайте после сохранения.</span>
                )}
                <span className="ed-spacer" />
                <button className="ed-btn danger" onClick={() => remove(item)}>
                  Удалить комикс
                </button>
              </div>
            </section>

            {/* ---------- страницы ---------- */}
            <div className="ed-row ed-entries-head">
              <h2>
                Страницы <small>{pagesLabel(doc.pages.length)}</small>
              </h2>
              <span className="ed-spacer" />
              <button className="ed-btn primary" disabled={!!busy} onClick={() => fileInput.current?.click()}>
                + Добавить страницы…
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*,application/pdf,.pdf"
                multiple
                hidden
                onChange={(e) => {
                  const f = Array.from(e.target.files || []);
                  e.target.value = "";
                  if (f.length) addFiles(f);
                }}
              />
            </div>
            <p className="ed-hint ed-tight">
              Картинки (PNG, JPG) или PDF целиком — каждая страница PDF станет страницей комикса. Лучше в полном размере: сайт сам уменьшит их. Первая страница —
              обложка. Порядок меняется перетаскиванием или стрелками.
            </p>

            <ul
              className={"ed-pages" + (fileOver ? " over" : "")}
              onDragOver={(e) => {
                if (dragPage !== null || !e.dataTransfer.types.includes("Files")) return;
                e.preventDefault();
                setFileOver(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setFileOver(false);
              }}
              onDrop={(e) => {
                if (dragPage !== null) return;
                e.preventDefault();
                setFileOver(false);
                const f = Array.from(e.dataTransfer.files);
                if (f.length) addFiles(f);
              }}
            >
              {doc.pages.map((p, i) => (
                <li
                  key={p.src}
                  className={(dragPage === i ? "dragging" : "") + (dropAt === i && dragPage !== null && dragPage !== i ? " drop" : "")}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(i));
                    setDragPage(i);
                  }}
                  onDragOver={(e) => {
                    if (dragPage === null) return;
                    e.preventDefault();
                    setDropAt(i);
                  }}
                  onDrop={(e) => {
                    if (dragPage === null) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragPage !== i) setPages(move(doc.pages, dragPage, i));
                    setDragPage(null);
                    setDropAt(null);
                  }}
                  onDragEnd={() => {
                    setDragPage(null);
                    setDropAt(null);
                  }}
                >
                  <span className="ed-page-pic">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={pageSrc(p)} alt="" loading="lazy" width={p.w} height={p.h} draggable={false} />
                    {pending[p.src] && !pending[p.src].saved && <i className="ed-page-new">новая</i>}
                  </span>
                  <span className="ed-page-bar">
                    <button aria-label="Раньше" disabled={i === 0} onClick={() => setPages(swap(doc.pages, i, i - 1))}>
                      ◀
                    </button>
                    <b>{i === 0 ? "Обложка" : i + 1}</b>
                    <button aria-label="Позже" disabled={i === doc.pages.length - 1} onClick={() => setPages(swap(doc.pages, i, i + 1))}>
                      ▶
                    </button>
                    <button className="ed-page-x" aria-label={`Убрать страницу ${i + 1}`} onClick={() => dropPage(i)}>
                      ×
                    </button>
                  </span>
                  {doc.askAfter > 0 && i === doc.askAfter - 1 && i < doc.pages.length - 1 && <span className="ed-page-ask">♥ здесь — «поддержать»</span>}
                </li>
              ))}
              <li className="ed-page-add">
                <button disabled={!!busy} onClick={() => fileInput.current?.click()}>
                  <b>+</b>
                  <span>{busy ? busy : fileOver ? "Отпустите файлы" : "Добавить страницы или перетащить сюда картинки или PDF"}</span>
                </button>
              </li>
            </ul>
          </>
        )}
      </main>
    </div>
  );
});

/** Порядок комиксов — как в списке слева */
function renumber(list: Item[]): Item[] {
  return list.map((x, i) => (x.doc.order === i + 1 ? x : { ...x, doc: { ...x.doc, order: i + 1 } }));
}

export default ComicsEditor;
