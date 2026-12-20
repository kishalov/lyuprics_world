"use client";

/* =====================================================================
   ТЕКСТ СО ССЫЛКАМИ — поле редактора для описаний карточек и глав рассказов.
   Во вкладке «Текст» ссылки видны как подчёркнутые слова, а не [[разметка]]:
   выделите слово или фразу → «Ссылка» (или Ctrl+K) → выберите, куда она ведёт.
   Нажатие на готовую ссылку — поправить её или убрать.
   Внутри значение — обычная строка с [[разметкой]], как и раньше.
   ===================================================================== */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { linkAt, linkMarkup, parseInline, splitRef, type RefKey, type Refs } from "@/data/encyclopedia-schema";
import LinkPicker from "./LinkPicker";

type Pos = { node: Node; off: number; after?: boolean };
type Sel = { a: number; b: number };
const STOP = {};
const BLOCK = /^(DIV|P|LI|H[1-6]|BLOCKQUOTE|SECTION|ARTICLE|UL|OL|PRE|TABLE|TR)$/;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Строка с разметкой → HTML для поля: текст как есть, ссылки — неделимые «слова» */
function toHtml(value: string, refs: Refs): string {
  let h = "";
  for (const x of parseInline(value)) {
    if (x.t === "text") {
      h += esc(x.s);
      continue;
    }
    const t = refs[x.ref];
    const shown = x.label || t?.name || splitRef(x.ref).id;
    const title = t ? (t.hint ? `${t.name} · ${t.hint}` : t.name) : "Такой цели больше нет — нажмите, чтобы поправить";
    h += `<a class="ed-ln ed-ln-${t?.kind || "broken"}" data-ref="${esc(x.ref)}" data-label="${esc(x.label || "")}" contenteditable="false" title="${esc(title)}">${esc(shown)}</a>`;
  }
  // без этого последний перевод строки не виден
  return h + '<br data-tail="">';
}

const isLink = (n: Node): n is HTMLAnchorElement => n.nodeType === 1 && (n as HTMLElement).tagName === "A" && (n as HTMLElement).dataset.ref !== undefined;
const markupOf = (a: HTMLElement) => linkMarkup(a.dataset.ref!, a.dataset.label || undefined);

