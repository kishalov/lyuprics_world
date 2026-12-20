"use client";

/* =====================================================================
   РЕДАКТОР РАССКАЗОВ (вкладка «Рассказы» в /editor)
   Правки копятся в браузере; «Сохранить» (или Ctrl+S) отправляет каждый
   изменённый рассказ отдельно: в файл content/stories/<адрес>.md
   (npm run dev) или коммитом на GitHub.
   ===================================================================== */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { parseInline, slugify, type Entry, type Refs, type Section } from "@/data/encyclopedia-schema";
import { countWords, splitIntoChapters, storyProblems, type StoryDoc } from "@/lib/story-format";
import { shrinkImage, toBase64 } from "./image-utils";
import LinkText from "./LinkText";
import type { Place } from "./Editor";

/** Глава в редакторе: текст целиком, каждая строка — абзац */
type EdChapter = { title: string; text: string };
type EdDoc = Omit<StoryDoc, "chapters"> & { chapters: EdChapter[] };
interface Item {
  key: string;
  doc: EdDoc;
  /** как рассказ выглядел при загрузке/последнем сохранении */
  saved: string;
  /** адрес файла на сервере; "" — ещё не сохранён */
  oldSlug: string;
  version: string;
}
type Cover = { base64?: string; url: string };

export interface StoriesApi {
  save: () => Promise<void>;
}

const MAX_BODY = 4_200_000;
const rand = () => Math.random().toString(36).slice(2, 6);
const paras = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

const toEd = (d: StoryDoc): EdDoc => ({ ...d, chapters: d.chapters.map((c) => ({ title: c.title, text: c.paras.join("\n\n") })) });
const fromEd = (d: EdDoc): StoryDoc => ({
  ...d,
  title: d.title.trim(),
  lead: d.lead.trim(),
  chapters: d.chapters.map((c) => ({ title: c.title.trim(), paras: paras(c.text) })).filter((c) => c.title || c.paras.length),
});
const snap = (d: EdDoc) => JSON.stringify(fromEd(d));
const wordsOf = (d: EdDoc) => d.chapters.reduce((n, c) => n + countWords(c.text), 0);
const plural = (n: number, f: [string, string, string]) => {
  const a = n % 10, b = n % 100;
  return f[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 1 : 2];
};

function uniqueSlug(title: string, taken: Set<string>) {
  const base = slugify(title) || "rasskaz";
  let s = base;
  for (let i = 2; taken.has(s); i++) s = `${base}-${i}`;
  return s;
}

function swap<T>(arr: T[], i: number, j: number): T[] {
  if (j < 0 || j >= arr.length) return arr;
  const a = arr.slice();
  [a[i], a[j]] = [a[j], a[i]];
  return a;
}

interface Props {
  active: boolean;
  mode: "local" | "github" | "off";
  imageBase: string;
  entries: Entry[];
  sections: Section[];
  places: Place[];
  /** цели ссылок: карточки, разделы, места карты, страницы */
  refs: Refs;
  say: (kind: "ok" | "err", text: string) => void;
  onDirty: (dirty: boolean) => void;
  onSaving: (saving: boolean) => void;
}

