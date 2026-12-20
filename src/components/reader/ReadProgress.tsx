"use client";

import { useEffect, useState } from "react";

/** «Читать» или «Продолжить · 34%» — по тому, что запомнил браузер */
export default function ReadProgress({ slug }: { slug: string }) {
  const [pct, setPct] = useState<number | null>(null);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(`lyupriki:read:${slug}`) || "null");
      if (v && v.p > 0) setPct(Math.min(100, Math.max(1, v.pct || 1)));
    } catch {}
  }, [slug]);
  if (pct === null) return <span className="story-btn">Читать</span>;
  if (pct >= 99) return <span className="story-btn">Прочитано · читать снова</span>;
  return (
    <>
      <span className="story-btn">Продолжить</span>
      <span className="story-bar" aria-label={`Прочитано ${pct}%`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <small>{pct}%</small>
    </>
  );
}
