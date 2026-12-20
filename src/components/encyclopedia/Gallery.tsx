"use client";

/* Галерея внизу карточки: слайдер (листается пальцем, стрелками, точками)
   и просмотр во весь экран по нажатию на картинку. */

import { useCallback, useEffect, useRef, useState } from "react";
import type { GalleryImage } from "@/data/encyclopedia-schema";

export default function Gallery({ images, title, base = "" }: { images: GalleryImage[]; title: string; base?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [full, setFull] = useState<number | null>(null);
  const n = images.length;

  // какой слайд сейчас виден
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const on = () => setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  const go = useCallback((k: number) => {
    const el = track.current;
    if (!el) return;
    const j = (k + n) % n;
    el.scrollTo({ left: j * el.clientWidth, behavior: "smooth" });
  }, [n]);

  // во весь экран: стрелки и Esc
  useEffect(() => {
    if (full === null) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setFull((f) => (f === null ? f : (f + 1) % n));
      else if (e.key === "ArrowLeft") setFull((f) => (f === null ? f : (f - 1 + n) % n));
      else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setFull(null);
      }
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [full, n]);

  if (!n) return null;
  return (
    <section className="gallery" aria-label={`Галерея: ${title}`}>
      <div className="gallery-head">
        <b>Галерея</b>
        {n > 1 && (
          <span>
            {i + 1} / {n}
          </span>
        )}
      </div>
      <div className="gallery-frame">
        <div className="gallery-track" ref={track}>
          {images.map((g, k) => (
            <figure key={g.src + k} className="gallery-slide">
              <button type="button" onClick={() => setFull(k)} aria-label="Открыть во весь экран">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={base + g.src} alt={g.caption || `${title}, картинка ${k + 1}`} loading={k < 2 ? "eager" : "lazy"} draggable={false} />
              </button>
              {g.caption && <figcaption>{g.caption}</figcaption>}
            </figure>
          ))}
        </div>
        {n > 1 && (
          <>
            <button type="button" className="gallery-arrow prev" aria-label="Предыдущая" onClick={() => go(i - 1)}>
              ‹
            </button>
            <button type="button" className="gallery-arrow next" aria-label="Следующая" onClick={() => go(i + 1)}>
              ›
            </button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="gallery-dots">
          {images.map((_, k) => (
            <button key={k} type="button" className={k === i ? "on" : undefined} aria-label={`Картинка ${k + 1}`} onClick={() => go(k)} />
          ))}
        </div>
      )}

      {full !== null && (
        <div className="gallery-full" role="dialog" aria-label="Картинка во весь экран" onClick={(e) => e.target === e.currentTarget && setFull(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={base + images[full].src} alt={images[full].caption || ""} />
          {images[full].caption && <p>{images[full].caption}</p>}
          <button type="button" className="gallery-x" aria-label="Закрыть" onClick={() => setFull(null)}>
            ×
          </button>
          {n > 1 && (
            <>
              <button type="button" className="gallery-arrow prev" aria-label="Предыдущая" onClick={() => setFull((full - 1 + n) % n)}>
                ‹
              </button>
              <button type="button" className="gallery-arrow next" aria-label="Следующая" onClick={() => setFull((full + 1) % n)}>
                ›
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