const StoriesEditor = forwardRef<StoriesApi, Props>(function StoriesEditor(
  { active, mode, imageBase, entries, sections, places, refs, say, onDirty, onSaving },
  ref,
) {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [loadError, setLoadError] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [cur, setCur] = useState("");
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [covers, setCovers] = useState<Record<string, Cover>>({});
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);

  const dirtyItems = items.filter((it) => !it.oldSlug || snap(it.doc) !== it.saved);
  const dirty = dirtyItems.length > 0;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => onSaving(saving), [saving, onSaving]);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await fetch("/api/editor/stories", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      const list = (j.stories as { doc: StoryDoc; version: string }[]).map((s) => {
        const doc = toEd(s.doc);
        return { key: s.doc.slug, doc, saved: snap(doc), oldSlug: s.doc.slug, version: s.version };
      });
      setItems(list);
      setCur((c) => (list.some((x) => x.key === c) ? c : list[0]?.key || ""));
      setStatus("ready");
    } catch (e) {
      setLoadError((e as Error).message);
      setStatus("error");
    }
  }, []);
  // рассказы загружаем, когда вкладку открыли в первый раз
  useEffect(() => {
    if (active && status === "idle") load();
  }, [active, status, load]);

  const item = items.find((x) => x.key === cur);
  const doc = item?.doc;

  const patch = (key: string, p: Partial<EdDoc>) =>
    setItems((list) => list.map((x) => (x.key === key ? { ...x, doc: { ...x.doc, ...p } } : x)));

  const rename = (it: Item, title: string) => {
    const p: Partial<EdDoc> = { title };
    if (fresh.has(it.key)) p.slug = uniqueSlug(title, new Set(items.filter((x) => x.key !== it.key).map((x) => x.doc.slug)));
    patch(it.key, p);
  };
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
    const slug = uniqueSlug("novyy-rasskaz", new Set(items.map((x) => x.doc.slug)));
    const d: EdDoc = { slug, title: "", lead: "", characters: [], places: [], order: 0, chapters: [{ title: "Глава 1", text: "" }] };
    setItems((l) => [...l, { key, doc: d, saved: "", oldSlug: "", version: "" }]);
    setFresh((f) => new Set(f).add(key));
    setCur(key);
  };

  const remove = async (it: Item) => {
    if (!confirm(`Удалить рассказ «${it.doc.title || "без названия"}»?${it.oldSlug ? "\n\nОн сразу пропадёт с сайта." : ""}`)) return;
    if (it.oldSlug) {
      try {
        const res = await fetch("/api/editor/stories", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: it.oldSlug, version: it.version }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || res.statusText);
        say("ok", mode === "github" ? "Рассказ удалён на GitHub. Сайт обновится через пару минут." : "Рассказ удалён.");
      } catch (e) {
        return say("err", (e as Error).message);
      }
    }
    const rest = items.filter((x) => x.key !== it.key);
    setItems(rest);
    setCur(rest[0]?.key || "");
  };

  /* ---------- главы ---------- */

  const setChapter = (i: number, p: Partial<EdChapter>) =>
    doc && patch(cur, { chapters: doc.chapters.map((c, k) => (k === i ? { ...c, ...p } : c)) });
  const addChapter = () => doc && patch(cur, { chapters: [...doc.chapters, { title: `Глава ${doc.chapters.length + 1}`, text: "" }] });
  const dropChapter = (i: number) => {
    if (!doc) return;
    const c = doc.chapters[i];
    if (c.text.trim() && !confirm(`Удалить главу «${c.title || i + 1}» вместе с текстом?`)) return;
    patch(cur, { chapters: doc.chapters.filter((_, k) => k !== i) });
  };
  const moveChapter = (i: number, dir: number) => doc && patch(cur, { chapters: swap(doc.chapters, i, i + dir) });

  const applyPaste = (replace: boolean) => {
    if (!doc || paste === null) return;
    const ch = splitIntoChapters(paste).map((c) => ({ title: c.title, text: c.paras.join("\n\n") }));
    if (!ch.length) return say("err", "Текста не нашлось.");
    const empty = doc.chapters.every((c) => !c.text.trim());
    patch(cur, { chapters: replace || empty ? ch : [...doc.chapters, ...ch] });
    setPaste(null);
    say("ok", `Готово: ${ch.length} ${plural(ch.length, ["глава", "главы", "глав"])}. Проверьте и сохраните.`);
  };

  /* ---------- обложка ---------- */

  const setCover = async (file: File) => {
    if (!doc) return;
    if (!file.type.startsWith("image/")) return say("err", "Это не картинка.");
    try {
      const { blob, ext } = await shrinkImage(file);
      const name = `${slugify(doc.slug) || "oblozhka"}-${rand()}.${ext}`;
      const base64 = await toBase64(blob);
      setCovers((c) => ({ ...c, [name]: { base64, url: URL.createObjectURL(blob) } }));
      patch(cur, { cover: `/story-covers/${name}` });
    } catch (e) {
      say("err", "Не получилось загрузить картинку: " + (e as Error).message);
    }
  };
  const coverSrc = (cover?: string) => {
    if (!cover) return undefined;
    const own = cover.startsWith("/story-covers/") ? covers[cover.slice(14)] : undefined;
    return own?.url || imageBase + cover;
  };

  /* ---------- сохранение ---------- */

  const save = async () => {
    if (saving || !dirty) return;
    const all = items.map((x) => fromEd(x.doc));
    const errs = dirtyItems.flatMap((it) => {
      const d = fromEd(it.doc);
      const broken = d.chapters.flatMap((c) =>
        c.paras.flatMap((p) => parseInline(p).flatMap((x) => (x.t === "link" && !refs[x.ref] ? [`«${d.title || d.slug}»: ссылка «${x.label || x.ref}» ведёт в никуда`] : []))),
      );
      return [...storyProblems(d, all), ...broken];
    });
    setProblems(errs);
    if (errs.length) return say("err", "Не сохранено: поправьте отмеченное вверху.");
    setSaving(true);
    let done = 0;
    try {
      for (const it of dirtyItems) {
        const d = fromEd(it.doc);
        const own = d.cover?.startsWith("/story-covers/") ? d.cover.slice(14) : "";
        const c = own ? covers[own] : undefined;
        const body = JSON.stringify({ doc: d, oldSlug: it.oldSlug, version: it.version, cover: c?.base64 ? { name: own, base64: c.base64 } : undefined });
        if (body.length > MAX_BODY) throw new Error(`«${d.title}» слишком большой для одного сохранения.`);
        const res = await fetch("/api/editor/stories", { method: "PUT", headers: { "Content-Type": "application/json" }, body });
        const j = await res.json();
        if (!res.ok) throw new Error(`«${d.title}»: ${j.error || res.statusText}`);
        if (own && c?.base64) setCovers((m) => ({ ...m, [own]: { url: c.url } }));
        setItems((list) => list.map((x) => (x.key === it.key ? { ...x, saved: snap(x.doc), oldSlug: d.slug, version: j.version } : x)));
        setFresh((f) => {
          const n = new Set(f);
          n.delete(it.key);
          return n;
        });
        done++;
      }
      say(
        "ok",
        mode === "github"
          ? `Сохранено на GitHub (${done} ${plural(done, ["рассказ", "рассказа", "рассказов"])}). Сайт обновится через пару минут.`
          : "Сохранено в файлы проекта.",
      );
    } catch (e) {
      say("err", (done ? `Часть сохранена (${done}), но дальше ошибка:\n` : "") + (e as Error).message);
    } finally {
      setSaving(false);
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
              <p>Не получилось загрузить рассказы.</p>
              <p className="ed-hint">{loadError}</p>
              <button className="ed-btn" onClick={load}>
                Попробовать ещё раз
              </button>
            </>
          ) : (
            "Загружаю рассказы…"
          )}
        </div>
      </div>
    );
  }

  const heroes = entries.filter((e) => doc?.characters.includes(e.id));
  const spots = places.filter((p) => doc?.places.includes(p.id));
  const withImages = entries.filter((e) => e.image);
  const words = doc ? wordsOf(doc) : 0;

  return (
    <div className="ed-body">
      <aside className="ed-side">
        <div className="ed-side-title">Рассказы</div>
        <ul>
          {items.map((it, i) => {
            const w = wordsOf(it.doc);
            const changed = !it.oldSlug || snap(it.doc) !== it.saved;
            return (
              <li key={it.key} className={it.key === cur ? "on" : ""} style={{ ["--sec-bg" as string]: "#fdf3c8" }}>
                <button className="ed-sec ed-story-btn" onClick={() => setCur(it.key)}>
                  <span>
                    {changed && <i className="ed-dot" title="Есть несохранённые правки" />}
                    {it.doc.title || "Без названия"}
                  </span>
                  <small>
                    {it.doc.chapters.length} гл. · {Math.max(1, Math.round(w / 170))} мин
                  </small>
                </button>
                <span className="ed-arrows">
                  <button
                    aria-label="Выше"
                    disabled={i === 0}
                    onClick={() => setItems((l) => renumber(swap(l, i, i - 1)))}
                  >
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
          + Новый рассказ
        </button>
        {items.length > 1 && <p className="ed-hint ed-side-note">Стрелки меняют порядок рассказов в библиотеке.</p>}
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

        {!item || !doc ? (
          <div className="ed-empty">Рассказов пока нет. Добавьте первый слева.</div>
        ) : (
          <>
            <section className="ed-card-box">
              <label className="ed-field">
                <span>Название</span>
                <input className="big" value={doc.title} placeholder="Например, Шёпот и вечный рогалик" onChange={(e) => rename(item, e.target.value)} autoFocus={!doc.title} />
              </label>
              <label className="ed-field">
                <span>Пара слов о рассказе</span>
                <textarea rows={2} value={doc.lead} placeholder="Видно в библиотеке и на обложке" onChange={(e) => patch(item.key, { lead: e.target.value })} />
              </label>
              <label className="ed-field">
                <span>Адрес</span>
                <div className="ed-prefix">
                  <i>/stories/</i>
                  <input value={doc.slug} onChange={(e) => setSlug(item, e.target.value)} spellCheck={false} />
                </div>
                {item.oldSlug && item.oldSlug !== doc.slug && <small className="ed-warn">Старая ссылка /stories/{item.oldSlug} перестанет работать.</small>}
              </label>

              <div className="ed-story-cover">
                <div
                  className="ed-cover-pic"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files[0];
                    if (f) setCover(f);
                  }}
                >
                  {doc.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={coverSrc(doc.cover)} alt="" />
                  ) : (
                    <span>Обложки нет — перетащите картинку сюда</span>
                  )}
                </div>
                <div className="ed-field ed-grow">
                  <span>Обложка</span>
                  <div className="ed-row">
                    <label className="ed-btn">
                      Загрузить…
                      <input
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setCover(f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {doc.cover && (
                      <button className="ed-btn ghost" onClick={() => patch(item.key, { cover: undefined })}>
                        Убрать
                      </button>
                    )}
                  </div>
                  {withImages.length > 0 && (
                    <select
                      value={doc.cover?.startsWith("/encyclopedia/") ? doc.cover : ""}
                      onChange={(e) => e.target.value && patch(item.key, { cover: e.target.value })}
                    >
                      <option value="">…или взять картинку из энциклопедии</option>
                      {withImages.map((e) => (
                        <option key={e.id} value={e.image}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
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
                  <select
                    value=""
                    onChange={(e) => e.target.value && patch(item.key, { characters: [...doc.characters, e.target.value] })}
                  >
                    <option value="">+ добавить карточку из энциклопедии</option>
                    {sections.map((s) => {
                      const list = entries.filter((e) => e.section === s.id && !doc.characters.includes(e.id));
                      return list.length ? (
                        <optgroup key={s.id} label={s.name}>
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
              <p className="ed-hint ed-tight">Герои и места появятся в конце рассказа как ссылки на энциклопедию и карту.</p>

              <div className="ed-row">
                {item.oldSlug ? (
                  <a className="ed-link" href={`/stories/${item.oldSlug}`} target="_blank" rel="noreferrer">
                    Открыть в читалке ↗
                  </a>
                ) : (
                  <span className="ed-hint">Появится на сайте после сохранения.</span>
                )}
                <span className="ed-spacer" />
                <button className="ed-btn danger" onClick={() => remove(item)}>
                  Удалить рассказ
                </button>
              </div>
            </section>

            {/* ---------- текст ---------- */}
            <div className="ed-row ed-entries-head">
              <h2>
                Текст{" "}
                <small>
                  {doc.chapters.length} {plural(doc.chapters.length, ["глава", "главы", "глав"])} · {words.toLocaleString("ru")}{" "}
                  {plural(words, ["слово", "слова", "слов"])}
                </small>
              </h2>
              <span className="ed-spacer" />
              <button className="ed-btn" onClick={() => setPaste("")}>
                Вставить весь текст…
              </button>
            </div>
            <p className="ed-hint ed-tight">Каждая строка — отдельный абзац. Чтобы сделать ссылку на героя, место или раздел, выделите слова и нажмите «Ссылка» (или Ctrl+K).</p>

            {doc.chapters.map((c, i) => (
              <section key={i} className="ed-card-box ed-chapter">
                <div className="ed-row">
                  <label className="ed-field ed-grow">
                    <span>Глава {i + 1}</span>
                    <input value={c.title} placeholder="Название главы (можно оставить пустым)" onChange={(e) => setChapter(i, { title: e.target.value })} />
                  </label>
                  <span className="ed-arrows ed-chapter-tools">
                    <button aria-label="Выше" disabled={i === 0} onClick={() => moveChapter(i, -1)}>
                      ▲
                    </button>
                    <button aria-label="Ниже" disabled={i === doc.chapters.length - 1} onClick={() => moveChapter(i, 1)}>
                      ▼
                    </button>
                  </span>
                  <button className="ed-btn danger" onClick={() => dropChapter(i)}>
                    Удалить
                  </button>
                </div>
                <LinkText
                  label="Текст"
                  className="ed-story-field"
                  value={c.text}
                  refs={refs}
                  placeholder="Текст главы…"
                  minHeight={160}
                  onChange={(text) => setChapter(i, { text })}
                />
                <small className="ed-hint">
                  {paras(c.text).length} {plural(paras(c.text).length, ["абзац", "абзаца", "абзацев"])} · {countWords(c.text)} {plural(countWords(c.text), ["слово", "слова", "слов"])}
                </small>
              </section>
            ))}
            <button className="ed-btn add" onClick={addChapter}>
              + Глава
            </button>
          </>
        )}
      </main>

      {paste !== null && doc && (
        <div className="ed-overlay" onClick={(e) => e.target === e.currentTarget && setPaste(null)}>
          <div className="ed-dialog ed-paste">
            <div className="ed-form">
              <button className="x" aria-label="Закрыть" onClick={() => setPaste(null)}>
                ×
              </button>
              <h2 className="ed-paste-title">Вставить текст</h2>
              <p className="ed-hint">
                Скопируйте рассказ из заметок, Word или Google Docs. Строки «Глава 1», «Глава вторая», «Пролог», «Эпилог» или «## Название» станут
                началом новой главы.
              </p>
              <textarea autoFocus className="ed-story-text" rows={16} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Глава 1&#10;&#10;Жил-был…" />
              <PasteSummary text={paste} />
              <div className="ed-row">
                <span className="ed-spacer" />
                {doc.chapters.some((c) => c.text.trim()) && (
                  <button className="ed-btn" onClick={() => applyPaste(false)} disabled={!paste.trim()}>
                    Добавить в конец
                  </button>
                )}
                <button className="ed-btn primary" onClick={() => applyPaste(true)} disabled={!paste.trim()}>
                  {doc.chapters.some((c) => c.text.trim()) ? "Заменить весь текст" : "Готово"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

/** Порядок рассказов — как в списке слева */
function renumber(list: Item[]): Item[] {
  return list.map((x, i) => (x.doc.order === i + 1 ? x : { ...x, doc: { ...x.doc, order: i + 1 } }));
}

function PasteSummary({ text }: { text: string }) {
  if (!text.trim()) return null;
  const ch = splitIntoChapters(text);
  return (
    <p className="ed-hint ed-tight">
      Получится: {ch.length} {plural(ch.length, ["глава", "главы", "глав"])}
      {ch.some((c) => c.title) && ` — ${ch.map((c) => c.title || "без названия").slice(0, 6).join(", ")}${ch.length > 6 ? "…" : ""}`}
    </p>
  );
}

export default StoriesEditor;
