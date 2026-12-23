/* =====================================================================
   СЕМИК И ЖИВОЙ САД — МЕНЕДЖЕР КАРТИНОК
   Экран просит спрайт по имени и фазе, а откуда он — ему всё равно:
   сейчас это векторные рисунки из art/, позже — файлы автора.

   КАК ЗАМЕНИТЬ НА СВОЙ РИСУНОК: добавьте строку в SPRITE_FILES, например
     "semik/walk-side": { src: ["/game/semik/semik/walk-side-1.webp", …], w: 2, h: 2.8 }
   src — кадры по порядку (прозрачный фон, персонаж смотрит вправо),
   w и h — размер в клетках, ax / ay — точка опоры (0.5 / 1 — низ посередине).
   Пока файл не загрузился, показывается временный рисунок.

   Имена:  semik/<idle|walk|hop|joy>-<down|up|side>
           creature/<id существа>/<walk|rest|crouch|jump|under|up|gather|rain|friend>
           plant/<id растения>          trail/sprout
   ===================================================================== */

import { getCreature } from "@/semik/config/creatures";
import { getPlant } from "@/semik/config/plants";
import { CREATURE_ART } from "./art/creatures";
import { PLANT_ART, drawSprout } from "./art/plants";
import type { Pen } from "./art/pen";
import { drawSemik, type SemikPose, type SemikView } from "./art/semik";

export interface SpriteFile {
  src: string[];
  w: number;
  h: number;
  ax?: number;
  ay?: number;
}

export const SPRITE_FILES: Record<string, SpriteFile> = {};

interface Sprite {
  w: number;
  h: number;
  ax: number;
  ay: number;
  frames: number;
  draw: (g: Pen, p: number) => void;
}

export interface Bitmap {
  img: CanvasImageSource;
  /** размер и точка опоры в клетках */
  w: number;
  h: number;
  ax: number;
  ay: number;
}

/** запас вокруг рисунка в клетках — на контур и размах */
const PAD = 0.3;

function vector(key: string): Sprite | null {
  const [group, a, b] = key.split("/");
  const make = (w: number, h: number, frames: number, draw: Sprite["draw"]): Sprite => {
    const W = w + PAD * 2;
    const H = h + PAD * 2;
    return { w: W, h: H, ax: 0.5, ay: (h + PAD) / H, frames, draw };
  };
  if (group === "semik") {
    const [pose, view] = a.split("-") as [SemikPose, SemikView];
    return make(1.9, 2.75, pose === "idle" ? 12 : 10, (g, p) => drawSemik(g, view, pose, p));
  }
  if (group === "creature") {
    const def = getCreature(a);
    const art = CREATURE_ART[def.kind];
    return make(art.w, art.h, b === "rest" ? 6 : 10, (g, p) => art.draw(g, def.c, p, b === "friend", b));
  }
  if (group === "plant") {
    const def = getPlant(a);
    const art = def && PLANT_ART[def.shape];
    if (!art) return null;
    const c: [string, string, string] = [def.c[0], def.c[1] || def.c[0], def.c[2] || def.c[1] || def.c[0]];
    return make(art.w, art.h, 1, (g) => art.draw(g, c));
  }
  if (key === "trail/sprout") return make(0.9, 0.7, 1, (g) => drawSprout(g));
  return null;
}

export class Assets {
  private scale = 0;
  private cache = new Map<string, Bitmap>();
  private defs = new Map<string, Sprite | null>();
  private files = new Map<string, HTMLImageElement[]>();

  constructor() {
    for (const [key, f] of Object.entries(SPRITE_FILES))
      this.files.set(
        key,
        f.src.map((src) => Object.assign(new Image(), { src })),
      );
  }

  /** пикселей в клетке; при смене размера экрана рисунки перерисуются чётко */
  setScale(px: number) {
    const k = Math.max(4, Math.round(px));
    if (k === this.scale) return;
    this.scale = k;
    this.cache.clear();
  }

  /** phase — 0…1, какой момент анимации */
  get(key: string, phase = 0): Bitmap | null {
    const file = SPRITE_FILES[key];
    const imgs = this.files.get(key);
    if (file && imgs) {
      const img = imgs[Math.floor(phase * imgs.length) % imgs.length];
      if (img.complete && img.naturalWidth) return { img, w: file.w, h: file.h, ax: file.ax ?? 0.5, ay: file.ay ?? 1 };
    }
    let def = this.defs.get(key);
    if (def === undefined) this.defs.set(key, (def = vector(key)));
    if (!def) return null;
    const n = Math.floor((((phase % 1) + 1) % 1) * def.frames);
    const id = `${key}#${n}`;
    const hit = this.cache.get(id);
    if (hit) return hit;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(def.w * this.scale);
    cv.height = Math.ceil(def.h * this.scale);
    const g = cv.getContext("2d")!;
    g.setTransform(this.scale / 100, 0, 0, this.scale / 100, def.ax * def.w * this.scale, def.ay * def.h * this.scale);
    g.lineCap = g.lineJoin = "round";
    def.draw(g, n / def.frames);
    const bmp: Bitmap = { img: cv, w: def.w, h: def.h, ax: def.ax, ay: def.ay };
    this.cache.set(id, bmp);
    return bmp;
  }
}
