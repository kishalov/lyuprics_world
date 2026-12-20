"use client";

/* =====================================================================
   РЕДАКТОР ЭНЦИКЛОПЕДИИ (/editor)
   Все правки сначала копятся в браузере, кнопка «Сохранить» (или Ctrl+S)
   отправляет их разом: в файлы проекта (npm run dev) или коммитом на GitHub.
   ===================================================================== */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_WHERE_LABEL,
  ICONS,
  PALETTE,
  buildRefs,
  entryImages,
  firstParagraph,
  linkProblems,
  mentions,
  parseWhere,
  plural,
  refKey,
  renameLinks,
  secStyle,
  slugify,
  splitRef,
  unlink,
  validateData,
  type RefKey,
  type Refs,
  type ColorKey,
  type EncyclopediaData,
  type Entry,
  type GalleryImage,
  type IconKey,
  type Section,
} from "@/data/encyclopedia-schema";
import { Logo, SectionIcon } from "@/components/site/Icons";
import RichText from "@/components/encyclopedia/RichText";
import { shrinkImage, toBase64 } from "./image-utils";
import LinkText from "./LinkText";
import StoriesEditor, { type StoriesApi } from "./StoriesEditor";
import ComicsEditor, { type ComicsApi } from "./ComicsEditor";

/** Место карты: name — с путём («Питучий лес › Зеркальный пруд»), short — само место */
export type Place = { id: string; name: string; short: string; url: string };
type Mode = "local" | "github" | "off";
type Status = "loading" | "off" | "login" | "ready" | "error";
/** Картинки, выбранные в этой сессии: base64 — ещё не отправлена, url — для показа */
type Pending = Record<string, { base64?: string; url: string }>;
type Toast = { kind: "ok" | "err"; text: string };

const EMPTY: EncyclopediaData = { sections: [], entries: [] };
const MAX_BODY = 4_200_000; // Vercel принимает запросы до ~4,5 МБ