/** Содержимое поля → строка с разметкой; со stop — только до этой точки */
function serialize(root: HTMLElement, stop?: Pos): string {
  let out = "";
  const rec = (n: Node) => {
    if (n.nodeType === 3) {
      const d = (n as Text).data.replace(/\u00a0/g, " ");
      if (stop && stop.node === n) {
        out += d.slice(0, stop.off);
        throw STOP;
      }
      out += d;
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement;
    if (el !== root && isLink(el)) {
      if (stop && el.contains(stop.node)) {
        if (stop.after) out += markupOf(el);
        throw STOP;
      }
      out += markupOf(el);
      return;
    }
    if (el.tagName === "BR") {
      if (el.hasAttribute("data-tail")) return;
      const next = el.nextSibling;
      const parent = el.parentElement;
      // «заглушки» браузера: br в конце блока или перед блоком строку не добавляют
      if (!next && parent && parent !== root && BLOCK.test(parent.tagName)) return;
      if (next && next.nodeType === 1 && BLOCK.test((next as HTMLElement).tagName)) return;
      out += "\n";
      return;
    }
    if (el !== root && BLOCK.test(el.tagName) && out) out += "\n";
    const kids = el.childNodes;
    for (let i = 0; i < kids.length; i++) {
      if (stop && stop.node === el && stop.off === i) throw STOP;
      rec(kids[i]);
    }
    if (stop && stop.node === el && stop.off >= kids.length) throw STOP;
  };
  try {
    rec(root);
  } catch (e) {
    if (e !== STOP) throw e;
  }
  return out;
}

/** Точка в только что отрисованном поле, соответствующая позиции в строке */
function posAt(root: HTMLElement, offset: number): Pos {
  let count = 0;
  const kids = root.childNodes;
  for (let i = 0; i < kids.length; i++) {
    const n = kids[i];
    if (n.nodeType === 3) {
      const len = (n as Text).data.length;
      if (offset <= count + len) return { node: n, off: offset - count };
      count += len;
    } else if (isLink(n)) {
      if (offset <= count) return { node: root, off: i };
      count += markupOf(n).length;
    } else if ((n as HTMLElement).hasAttribute?.("data-tail")) {
      return { node: root, off: i };
    }
  }
  return { node: root, off: kids.length };
}

export default function LinkText(props: {
  value: string;
  onChange: (v: string) => void;
  refs: Refs;
  /** ссылка на саму себя не нужна */
  self?: RefKey;
  label: string;
  placeholder?: string;
  minHeight?: number;
  /** кнопка «Примечание» (абзац в жёлтой рамке) — только для энциклопедии */
  notes?: boolean;
  /** кнопка «Цитата» (реплика в облачке) — только для энциклопедии */
  quotes?: boolean;
  /** вкладка «Как будет выглядеть» */
  preview?: (value: string) => ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  const { value, refs } = props;
  const root = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  /** что сейчас нарисовано в поле */
  const rendered = useRef<string | null>(null);
  const caretAfter = useRef<number | null>(null);
  const saved = useRef<Range | null>(null);
  const [tab, setTab] = useState<"edit" | "raw" | "preview">("edit");
  const [picker, setPicker] = useState<{ sel: Sel; label: string; editing: RefKey | null; top: number } | null>(null);

  /* ---------- история правок (своя: поле перерисовывается, и браузерная сбивается) ---------- */
  const hist = useRef<{ list: { v: string; c: number }[]; i: number; t: number }>({ list: [{ v: value, c: value.length }], i: 0, t: 0 });
  const record = (v: string, c: number, merge: boolean) => {
    const h = hist.current;
    h.list = h.list.slice(0, h.i + 1);
    const now = Date.now();
    if (merge && now - h.t < 900 && h.i > 0) h.list[h.i] = { v, c };
    else {
      h.list.push({ v, c });
      if (h.list.length > 200) h.list.shift();
      h.i = h.list.length - 1;
    }
    h.t = merge ? now : 0;
  };

  // отрисовать поле заново, когда значение поменялось не от набора текста
  const refsKey = Object.keys(refs).length;
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || tab !== "edit") return;
    if (!el.childNodes.length) rendered.current = null; // поле только что появилось
    if (rendered.current === value && caretAfter.current === null) return;
    if (rendered.current !== value) {
      el.innerHTML = toHtml(value, refs);
      rendered.current = value;
      // значение пришло снаружи (другая карточка, вкладка «Разметка») — новая история
      const h = hist.current;
      if (h.list[h.i]?.v !== value) {
        h.list = [{ v: value, c: value.length }];
        h.i = 0;
      }
    }
    if (caretAfter.current !== null) {
      const p = posAt(el, Math.min(caretAfter.current, value.length));
      caretAfter.current = null;
      el.focus({ preventScroll: true });
      const r = document.createRange();
      r.setStart(p.node, p.off);
      r.collapse(true);
      const s = getSelection();
      s?.removeAllRanges();
      s?.addRange(r);
      saved.current = r.cloneRange();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, tab, refsKey]);

  /** Заменить кусок строки [a, b) и поставить курсор после вставки */
  const commit = (v: string, caret: number) => {
    caretAfter.current = caret;
    record(v, caret, false);
    if (v === rendered.current) rendered.current = null; // всё равно перерисовать и поставить курсор
    props.onChange(v);
  };

  /** Где выделение в строке. Если поле не в фокусе — последнее выделение в нём */
  const selection = (): Sel => {
    const el = root.current!;
    const s = getSelection();
    let r: Range | null = s && s.rangeCount && el.contains(s.getRangeAt(0).commonAncestorContainer) ? s.getRangeAt(0) : null;
    if (!r && saved.current && el.contains(saved.current.commonAncestorContainer)) r = saved.current;
    if (!r) return { a: value.length, b: value.length };
    const a = serialize(el, { node: r.startContainer, off: r.startOffset }).length;
    const b = r.collapsed ? a : serialize(el, { node: r.endContainer, off: r.endOffset, after: true }).length;
    return { a: Math.min(a, b), b: Math.max(a, b) };
  };

  // пока открыто окошко ссылки, выделенные слова подсвечены
  useEffect(() => {
    const css = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS;
    const H = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (!picker || !css?.highlights || !H) return;
    const r = saved.current;
    if (!r || r.collapsed || !root.current?.contains(r.commonAncestorContainer)) return;
    css.highlights.set("ed-pending", new H(r.cloneRange()));
    return () => void css.highlights!.delete("ed-pending");
  }, [picker]);

  // запоминаем выделение: на телефоне нажатие на кнопку его сбрасывает
  useEffect(() => {
    const on = () => {
      const s = getSelection();
      if (s && s.rangeCount && root.current?.contains(s.getRangeAt(0).commonAncestorContainer)) saved.current = s.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);

  /* ---------- ввод ---------- */

  const onInput = () => {
    const el = root.current!;
    const v = serialize(el);
    rendered.current = v;
    record(v, selection().b, true);
    props.onChange(v);
  };

  const insertText = (text: string) => {
    const { a, b } = selection();
    commit(value.slice(0, a) + text + value.slice(b), a + text.length);
  };

  const undo = (dir: -1 | 1) => {
    const h = hist.current;
    const j = h.i + dir;
    if (j < 0 || j >= h.list.length) return;
    h.i = j;
    h.t = 0;
    const st = h.list[j];
    caretAfter.current = st.c;
    if (st.v === rendered.current) rendered.current = null;
    props.onChange(st.v);
  };

  // Enter, вставка, жирный и т. п. — сами, чтобы в поле был только текст и ссылки
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const before = (e: InputEvent) => {
      const t = e.inputType;
      if (t === "insertParagraph" || t === "insertLineBreak") {
        e.preventDefault();
        insertText("\n");
      } else if (t === "historyUndo" || t === "historyRedo") {
        e.preventDefault();
        undo(t === "historyUndo" ? -1 : 1);
      } else if (t.startsWith("format") || t === "insertFromDrop" || t === "deleteByDrag") {
        e.preventDefault();
      }
    };
    el.addEventListener("beforeinput", before);
    return () => el.removeEventListener("beforeinput", before);
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && (k === "z" || k === "я")) {
      e.preventDefault();
      undo(e.shiftKey ? 1 : -1);
    } else if (mod && (k === "y" || k === "н")) {
      e.preventDefault();
      undo(1);
    } else if (mod && (k === "k" || k === "л")) {
      e.preventDefault();
      openPicker();
    } else if (mod && ["b", "i", "u", "и", "ш", "г"].includes(k)) {
      e.preventDefault();
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
    if (text) insertText(text);
  };

  /* ---------- ссылки ---------- */

  /** Высота, на которой показать окошко ссылки — под выделением */
  const topFor = (r?: Range | null, el?: Element | null) => {
    const w = wrap.current?.getBoundingClientRect();
    const rect = el?.getBoundingClientRect() || r?.getBoundingClientRect();
    if (!w || !rect || (!rect.height && !rect.width)) return 0;
    return Math.max(0, rect.bottom - w.top + 6);
  };

  const openPicker = () => {
    if (tab !== "edit") setTab("edit");
    const el = root.current;
    if (!el) return;
    const sel = selection();
    const hit = linkAt(value, sel.a, sel.b);
    const s = getSelection();
    const r = s && s.rangeCount && el.contains(s.getRangeAt(0).commonAncestorContainer) ? s.getRangeAt(0) : saved.current;
    if (hit) {
      setPicker({ sel: { a: hit.start, b: hit.end }, label: hit.label || "", editing: hit.ref, top: topFor(r) });
    } else {
      setPicker({ sel, label: value.slice(sel.a, sel.b).replace(/\s+/g, " ").trim(), editing: null, top: topFor(r) });
    }
  };

  const openLink = (a: HTMLElement) => {
    const el = root.current!;
    const parent = a.parentNode!;
    const i = Array.prototype.indexOf.call(parent.childNodes, a);
    const start = serialize(el, { node: parent, off: i }).length;
    const end = start + markupOf(a).length;
    setPicker({ sel: { a: start, b: end }, label: a.dataset.label || "", editing: a.dataset.ref!, top: topFor(null, a) });
  };

  const pick = (key: RefKey, label: string) => {
    if (!picker) return;
    const { a, b } = picker.sel;
    const chunk = value.slice(a, b);
    // пробелы по краям выделения остаются снаружи ссылки
    const lead = picker.editing ? "" : chunk.match(/^\s*/)![0];
    const tail = picker.editing ? "" : chunk.length > lead.length ? chunk.match(/\s*$/)![0] : "";
    const text = lead + linkMarkup(key, label) + tail;
    setPicker(null);
    commit(value.slice(0, a) + text + value.slice(b), a + text.length);
  };

  const unlinkIt = (label: string) => {
    if (!picker) return;
    const { a, b } = picker.sel;
    setPicker(null);
    commit(value.slice(0, a) + label + value.slice(b), a + label.length);
  };

  const closePicker = () => {
    setPicker(null);
    const r = saved.current;
    if (r && root.current) {
      root.current.focus({ preventScroll: true });
      const s = getSelection();
      s?.removeAllRanges();
      s?.addRange(r);
    }
  };

  /* ---------- цитата: >> текст / >> — кто сказал ---------- */
  const [quote, setQuote] = useState<{ a: number; b: number; text: string; who: string; custom: string; top: number; editing: boolean } | null>(null);

  const openQuote = () => {
    if (tab !== "edit") setTab("edit");
    const { a, b } = selection();
    // курсор внутри готовой цитаты — правим её
    const start = value.lastIndexOf("\n\n", a - 1) + 1 || 0;
    const endRaw = value.indexOf("\n\n", b);
    const end = endRaw < 0 ? value.length : endRaw;
    const block = value.slice(start ? start + 1 : 0, end);
    const s0 = start ? start + 1 : 0;
    const top = topFor(saved.current);
    if (block.trimStart().startsWith(">>")) {
      const lines = block.split("\n").map((l) => l.replace(/^\s*>>?\s?/, ""));
      const last = lines[lines.length - 1].trim();
      const by = lines.length > 1 ? last.match(/^[—–-]\s*(.+)$/) : null;
      const text = (by ? lines.slice(0, -1) : lines).join("\n").trim();
      const author = by ? by[1].trim() : "";
      const card = author.match(/^\[\[([a-z0-9-]+)(?:\|[^\]]*)?\]\]$/);
      setQuote({ a: s0, b: end, text, who: card ? `card:${card[1]}` : author ? "custom" : "", custom: card ? "" : author, top, editing: true });
      return;
    }
    setQuote({ a, b, text: value.slice(a, b).trim(), who: "", custom: "", top, editing: false });
  };

  const applyQuote = (remove = false) => {
    if (!quote) return;
    const { a, b } = quote;
    const lines = quote.text.split("\n").map((l) => l.trim()).filter(Boolean);
    setQuote(null);
    if (remove) {
      // «Убрать оформление» — остаётся обычный абзац
      return commit(value.slice(0, a) + lines.join(" ") + value.slice(b), a + lines.join(" ").length);
    }
    if (!lines.length) return;
    const who = quote.who === "custom" ? quote.custom.trim() : quote.who ? linkMarkup(quote.who) : "";
    const body = [...lines.map((l) => ">> " + l), ...(who ? [`>> — ${who}`] : [])].join("\n");
    const before = value.slice(0, a);
    const after = value.slice(b);
    const pre = quote.editing || before === "" ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const post = quote.editing || after === "" ? "" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    commit(before + pre + body + post + after, a + pre.length + body.length);
  };

  const cards = Object.entries(refs)
    .filter(([, r]) => r.kind === "card")
    .sort(([, x], [, y]) => x.name.localeCompare(y.name, "ru"));

  const insertNote = () => {
    if (tab !== "edit") setTab("edit");
    const { a, b } = selection();
    const sel = value.slice(a, b);
    const before = value.slice(0, a);
    const after = value.slice(b);
    // примечание — отдельный абзац: отделяем его пустыми строками
    const pre = before === "" ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const post = after === "" ? "" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    const body = sel.trim()
      ? sel
          .trim()
          .split("\n")
          .map((l) => "> " + l)
          .join("\n")
      : "> Примечание: ";
    commit(before + pre + body + post + after, a + pre.length + body.length);
  };

  const keep = (e: React.MouseEvent) => e.preventDefault(); // не терять выделение при нажатии на кнопку

  return (
    <div className={"ed-field " + (props.className || "")}>
      <span>{props.label}</span>
      <div className="ed-toolbar">
        <button type="button" className={"ed-tab" + (tab === "edit" ? " on" : "")} onClick={() => setTab("edit")}>
          Текст
        </button>
        {props.preview && (
          <button type="button" className={"ed-tab" + (tab === "preview" ? " on" : "")} onClick={() => setTab("preview")}>
            Как будет выглядеть
          </button>
        )}
        <button
          type="button"
          className={"ed-tab" + (tab === "raw" ? " on" : "")}
          onClick={() => setTab("raw")}
          title="Тот же текст с разметкой ссылок: [[адрес|слова]]"
        >
          Разметка
        </button>
        <span className="ed-spacer" />
        {tab === "edit" && (
          <>
            <button
              type="button"
              className="ed-tool"
              onMouseDown={keep}
              onClick={openPicker}
              title="Выделите слово или фразу и нажмите — они станут ссылкой на карточку, раздел, место на карте или страницу. Ctrl+K"
            >
              <span className="ed-tool-link">а</span> Ссылка
            </button>
            {props.quotes && (
              <button type="button" className="ed-tool" onMouseDown={keep} onClick={openQuote} title="Реплика в облачке, как в комиксе. Если что-то выделено — оно станет цитатой; курсор внутри цитаты — поправить её">
                <span className="ed-tool-quote" /> Цитата
              </button>
            )}
            {props.notes && (
              <button type="button" className="ed-tool" onMouseDown={keep} onClick={insertNote} title="Абзац в жёлтой рамке. Если что-то выделено — оно станет примечанием">
                <span className="ed-tool-note" /> Примечание
              </button>
            )}
          </>
        )}
      </div>

      <div className="ed-rich-wrap" ref={wrap}>
        {tab === "edit" && (
          <div
            ref={root}
            className={"ed-rich" + (value ? "" : " is-empty")}
            data-ph={props.placeholder || ""}
            style={{ minHeight: props.minHeight }}
            contentEditable
            suppressContentEditableWarning
            spellCheck
            role="textbox"
            aria-multiline="true"
            aria-label={props.label}
            onInput={onInput}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onDragStart={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            onClick={(e) => {
              const a = (e.target as HTMLElement).closest?.("a.ed-ln") as HTMLElement | null;
              if (a && root.current?.contains(a)) {
                e.preventDefault();
                openLink(a);
              }
            }}
            onBlur={() => {
              // на случай, если браузер что-то вставил без события input
              if (root.current && serialize(root.current) !== value) onInput();
            }}
          />
        )}
        {tab === "raw" && (
          <textarea
            className="ed-raw"
            style={{ minHeight: props.minHeight }}
            value={value}
            spellCheck={false}
            onChange={(e) => {
              rendered.current = null;
              props.onChange(e.target.value);
            }}
          />
        )}
        {tab === "preview" && props.preview && <div className="ed-preview">{props.preview(value)}</div>}

        {quote && tab === "edit" && (
          <div className="ed-pop" style={{ top: quote.top }}>
            <div className="ed-picker ed-quote-form" onKeyDown={(ev) => ev.key === "Escape" && (ev.stopPropagation(), setQuote(null))}>
              <label className="ed-link-label">
                <span>Что говорит</span>
                <textarea autoFocus rows={3} value={quote.text} placeholder="Например: Я больше никогда не попаду домой!" onChange={(ev) => setQuote({ ...quote, text: ev.target.value })} />
              </label>
              <label className="ed-link-label">
                <span>Кто говорит</span>
                <select value={quote.who} onChange={(ev) => setQuote({ ...quote, who: ev.target.value })}>
                  <option value="">— не подписывать —</option>
                  <option value="custom">Написать самому…</option>
                  {cards.map(([key, r]) => (
                    <option key={key} value={key}>
                      {r.name}
                      {r.hint ? ` · ${r.hint}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              {quote.who === "custom" && (
                <input value={quote.custom} placeholder="Например: Старый Питриц, ворчливо" onChange={(ev) => setQuote({ ...quote, custom: ev.target.value })} />
              )}
              <small>Если выбрать карточку, рядом с облачком появится её картинка, а имя станет ссылкой.</small>
              <div className="ed-row">
                {quote.editing && (
                  <button type="button" className="ed-btn ghost" onClick={() => applyQuote(true)}>
                    Убрать облачко
                  </button>
                )}
                <span className="ed-spacer" />
                <button type="button" className="ed-btn ghost" onClick={() => setQuote(null)}>
                  Отмена
                </button>
                <button type="button" className="ed-btn primary" disabled={!quote.text.trim()} onClick={() => applyQuote()}>
                  {quote.editing ? "Сохранить" : "Вставить"}
                </button>
              </div>
            </div>
          </div>
        )}
        {picker && tab === "edit" && (
          <div className="ed-pop" style={{ top: picker.top }}>
            <LinkPicker refs={refs} self={props.self} label={picker.label} editing={picker.editing} onPick={pick} onRemove={unlinkIt} onClose={closePicker} />
          </div>
        )}
      </div>
      {props.hint && <small>{props.hint}</small>}
    </div>
  );
}
