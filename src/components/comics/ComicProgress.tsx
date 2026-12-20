"use client";

import { useEffect, useState } from "react";

/** «Читать» / «Продолжить · стр. 4» / «Прочитано» — по тому, что запомнил браузер */
export default function ComicProgress({ slug, pages }: { slug: string; pages: number }) {
  const [pos, setPos] = useState<{ p: number; done?: boolean } | null>(null);
  useEffect(() => {
    try {
      setPos(JSON.parse(localStorage.getItem(`lyupriki:comic:${slug}`) || "null"));
    } catch {}
  }, [slug]);
  if (!pos || (!pos.done && pos.p <= 0)) return <span className="story-btn">Читать</span>;
  if (pos.done) return <span className="story-btn">Прочитано · читать снова</span>;
  const pct = Math.round(((pos.p + 1) / pages) * 100);
  return (
    <>
      <span className="story-btn">Продолжить</span>
      <span className="story-bar" aria-label={`Прочитано ${pct}%`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <small>
        {pos.p + 1} из {pages}
      </small>
    </>
  );
}