const rand = () => Math.random().toString(36).slice(2, 6);
const fileOf = (image?: string) => image?.replace(/^\/encyclopedia\//, "") || "";

function uniqueId(name: string, taken: Set<string>, fallback: string): string {
  const base = slugify(name) || fallback;
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

function swap<T>(arr: T[], i: number, j: number): T[] {
  if (i < 0 || j < 0 || i >= arr.length || j >= arr.length) return arr;
  const a = arr.slice();
  [a[i], a[j]] = [a[j], a[i]];
  return a;
}

/** Цель ссылок переехала на новый адрес (to) или исчезла (to = null): чиним описания и «где» */
function retarget(entries: Entry[], from: RefKey, to: RefKey | null, name: string): Entry[] {
  return entries.map((x) => {
    let next = x;
    if (mentions(x.text, from)) next = { ...next, text: to ? renameLinks(x.text, from, to) : unlink(x.text, from, name) };
    if (next.where?.includes(from)) {
      const where = to ? next.where.map((w) => (w === from ? to : w)) : next.where.filter((w) => w !== from);
      next = { ...next, where };
      if (!where.length) delete next.where;
    }
    return next;
  });
}

/** Сколько карточек ссылаются на цель (в описании или в «где») */
const referrers = (entries: Entry[], key: RefKey, except?: string) =>
  entries.filter((x) => x.id !== except && (mentions(x.text, key) || x.where?.includes(key)));

/* ===================================================================== */

export default function Editor({ places }: { places: Place[] }) {
  const [status, setStatus] = useState<Status>("loading");
  const [mode, setMode] = useState<Mode>("off");
  const [needPassword, setNeedPassword] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [data, setData] = useState<EncyclopediaData>(EMPTY);
  const [savedJson, setSavedJson] = useState(JSON.stringify(EMPTY));
  const [version, setVersion] = useState("");
  const [imageBase, setImageBase] = useState("");
  const [pending, setPending] = useState<Pending>({});

  const [secId, setSecId] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  /** Новые раздел/карточка: их адрес подстраивается под название, пока его не поменяли вручную */
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  /** Перетаскивание карточки на раздел в списке слева */
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropSec, setDropSec] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  /** Вкладка: энциклопедия или рассказы */
  const [tab, setTab] = useState<"encyclopedia" | "stories" | "comics">("encyclopedia");
  const stories = useRef<StoriesApi>(null);
  const [storiesDirty, setStoriesDirty] = useState(false);
  const [storiesSaving, setStoriesSaving] = useState(false);
  const comics = useRef<ComicsApi>(null);
  const [comicsDirty, setComicsDirty] = useState(false);
  const [comicsSaving, setComicsSaving] = useState(false);

  const encDirty = JSON.stringify(data) !== savedJson;
  const dirty = encDirty || storiesDirty || comicsDirty;
  /** цели ссылок в описаниях: карточки, разделы, места карты, страницы */
  const refs: Refs = buildRefs(
    data,
    places.map((p) => ({ id: p.id, name: p.short, url: p.url, hint: p.name })),
  );
  const nameOf = (key: string) => refs[key]?.name;
  const sec = data.sections.find((s) => s.id === secId);
  const secEntries = data.entries.filter((e) => e.section === secId);
  const editing = editId ? data.entries.find((e) => e.id === editId) : undefined;

  const say = useCallback((kind: Toast["kind"], text: string) => setToast({ kind, text }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === "ok" ? 4000 : 9000);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------- загрузка и вход ---------- */

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const auth = await fetch("/api/editor/auth", { cache: "no-store" }).then((r) => r.json());
      setMode(auth.mode);
      setNeedPassword(auth.needPassword);
      if (auth.mode === "off") return setStatus("off");
      if (!auth.authorized) return setStatus("login");
      const res = await fetch("/api/editor/data", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      const d = j.data as EncyclopediaData;
      setData(d);
      setSavedJson(JSON.stringify(d));
      setVersion(j.version);
      setImageBase(j.imageBase || "");
      setSecId((cur) => (d.sections.some((s) => s.id === cur) ? cur : d.sections[0]?.id || ""));
      setStatus("ready");
    } catch (e) {
      setLoadError((e as Error).message);
      setStatus("error");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const logOut = async () => {
    if (dirty && !confirm("Есть несохранённые правки. Всё равно выйти?")) return;
    await fetch("/api/editor/auth", { method: "DELETE" });
    load();
  };

  /* ---------- сохранение ---------- */

  const save = async () => {
    if (saving) return;
    const errs = [...validateData(data), ...linkProblems(data, new Set(places.map((p) => p.id)))];
    setProblems(errs);
    if (errs.length) return say("err", "Не сохранено: поправьте отмеченное вверху.");
    const used = new Set(data.entries.flatMap(entryImages).map(fileOf));
    const images = Object.entries(pending)
      .filter(([name, p]) => p.base64 && used.has(name))
      .map(([name, p]) => ({ name, base64: p.base64! }));
    const body = JSON.stringify({ data, version, images });
    if (body.length > MAX_BODY) return say("err", "Слишком много новых картинок за один раз. Уберите часть, сохраните, потом добавьте остальные.");
    setSaving(true);
    try {
      const res = await fetch("/api/editor/data", { method: "PUT", headers: { "Content-Type": "application/json" }, body });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      setVersion(j.version);
      setSavedJson(JSON.stringify(data));
      setPending((p) => Object.fromEntries(Object.entries(p).map(([n, v]) => [n, { url: v.url }])));
      say("ok", mode === "github" ? "Сохранено на GitHub. Сайт обновится через пару минут." : "Сохранено в файлы проекта.");
    } catch (e) {
      say("err", (e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  const tabRef = useRef(tab);
  tabRef.current = tab;

  // Ctrl+S — сохранить; уход со страницы с несохранёнными правками — переспросить
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (tabRef.current === "stories") stories.current?.save();
        else if (tabRef.current === "comics") comics.current?.save();
        else saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /* ---------- разделы ---------- */

  const updSection = (id: string, patch: Partial<Section>) => {
    const renamed = patch.id && patch.id !== id ? patch.id : null;
    setData((d) => ({
      sections: d.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      entries: renamed
        ? retarget(
            d.entries.map((e) => (e.section === id ? { ...e, section: renamed } : e)),
            refKey("section", id),
            refKey("section", renamed),
            "",
          )
        : d.entries,
    }));
    if (patch.id && patch.id !== id) {
      setSecId(patch.id);
      setFresh((f) => {
        const n = new Set(f);
        if (n.delete("s:" + id)) n.add("s:" + patch.id);
        return n;
      });
    }
  };

  const renameSection = (s: Section, name: string) => {
    const patch: Partial<Section> = { name };
    if (fresh.has("s:" + s.id)) {
      const taken = new Set(data.sections.filter((x) => x.id !== s.id).map((x) => x.id));
      patch.id = uniqueId(name, taken, "razdel");
    }
    updSection(s.id, patch);
  };

  const setSectionId = (s: Section, raw: string) => {
    setFresh((f) => {
      const n = new Set(f);
      n.delete("s:" + s.id);
      return n;
    });
    updSection(s.id, { id: raw.toLowerCase().replace(/[^a-z0-9-]/g, "") });
  };

  const addSection = () => {
    const taken = new Set(data.sections.map((s) => s.id));
    const id = uniqueId("novyy-razdel", taken, "razdel");
    const usedColors = new Set(data.sections.map((s) => s.color));
    const color = ((Object.keys(PALETTE) as ColorKey[]).find((c) => !usedColors.has(c)) || "gray") as ColorKey;
    const s: Section = { id, name: "", lead: "", forms: ["карточка", "карточки", "карточек"], icon: "book", color };
    setData((d) => ({ ...d, sections: [...d.sections, s] }));
    setFresh((f) => new Set(f).add("s:" + id));
    setSecId(id);
  };

  const deleteSection = (s: Section) => {
    const n = data.entries.filter((e) => e.section === s.id).length;
    const q = n ? `Удалить раздел «${s.name || "без названия"}» и ${n} ${plural(n, ["карточку", "карточки", "карточек"])} в нём?` : `Удалить раздел «${s.name || "без названия"}»?`;
    if (!confirm(q)) return;
    setData((d) => {
      const gone = d.entries.filter((e) => e.section === s.id);
      // ссылки на раздел и на его карточки становятся обычным текстом
      let entries = retarget(
        d.entries.filter((e) => e.section !== s.id),
        refKey("section", s.id),
        null,
        s.name,
      );
      for (const g of gone) entries = retarget(entries, refKey("card", g.id), null, g.name);
      return { sections: d.sections.filter((x) => x.id !== s.id), entries };
    });
    const rest = data.sections.filter((x) => x.id !== s.id);
    setSecId(rest[0]?.id || "");
  };

  const moveSection = (i: number, dir: number) => setData((d) => ({ ...d, sections: swap(d.sections, i, i + dir) }));

  /* ---------- карточки ---------- */

  const updEntry = (id: string, patch: Partial<Entry>) => {
    const renamed = patch.id && patch.id !== id ? patch.id : null;
    setData((d) => {
      const entries = d.entries.map((e) => (e.id === id ? { ...e, ...patch } : e));
      // адрес карточки поменялся — ссылки на неё в описаниях и в «где» следуют за ним
      return { ...d, entries: renamed ? retarget(entries, refKey("card", id), refKey("card", renamed), "") : entries };
    });
    if (patch.id && patch.id !== id) {
      if (editId === id) setEditId(patch.id);
      setFresh((f) => {
        const n = new Set(f);
        if (n.delete("e:" + id)) n.add("e:" + patch.id);
        return n;
      });
    }
  };
  /** Пустое поле — убрать его из карточки совсем */
  const setField = (e: Entry, key: "kind" | "fact" | "map", value: string) => {
    const next: Entry = { ...e, [key]: value };
    if (!value) delete next[key];
    setData((d) => ({ ...d, entries: d.entries.map((x) => (x.id === e.id ? next : x)) }));
  };

  const renameEntry = (e: Entry, name: string) => {
    const patch: Partial<Entry> = { name };
    if (fresh.has("e:" + e.id)) {
      const taken = new Set(data.entries.filter((x) => x.id !== e.id).map((x) => x.id));
      patch.id = uniqueId(name, taken, "kartochka");
    }
    updEntry(e.id, patch);
  };

  const setEntryId = (e: Entry, raw: string) => {
    setFresh((f) => {
      const n = new Set(f);
      n.delete("e:" + e.id);
      return n;
    });
    updEntry(e.id, { id: raw.toLowerCase().replace(/[^a-z0-9-]/g, "") });
  };

  const addEntry = () => {
    if (!sec) return;
    const id = uniqueId("novaya-kartochka", new Set(data.entries.map((e) => e.id)), "kartochka");
    setData((d) => ({ ...d, entries: [...d.entries, { id, section: sec.id, name: "", text: "" }] }));
    setFresh((f) => new Set(f).add("e:" + id));
    setEditId(id);
  };

  const deleteEntry = (e: Entry) => {
    const ref = refKey("card", e.id);
    const linked = referrers(data.entries, ref, e.id);
    const also = linked.length ? `\n\nНа неё ссылаются: ${linked.map((x) => `«${x.name}»`).join(", ")}. Ссылки станут обычным текстом.` : "";
    if (!confirm(`Удалить карточку «${e.name || "без названия"}»?${also}`)) return;
    setEditId(null);
    setData((d) => ({ ...d, entries: retarget(d.entries.filter((x) => x.id !== e.id), ref, null, e.name) }));
  };

  /** Перенести карточку в другой раздел — она встаёт последней */
  const moveToSection = (e: Entry, target: string) => {
    if (e.section === target) return;
    setData((d) => ({ ...d, entries: [...d.entries.filter((x) => x.id !== e.id), { ...e, section: target }] }));
    const t = data.sections.find((s) => s.id === target);
    say("ok", `Карточка «${e.name || "без названия"}» перенесена в раздел «${t?.name || target}». Не забудьте сохранить.`);
  };

  /** Сдвинуть карточку внутри её раздела */
  const moveEntry = (e: Entry, dir: number) =>
    setData((d) => {
      const same = d.entries.map((x, i) => (x.section === e.section ? i : -1)).filter((i) => i >= 0);
      const k = same.indexOf(d.entries.indexOf(e));
      const j = same[k + dir];
      return j === undefined ? d : { ...d, entries: swap(d.entries, same[k], j) };
    });

  const setImage = async (e: Entry, file: File) => {
    if (!file.type.startsWith("image/")) return say("err", "Это не картинка.");
    try {
      const { blob, ext } = await shrinkImage(file);
      const name = `${slugify(e.id) || "kartinka"}-${rand()}.${ext}`;
      const base64 = await toBase64(blob);
      setPending((p) => ({ ...p, [name]: { base64, url: URL.createObjectURL(blob) } }));
      updEntry(e.id, { image: `/encyclopedia/${name}` });
    } catch (err) {
      say("err", "Не получилось загрузить картинку: " + (err as Error).message);
    }
  };
  /** Картинки в галерею карточки — в конец, по порядку имён файлов */
  const addGallery = async (e: Entry, files: File[]) => {
    const list = files.filter((f) => f.type.startsWith("image/")).sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }));
    if (!list.length) return say("err", "Это не картинки.");
    const added: GalleryImage[] = [];
    try {
      for (const f of list) {
        const { blob, ext } = await shrinkImage(f);
        const name = `${slugify(e.id) || "kartinka"}-g-${rand()}.${ext}`;
        const base64 = await toBase64(blob);
        setPending((p) => ({ ...p, [name]: { base64, url: URL.createObjectURL(blob) } }));
        added.push({ src: `/encyclopedia/${name}` });
      }
    } catch (err) {
      say("err", "Не получилось загрузить картинку: " + (err as Error).message);
    }
    if (added.length)
      setData((d) => ({ ...d, entries: d.entries.map((x) => (x.id === e.id ? { ...x, gallery: [...(x.gallery || []), ...added] } : x)) }));
  };
  const setGallery = (e: Entry, gallery: GalleryImage[]) =>
    setData((d) => ({
      ...d,
      entries: d.entries.map((x) => {
        if (x.id !== e.id) return x;
        const next: Entry = { ...x, gallery };
        if (!gallery.length) delete next.gallery;
        return next;
      }),
    }));

  const removeImage = (e: Entry) => {
    const next = { ...e };
    delete next.image;
    setData((d) => ({ ...d, entries: d.entries.map((x) => (x.id === e.id ? next : x)) }));
  };

  const imgSrc = (image?: string) => {
    if (!image) return undefined;
    return pending[fileOf(image)]?.url || imageBase + image;
  };

  /* ---------- экраны ---------- */

  if (status !== "ready") {
    return (
      <div className="ed ed-center">
        <div className="ed-panel">
          <h1>Редактор энциклопедии</h1>
          {status === "loading" && <p>Загружаю…</p>}
          {status === "off" && (
            <>
              <p>На этом сайте редактор выключен.</p>
              <p className="ed-hint">
                Чтобы он заработал на опубликованном сайте, задайте в Vercel переменные EDITOR_PASSWORD, GITHUB_TOKEN и GITHUB_REPO (подробно — в README).
                На своём компьютере редактор работает в режиме <code>npm run dev</code>.
              </p>
            </>
          )}
          {status === "error" && (
            <>
              <p>Не получилось загрузить данные.</p>
              <p className="ed-hint">{loadError}</p>
              <button className="ed-btn" onClick={load}>
                Попробовать ещё раз
              </button>
            </>
          )}
          {status === "login" && <Login onDone={load} />}
          <p className="ed-hint">
            <a href="/encyclopedia">← К энциклопедии</a>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ed">
      <header className="ed-head">
        <a className="brand" href="/encyclopedia" title="К энциклопедии">
          <Logo />
          Редактор
        </a>
        <span className={"ed-mode " + mode} title={mode === "github" ? "Сохранение коммитом в репозиторий" : "Сохранение в файлы проекта"}>
          {mode === "github" ? "GitHub" : "на компьютере"}
        </span>
        <nav className="ed-tabs" aria-label="Что редактируем">
          <button className={tab === "encyclopedia" ? "on" : ""} onClick={() => setTab("encyclopedia")}>
            Энциклопедия{encDirty && <i className="ed-dot" />}
          </button>
          <button className={tab === "stories" ? "on" : ""} onClick={() => setTab("stories")}>
            Рассказы{storiesDirty && <i className="ed-dot" />}
          </button>
          <button className={tab === "comics" ? "on" : ""} onClick={() => setTab("comics")}>
            Комиксы{comicsDirty && <i className="ed-dot" />}
          </button>
        </nav>
        <span className="ed-spacer" />
        {(tab === "stories" ? storiesDirty : tab === "comics" ? comicsDirty : encDirty) && <span className="ed-dirty">есть несохранённые правки</span>}
        {tab === "stories" ? (
          <button className="ed-btn primary" onClick={() => stories.current?.save()} disabled={!storiesDirty || storiesSaving} title="Ctrl+S">
            {storiesSaving ? "Сохраняю…" : "Сохранить"}
          </button>
        ) : tab === "comics" ? (
          <button className="ed-btn primary" onClick={() => comics.current?.save()} disabled={!comicsDirty || comicsSaving} title="Ctrl+S">
            {comicsSaving ? "Сохраняю…" : "Сохранить"}
          </button>
        ) : (
          <button className="ed-btn primary" onClick={save} disabled={!encDirty || saving} title="Ctrl+S">
            {saving ? "Сохраняю…" : "Сохранить"}
          </button>
        )}
        {needPassword && (
          <button className="ed-btn ghost" onClick={logOut}>
            Выйти
          </button>
        )}
      </header>

      <StoriesEditor
        ref={stories}
        active={tab === "stories"}
        mode={mode}
        imageBase={imageBase}
        entries={data.entries}
        sections={data.sections}
        places={places}
        refs={refs}
        say={say}
        onDirty={setStoriesDirty}
        onSaving={setStoriesSaving}
      />

      <ComicsEditor
        ref={comics}
        active={tab === "comics"}
        mode={mode}
        imageBase={imageBase}
        entries={data.entries}
        sections={data.sections}
        places={places}
        say={say}
        onDirty={setComicsDirty}
        onSaving={setComicsSaving}
      />

      <div className="ed-body" hidden={tab !== "encyclopedia"}>
        {/* ---------- список разделов ---------- */}
        <aside className="ed-side">
          <div className="ed-side-title">Разделы</div>
          <ul>
            {data.sections.map((s, i) => (
              <li
                key={i}
                className={(s.id === secId ? "on" : "") + (dropSec === s.id ? " drop" : "")}
                style={secStyle(s)}
                onDragOver={(ev) => {
                  if (!dragId || s.id === secId) return;
                  ev.preventDefault();
                  ev.dataTransfer.dropEffect = "move";
                  setDropSec(s.id);
                }}
                onDragLeave={() => setDropSec((cur) => (cur === s.id ? null : cur))}
                onDrop={(ev) => {
                  ev.preventDefault();
                  const e = data.entries.find((x) => x.id === dragId);
                  if (e) moveToSection(e, s.id);
                  setDragId(null);
                  setDropSec(null);
                }}
              >
                <button className="ed-sec" onClick={() => setSecId(s.id)}>
                  <SectionIcon icon={s.icon} />
                  <span>{s.name || "Без названия"}</span>
                  <small>{data.entries.filter((e) => e.section === s.id).length}</small>
                </button>
                <span className="ed-arrows">
                  <button aria-label="Выше" disabled={i === 0} onClick={() => moveSection(i, -1)}>
                    ▲
                  </button>
                  <button aria-label="Ниже" disabled={i === data.sections.length - 1} onClick={() => moveSection(i, 1)}>
                    ▼
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <button className="ed-btn add" onClick={addSection}>
            + Новый раздел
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

          {!sec ? (
            <div className="ed-empty">Разделов пока нет. Создайте первый слева.</div>
          ) : (
            <>
              {/* ---------- настройки раздела ---------- */}
              <section className="ed-card-box" style={secStyle(sec)}>
                <div className="ed-sec-head">
                  <span className="section-ico">
                    <SectionIcon icon={sec.icon} />
                  </span>
                  <div className="ed-grow">
                    <label className="ed-field">
                      <span>Название раздела</span>
                      <input value={sec.name} placeholder="Например, Существа" onChange={(e) => renameSection(sec, e.target.value)} autoFocus={!sec.name} />
                    </label>
                  </div>
                </div>

                <div className="ed-grid2">
                  <label className="ed-field">
                    <span>Строка на плашке раздела</span>
                    <input value={sec.lead} placeholder="Коротко, о чём раздел" onChange={(e) => updSection(sec.id, { lead: e.target.value })} />
                  </label>
                  <label className="ed-field">
                    <span>Адрес раздела</span>
                    <div className="ed-prefix">
                      <i>/encyclopedia/</i>
                      <input value={sec.id} onChange={(e) => setSectionId(sec, e.target.value)} spellCheck={false} />
                    </div>
                  </label>
                </div>

                <label className="ed-field">
                  <span>Как подписать, где находится карточка этого раздела</span>
                  <input
                    value={sec.whereLabel || ""}
                    placeholder={`${DEFAULT_WHERE_LABEL} — или, например, «Где живёт», «Где растёт»`}
                    onChange={(e) => {
                      const v = e.target.value;
                      setData((d) => ({
                        ...d,
                        sections: d.sections.map((s) => {
                          if (s.id !== sec.id) return s;
                          const next: Section = { ...s, whereLabel: v };
                          if (!v) delete next.whereLabel;
                          return next;
                        }),
                      }));
                    }}
                  />
                </label>

                <div className="ed-field">
                  <span>Как считать карточки</span>
                  <div className="ed-forms">
                    {(["1", "2", "5"] as const).map((n, k) => (
                      <label key={n}>
                        <i>{n}</i>
                        <input
                          value={sec.forms[k]}
                          onChange={(e) => {
                            const forms = [...sec.forms] as Section["forms"];
                            forms[k] = e.target.value;
                            updSection(sec.id, { forms });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="ed-grid2">
                  <div className="ed-field">
                    <span>Значок</span>
                    <div className="ed-icons">
                      {(Object.keys(ICONS) as IconKey[]).map((k) => (
                        <button key={k} title={ICONS[k]} aria-pressed={sec.icon === k} onClick={() => updSection(sec.id, { icon: k })}>
                          <SectionIcon icon={k} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="ed-field">
                    <span>Цвет</span>
                    <div className="ed-colors">
                      {(Object.keys(PALETTE) as ColorKey[]).map((k) => (
                        <button
                          key={k}
                          title={PALETTE[k].name}
                          aria-label={PALETTE[k].name}
                          aria-pressed={sec.color === k}
                          style={{ background: PALETTE[k].main }}
                          onClick={() => updSection(sec.id, { color: k })}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="ed-row">
                  <a className="ed-link" href={`/encyclopedia/${sec.id}`} target="_blank" rel="noreferrer">
                    Открыть раздел на сайте ↗
                  </a>
                  <span className="ed-spacer" />
                  <button className="ed-btn danger" onClick={() => deleteSection(sec)}>
                    Удалить раздел
                  </button>
                </div>
              </section>

              {/* ---------- карточки раздела ---------- */}
              <div className="ed-row ed-entries-head">
                <h2>
                  Карточки <small>{secEntries.length}</small>
                </h2>
                <span className="ed-spacer" />
                <button className="ed-btn primary" onClick={addEntry}>
                  + Новая карточка
                </button>
              </div>

              {secEntries.length > 0 && data.sections.length > 1 && (
                <p className="ed-hint ed-drag-hint">
                  {dragId ? "Отпустите карточку на нужном разделе слева." : "Чтобы перенести карточку в другой раздел, перетащите её на раздел слева или выберите раздел в самой карточке."}
                </p>
              )}
              {secEntries.length === 0 ? (
                <div className="ed-empty">В этом разделе пока нет карточек.</div>
              ) : (
                <ul className="ed-cards" style={secStyle(sec)}>
                  {secEntries.map((e, i) => (
                    <li key={e.id + i}>
                      <button
                        className={"ed-mini" + (dragId === e.id ? " dragging" : "")}
                        onClick={() => setEditId(e.id)}
                        draggable
                        onDragStart={(ev) => {
                          ev.dataTransfer.effectAllowed = "move";
                          ev.dataTransfer.setData("text/plain", e.name || e.id);
                          setDragId(e.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setDropSec(null);
                        }}
                      >
                        <Pic src={imgSrc(e.image)} name={e.name} icon={sec.icon} />
                        <span className="ed-mini-body">
                          {e.kind && <span className="kind">{e.kind}</span>}
                          <b>{e.name || "Без названия"}</b>
                          <span className="ed-mini-text">{firstParagraph(e.text, nameOf) || "Нет описания"}</span>
                        </span>
                      </button>
                      <span className="ed-arrows row">
                        <button aria-label="Раньше" disabled={i === 0} onClick={() => moveEntry(e, -1)}>
                          ◀
                        </button>
                        <button aria-label="Позже" disabled={i === secEntries.length - 1} onClick={() => moveEntry(e, 1)}>
                          ▶
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </main>
      </div>

      {/* ---------- карточка в редактировании ---------- */}
      {editing && (
        <EntryDialog
          entry={editing}
          entries={data.entries}
          refs={refs}
          onOpen={(ref) => {
            // переход по ссылке из «Как будет выглядеть»
            const { kind, id } = splitRef(ref);
            if (kind === "card") setEditId(id);
            else if (kind === "section") {
              setEditId(null);
              setSecId(id);
            } else if (refs[ref]) window.open(refs[ref].url, "_blank");
          }}
          sections={data.sections}
          places={places}
          placeTaken={(placeId) => data.entries.find((x) => x.map === placeId && x.id !== editing.id)?.name}
          src={imgSrc(editing.image)}
          onClose={() => setEditId(null)}
          onRename={(name) => renameEntry(editing, name)}
          onId={(id) => setEntryId(editing, id)}
          onPatch={(patch) => updEntry(editing.id, patch)}
          onMove={(target) => moveToSection(editing, target)}
          onField={(key, v) => setField(editing, key, v)}
          onImage={(f) => setImage(editing, f)}
          onRemoveImage={() => removeImage(editing)}
          imgSrc={imgSrc}
          onGalleryAdd={(files) => addGallery(editing, files)}
          onGallery={(g) => setGallery(editing, g)}
          onDelete={() => deleteEntry(editing)}
        />
      )}

      {toast && (
        <div className={"ed-toast " + toast.kind} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}

/* ---------- картинка или заглушка ---------- */
function Pic({ src, name, icon }: { src?: string; name: string; icon: IconKey }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="pic" src={src} alt="" onError={() => setBroken(true)} />;
  }
  return (
    <span className="pic stub" aria-hidden="true">
      <span className="stub-letter">{name[0] || "?"}</span>
      <span className="stub-ico">
        <SectionIcon icon={icon} />
      </span>
    </span>
  );
}

/* ---------- вход ---------- */
function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/editor/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    setBusy(false);
    if (res.ok) onDone();
    else setError((await res.json().catch(() => ({}))).error || "Не получилось войти");
  };
  return (
    <form className="ed-login" onSubmit={submit}>
      <label className="ed-field">
        <span>Пароль</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" />
      </label>
      {error && <p className="ed-error">{error}</p>}
      <button className="ed-btn primary" disabled={busy || !password}>
        {busy ? "Проверяю…" : "Войти"}
      </button>
    </form>
  );
}

/* ---------- окно карточки ---------- */
function EntryDialog(props: {
  entry: Entry;
  entries: Entry[];
  refs: Refs;
  onOpen: (ref: RefKey) => void;
  sections: Section[];
  places: Place[];
  placeTaken: (placeId: string) => string | undefined;
  src?: string;
  onClose: () => void;
  onRename: (name: string) => void;
  onId: (id: string) => void;
  onPatch: (patch: Partial<Entry>) => void;
  onMove: (section: string) => void;
  onField: (key: "kind" | "fact" | "map", value: string) => void;
  onImage: (f: File) => void;
  onRemoveImage: () => void;
  imgSrc: (image?: string) => string | undefined;
  onGalleryAdd: (files: File[]) => void;
  onGallery: (gallery: GalleryImage[]) => void;
  onDelete: () => void;
}) {
  const { entry: e, sections, places, src } = props;
  const sec = sections.find((s) => s.id === e.section) || sections[0];
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const takenBy = e.map ? props.placeTaken(e.map) : undefined;
  const onClose = props.onClose;

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="ed-overlay" onMouseDown={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="ed-dialog" role="dialog" aria-label={e.name || "Новая карточка"} style={sec ? secStyle(sec) : undefined}>
        <div
          className={"ed-pic" + (drag ? " drag" : "")}
          onDragOver={(ev) => {
            ev.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(ev) => {
            ev.preventDefault();
            setDrag(false);
            const f = ev.dataTransfer.files[0];
            if (f) props.onImage(f);
          }}
        >
          <Pic src={src} name={e.name} icon={sec?.icon || "book"} />
          <div className="ed-pic-actions">
            <button className="ed-btn" onClick={() => fileRef.current?.click()}>
              {e.image ? "Заменить картинку" : "Загрузить картинку"}
            </button>
            {e.image && (
              <button className="ed-btn ghost" onClick={props.onRemoveImage}>
                Убрать
              </button>
            )}
          </div>
          <p className="ed-hint">Можно перетащить файл сюда. Лучше всего — 4:3, большие картинки уменьшатся сами.</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(ev) => {
              const f = ev.target.files?.[0];
              if (f) props.onImage(f);
              ev.target.value = "";
            }}
          />
        </div>

        <div className="ed-form">
          <button className="x" aria-label="Закрыть" onClick={onClose}>
            ×
          </button>
          <label className="ed-field">
            <span>Название</span>
            <input className="big" value={e.name} placeholder="Например, Вкусника" onChange={(ev) => props.onRename(ev.target.value)} autoFocus={!e.name} />
          </label>
          <label className="ed-field">
            <span>Подпись над названием</span>
            <input value={e.kind || ""} placeholder="ягода, зелье, лес… можно оставить пустым" onChange={(ev) => props.onField("kind", ev.target.value)} />
          </label>
          <LinkText
            label="Описание"
            value={e.text}
            refs={props.refs}
            self={refKey("card", e.id)}
            onChange={(text) => props.onPatch({ text })}
            notes
            quotes
            minHeight={220}
            placeholder="Кто это, где живёт, чем знаменит…"
            preview={(text) =>
              text.trim() ? (
                <RichText
                  text={text}
                  refs={props.refs}
                  onLink={(ref, ev) => {
                    ev.preventDefault();
                    props.onOpen(ref);
                  }}
                />
              ) : (
                <p className="ed-hint">Описание пока пустое.</p>
              )
            }
            hint={
              <>
                Пустая строка — новый абзац. Ссылка: выделите слово или фразу и нажмите «Ссылка» (или Ctrl+K); нажатие на готовую ссылку — поправить или убрать
                её. Примечание — абзац в жёлтой рамке; «Заголовок: текст» в начале примечания делает заголовок. Цитата — реплика в облачке с картинкой того, кто
                говорит; курсор внутри цитаты и «Цитата» — поправить её.
              </>
            }
          />
          <WhereField
            entry={e}
            entries={props.entries}
            sections={sections}
            places={places}
            label={sec?.whereLabel || DEFAULT_WHERE_LABEL}
            onChange={(where) => props.onPatch({ where })}
          />
          <GalleryField images={e.gallery || []} srcOf={props.imgSrc} onAdd={props.onGalleryAdd} onChange={props.onGallery} />
          <div className="ed-grid2">
            <label className="ed-field">
              <span>Раздел</span>
              <select value={e.section} onChange={(ev) => props.onMove(ev.target.value)}>
                {sections.map((s, i) => (
                  <option key={i} value={s.id}>
                    {s.name || "Без названия"}
                  </option>
                ))}
              </select>
            </label>
            <label className="ed-field">
              <span>Эта карточка — место на карте</span>
              <select value={e.map || ""} onChange={(ev) => props.onField("map", ev.target.value)}>
                <option value="">— нет —</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {takenBy ? (
                <small className="ed-warn">Это место уже описывает карточка «{takenBy}» — на карте покажется только одна.</small>
              ) : (
                <small>Только если карточка сама описывает место с карты, как «Питучий лес». Где живёт или растёт — в поле выше.</small>
              )}
            </label>
          </div>
          <label className="ed-field">
            <span>Адрес карточки</span>
            <div className="ed-prefix">
              <i>/encyclopedia/{e.section}#</i>
              <input value={e.id} onChange={(ev) => props.onId(ev.target.value)} spellCheck={false} />
            </div>
          </label>
          <div className="ed-row">
            <button className="ed-btn danger" onClick={props.onDelete}>
              Удалить карточку
            </button>
            <span className="ed-spacer" />
            <button className="ed-btn primary" onClick={onClose}>
              Готово
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- галерея внизу карточки ---------- */
function GalleryField(props: { images: GalleryImage[]; srcOf: (image?: string) => string | undefined; onAdd: (files: File[]) => void; onChange: (g: GalleryImage[]) => void }) {
  const { images } = props;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dragI, setDragI] = useState<number | null>(null);
  const set = (i: number, patch: Partial<GalleryImage>) =>
    props.onChange(
      images.map((g, k) => {
        if (k !== i) return g;
        const n = { ...g, ...patch };
        if (!n.caption) delete n.caption;
        return n;
      }),
    );
  const move = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const a = images.slice();
    const [x] = a.splice(from, 1);
    a.splice(to, 0, x);
    props.onChange(a);
  };
  return (
    <div className="ed-field">
      <span>Галерея {images.length > 0 && <i className="ed-count">{images.length}</i>}</span>
      <div
        className={"ed-gallery" + (over ? " over" : "")}
        onDragOver={(ev) => {
          if (dragI !== null || !ev.dataTransfer.types.includes("Files")) return;
          ev.preventDefault();
          ev.stopPropagation();
          setOver(true);
        }}
        onDragLeave={(ev) => !ev.currentTarget.contains(ev.relatedTarget as Node) && setOver(false)}
        onDrop={(ev) => {
          if (dragI !== null) return;
          ev.preventDefault();
          ev.stopPropagation();
          setOver(false);
          const f = Array.from(ev.dataTransfer.files);
          if (f.length) props.onAdd(f);
        }}
      >
        {images.map((g, i) => (
          <div
            key={g.src}
            className={"ed-gal-item" + (dragI === i ? " dragging" : "")}
            draggable
            onDragStart={(ev) => {
              ev.dataTransfer.effectAllowed = "move";
              ev.dataTransfer.setData("text/plain", String(i));
              setDragI(i);
            }}
            onDragOver={(ev) => dragI !== null && ev.preventDefault()}
            onDrop={(ev) => {
              if (dragI === null) return;
              ev.preventDefault();
              ev.stopPropagation();
              move(dragI, i);
              setDragI(null);
            }}
            onDragEnd={() => setDragI(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={props.srcOf(g.src)} alt="" draggable={false} />
            <input value={g.caption || ""} placeholder="Подпись (можно без неё)" onChange={(ev) => set(i, { caption: ev.target.value })} />
            <span className="ed-gal-bar">
              <button type="button" aria-label="Раньше" disabled={i === 0} onClick={() => move(i, i - 1)}>
                ◀
              </button>
              <button type="button" aria-label="Позже" disabled={i === images.length - 1} onClick={() => move(i, i + 1)}>
                ▶
              </button>
              <span className="ed-spacer" />
              <button type="button" className="ed-gal-x" aria-label="Убрать картинку" onClick={() => props.onChange(images.filter((_, k) => k !== i))}>
                ×
              </button>
            </span>
          </div>
        ))}
        <button type="button" className="ed-gal-add" onClick={() => input.current?.click()}>
          <b>+</b>
          <span>{over ? "Отпустите картинки" : images.length ? "Ещё картинки" : "Добавить картинки — или перетащить сюда"}</span>
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(ev) => {
            const f = Array.from(ev.target.files || []);
            ev.target.value = "";
            if (f.length) props.onAdd(f);
          }}
        />
      </div>
      <small>Слайдер в самом низу карточки. Пустая галерея на сайте не показывается. Порядок — перетаскиванием или стрелками.</small>
    </div>
  );
}

/* ---------- «где»: места на карте и другие карточки ---------- */
function WhereField(props: {
  entry: Entry;
  entries: Entry[];
  sections: Section[];
  places: Place[];
  label: string;
  onChange: (where: string[] | undefined) => void;
}) {
  const { entry: e } = props;
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const where = e.where || [];

  const secName = (id: string) => props.sections.find((s) => s.id === id)?.name || "";
  const describe = (w: string) => {
    const { kind, id } = parseWhere(w);
    if (kind === "map") return { name: props.places.find((p) => p.id === id)?.name.split(" › ").pop() || id, hint: "на карте" };
    const c = props.entries.find((x) => x.id === id);
    return { name: c?.name || id, hint: c ? secName(c.section) : "нет такой карточки" };
  };

  // что можно добавить: места карты и карточки (кроме самой себя и уже выбранного)
  const q = query.trim().toLowerCase();
  const options = [
    ...props.places.map((p) => ({ ref: "map:" + p.id, name: p.name, hint: "на карте" })),
    ...props.entries.filter((x) => x.id !== e.id).map((x) => ({ ref: "card:" + x.id, name: x.name || "Без названия", hint: secName(x.section) })),
  ].filter((o) => !where.includes(o.ref) && (!q || o.name.toLowerCase().includes(q)));

  const add = (ref: string) => {
    props.onChange([...where, ref]);
    setQuery("");
    setPicking(false);
  };
  const remove = (ref: string) => {
    const next = where.filter((w) => w !== ref);
    props.onChange(next.length ? next : undefined);
  };

  return (
    <div className="ed-field">
      <span>{props.label}</span>
      <div className="ed-where">
        {where.map((w) => {
          const d = describe(w);
          return (
            <span key={w} className="ed-where-chip" title={d.hint}>
              {d.name}
              <i>{d.hint}</i>
              <button type="button" aria-label={`Убрать «${d.name}»`} onClick={() => remove(w)}>
                ×
              </button>
            </span>
          );
        })}
        {!picking && (
          <button type="button" className="ed-tool" onClick={() => setPicking(true)}>
            + Добавить место
          </button>
        )}
      </div>
      {picking && (
        <div className="ed-picker">
          <div className="ed-row">
            <input
              autoFocus
              value={query}
              placeholder="Место на карте или карточка, например «Кружье»"
              onChange={(ev) => setQuery(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === "Escape") {
                  ev.stopPropagation();
                  setPicking(false);
                }
                if (ev.key === "Enter" && options[0]) {
                  ev.preventDefault();
                  add(options[0].ref);
                }
              }}
            />
            <button type="button" className="ed-btn ghost" onClick={() => setPicking(false)}>
              Отмена
            </button>
          </div>
          <ul>
            {options.slice(0, 50).map((o) => (
              <li key={o.ref}>
                <button type="button" onClick={() => add(o.ref)}>
                  <b>{o.name}</b>
                  <i>{o.hint}</i>
                </button>
              </li>
            ))}
            {options.length === 0 && <li className="ed-hint">Ничего не нашлось</li>}
          </ul>
        </div>
      )}
      <small>
        Можно выбрать несколько: места с карты или другие карточки (например, локацию, которой нет на карте). В карточке появится строка «{props.label}: …»,
        а у самого места — «Здесь» со ссылкой сюда.
      </small>
    </div>
  );
}
