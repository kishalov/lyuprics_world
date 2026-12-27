"use client";
/* Игра сделана на Godot и лежит готовой сборкой в public/game/lupi (собирается
   в репозитории игры: tools/build_web.py). Здесь только рамка: игра качается
   после нажатия «Играть», на телефоне занимает весь экран. */

import { useEffect, useRef, useState } from "react";
import { useFullscreen } from "@/components/karlos/useFullscreen";
import "./lupi.css";

export default function LupiApp() {
  const [playing, setPlaying] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const { full, native, toggle } = useFullscreen(stage, playing);

  // на компьютере рамка выше свободного места — подкручиваем, чтобы игра была видна целиком
  useEffect(() => {
    if (playing) stage.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [playing]);

  if (!playing)
    return (
      <section className="lupi-intro">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/game/lupi-cover.webp" alt="" width={720} height={960} />
        <div>
          <h2>Котёл уже греется</h2>
          <p>Собирайте ингредиенты, варите зелья на заказ и узнавайте, что бывает, если нажимать на котёл слишком часто.</p>
          <p className="lupi-note">Игра скачает около 20 МБ. Прогресс сохраняется в этом браузере.</p>
          <button type="button" className="lupi-go" onClick={() => setPlaying(true)}>
            Играть
          </button>
        </div>
      </section>
    );

  return (
    <div ref={stage} className={`lupi-stage${full ? " full" : ""}`}>
      <div className="lupi-bar">
        <button type="button" onClick={() => setPlaying(false)}>
          Закрыть
        </button>
        {native && (
          <button type="button" className="lupi-fs" onClick={() => void toggle()} aria-pressed={full}>
            {full ? "Свернуть" : "Во весь экран"}
          </button>
        )}
      </div>
      <iframe src="/game/lupi/index.html" title="Алхимическая лаборатория Люпи" allow="autoplay; fullscreen; vibrate" />
    </div>
  );
}
