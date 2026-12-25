"use client";
/* Громкость музыки и звуков */

import { useEffect, useRef } from "react";
import { LOUD, type Volume } from "./audio";

export default function SoundPanel({ volume, onChange, onClose }: { volume: Volume; onChange: (v: Volume) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const silent = !volume.music && !volume.sfx;
  return (
    <div className="kar-bag" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="kar-inv kar-sound" role="dialog" aria-modal="true" aria-label="Звук" tabIndex={-1} ref={box}>
        <div className="kar-inv-head">
          <h2>Звук</h2>
          <button type="button" className="kar-ico" onClick={onClose} aria-label="Закрыть">
            <svg viewBox="0 0 24 24"><path d="M6 6 L18 18 M18 6 L6 18" /></svg>
          </button>
        </div>
        {([["music", "Музыка"], ["sfx", "Звуки"]] as const).map(([id, name]) => (
          <label key={id}>
            <span>{name}</span>
            <input type="range" min={0} max={100} value={Math.round(volume[id] * 100)} onChange={(e) => onChange({ ...volume, [id]: Number(e.target.value) / 100 })} />
          </label>
        ))}
        <button type="button" className="game-btn" onClick={() => onChange(silent ? LOUD : { music: 0, sfx: 0 })}>
          {silent ? "Включить" : "Выключить всё"}
        </button>
      </div>
    </div>
  );
}
