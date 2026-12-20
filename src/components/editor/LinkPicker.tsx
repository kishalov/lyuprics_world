"use client";

/* Окошко «Ссылка»: текст ссылки и куда она ведёт (карточка, раздел, место на карте, страница) */

import { useState } from "react";
import { LINK_KINDS, type LinkKind, type RefKey, type Refs } from "@/data/encyclopedia-schema";

export default function LinkPicker(props: {
  refs: Refs;
  /** на себя не ссылаемся */
  self?: RefKey;
  /** начальный текст ссылки (выделенные слова) */
  label: string;
  /** правим уже готовую ссылку — куда она ведёт сейчас */
  editing: RefKey | null;
  onPick: (key: RefKey, label: string) => void;
  onRemove: (label: string) => void;
  onClose: () => void;
}) {
  const { refs, editing } = props;
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<LinkKind | "all">("all");
  const [label, setLabel] = useState(props.label);

  const q = query.trim().toLowerCase();
  const all = Object.entries(refs)
    .filter(([key, r]) => key !== props.self && (kind === "all" || r.kind === kind) && (!q || r.name.toLowerCase().includes(q) || (r.hint || "").toLowerCase().includes(q)))
    .sort(([, x], [, y]) => x.name.localeCompare(y.name, "ru"));
  const groups = (Object.keys(LINK_KINDS) as LinkKind[])
    .map((k) => ({ kind: k, title: LINK_KINDS[k], items: all.filter(([, r]) => r.kind === k) }))
    .filter((g) => g.items.length);
  const first = groups[0]?.items[0]?.[0];
  const pick = (key: RefKey) => props.onPick(key, label.trim());
  const esc = (ev: React.KeyboardEvent) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      props.onClose();
    }
  };

  return (
    <div className="ed-picker" onMouseDown={(ev) => ev.stopPropagation()}>
      <label className="ed-link-label">
        <span>Текст ссылки</span>
        <input
          autoFocus={!!editing}
          onFocus={(ev) => ev.target.select()}
          value={label}
          placeholder={editing ? refs[editing]?.name : "Слово или фраза; если пусто — название того, на что ссылка"}
          onChange={(ev) => setLabel(ev.target.value.replace(/[[\]|\n]/g, ""))}
          onKeyDown={(ev) => {
            esc(ev);
            if (ev.key === "Enter") {
              ev.preventDefault();
              if (editing) pick(editing);
            }
          }}
        />
      </label>
      {editing && (
        <div className="ed-row ed-editing">
          <span>
            Сейчас ведёт на: <b>{refs[editing]?.name || editing}</b>
            {refs[editing]?.hint && <i> · {refs[editing].hint}</i>}
            {!refs[editing] && <i> · такого уже нет</i>}
          </span>
          <span className="ed-spacer" />
          <button type="button" className="ed-btn primary" onClick={() => pick(editing)}>
            Сохранить
          </button>
          <button type="button" className="ed-btn ghost" onClick={() => props.onRemove(label.trim() || refs[editing]?.name || "")}>
            Убрать ссылку
          </button>
        </div>
      )}
      <div className="ed-row">
        <input
          autoFocus={!editing}
          value={query}
          placeholder={editing ? "Чтобы поменять, куда ведёт ссылка, найдите другое…" : "Куда ведёт: найдите карточку, раздел, место на карте…"}
          onChange={(ev) => setQuery(ev.target.value)}
          onKeyDown={(ev) => {
            esc(ev);
            if (ev.key === "Enter" && first) {
              ev.preventDefault();
              pick(first);
            }
          }}
        />
        <button type="button" className="ed-btn ghost" onClick={props.onClose}>
          Отмена
        </button>
      </div>
      <div className="ed-kinds">
        {(["all", ...Object.keys(LINK_KINDS)] as (LinkKind | "all")[]).map((k) => (
          <button key={k} type="button" className={"ed-tab" + (kind === k ? " on" : "")} onClick={() => setKind(k)}>
            {k === "all" ? "Всё" : LINK_KINDS[k]}
          </button>
        ))}
      </div>
      <ul>
        {groups.map((g) => (
          <li key={g.kind} className="ed-group">
            <div className="ed-group-title">{g.title}</div>
            <ul>
              {g.items.slice(0, 40).map(([key, r]) => (
                <li key={key}>
                  <button type="button" className={key === editing ? "on" : undefined} onClick={() => pick(key)}>
                    <b>{r.name}</b>
                    {r.hint && <i>{r.hint}</i>}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
        {groups.length === 0 && <li className="ed-hint">Ничего не нашлось</li>}
      </ul>
    </div>
  );
}
