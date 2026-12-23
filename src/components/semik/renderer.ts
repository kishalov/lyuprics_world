/* =====================================================================
   СЕМИК И ЖИВОЙ САД — РИСОВАНИЕ (canvas)
   Читает состояние игры и события, но ничего в них не меняет.
   Порядок: заросли и земля → норки и дорожка → сад с низкими растениями →
   высокие растения, существа и Семик по глубине → погода → частицы.
   ===================================================================== */

import { getPlant } from "@/semik/config/plants";
import { TUNE, type Creature } from "@/semik/creatures";
import { semikPos, type GameEvent, type GameState } from "@/semik/engine";
import { GARDEN } from "@/semik/grid";
import { plantCell, type Planting } from "@/semik/planting";
import { cellHash } from "@/semik/random";
import { INK } from "./art/pen";
import type { Assets, Bitmap } from "./assets";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

/** поля вокруг сетки в клетках: сверху больше, чтобы помещались головы */
const MARGIN = { x: 0.9, top: 1.7, bottom: 0.9 };
/** рост: волна бежит от Семика, секунд на клетку (но вся волна — не дольше MAX_WAVE) */
const WAVE = 0.05;
const MAX_WAVE = 1.5;
const GROUND_T = 0.4;
const PLANT_T = 0.55;

interface Plant extends Planting {
  cell: number;
  /** качнулось: сила и когда */
  bend: number;
}

interface Particle {
  kind: "petal" | "heart" | "dust" | "drop";
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  full: number;
  size: number;
  color: string;
  spin: number;
}

interface Mote {
  x: number;
  y: number;
  a: number;
  k: number;
}

const back = (t: number) => {
  const k = t - 1;
  return 1 + 2.4 * k * k * k + 1.4 * k * k;
};
const clamp = (n: number) => Math.max(0, Math.min(1, n));

export class GardenRenderer {
  private ctx: Ctx;
  private W = 0;
  private H = 0;
  /** пикселей в клетке и начало сетки */
  private u = 20;
  private ox = 0;
  private oy = 0;
  private clock = 0;
  private s: GameState | null = null;
  /** когда каждая клетка начинает расти; Infinity — ещё не сад */
  private born = new Float32Array(0);
  private growUntil = 0;
  private plants: Plant[] = [];
  private soil: HTMLCanvasElement | null = null;
  private meadow: HTMLCanvasElement | null = null;
  private glows = new Map<string, HTMLCanvasElement>();
  private parts: Particle[] = [];
  private motes: Mote[] = [];
  private sproutAt = new Map<number, number>();
  private wilting: { cell: number; at: number }[] = [];
  private burrow: { x: number; y: number; at: number }[] = [];
  private joyUntil = 0;
  private walkPhase = 0;
  private calm: boolean;
  /** чёткость: если устройство не успевает, снижается ступенями */
  private quality = 1;
  private slow = 0;

  constructor(
    private cv: HTMLCanvasElement,
    private assets: Assets,
  ) {
    this.ctx = cv.getContext("2d")!;
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /** начать показывать другой сад; всё, что уже выросло, — сразу на месте */
  attach(s: GameState) {
    this.s = s;
    this.born = new Float32Array(s.grid.cells.length).fill(Infinity);
    this.plants = [];
    this.parts = [];
    this.wilting = [];
    this.burrow = [];
    this.sproutAt.clear();
    this.growUntil = 0;
    this.joyUntil = 0;
    const cells: number[] = [];
    s.grid.cells.forEach((c, i) => {
      if (c === GARDEN) {
        this.born[i] = -99;
        cells.push(i);
      }
    });
    this.addPlants(cells);
    this.motes = Array.from({ length: 26 }, (_, i) => ({ x: cellHash(7, i) * s.grid.w, y: cellHash(8, i) * s.grid.h, a: cellHash(9, i) * TAU, k: 0.5 + cellHash(10, i) }));
    this.layout();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1) * this.quality;
    const w = Math.round(this.cv.clientWidth * dpr);
    const h = Math.round(this.cv.clientHeight * dpr);
    if (!w || !h || (w === this.W && h === this.H)) return;
    this.W = this.cv.width = w;
    this.H = this.cv.height = h;
    this.layout();
  }

  private layout() {
    const s = this.s;
    if (!s || !this.W) return;
    this.u = Math.min(this.W / (s.grid.w + MARGIN.x * 2), this.H / (s.grid.h + MARGIN.top + MARGIN.bottom));
    this.ox = (this.W - this.u * s.grid.w) / 2;
    this.oy = (this.H - this.u * (s.grid.h + MARGIN.top + MARGIN.bottom)) / 2 + this.u * MARGIN.top;
    this.assets.setScale(this.u);
    this.glows.clear();
    this.soil = this.meadow = null;
  }

  /** точка на странице → клетка (дробная) */
  toCell(clientX: number, clientY: number) {
    const r = this.cv.getBoundingClientRect();
    const k = this.W / r.width;
    return { x: ((clientX - r.left) * k - this.ox) / this.u, y: ((clientY - r.top) * k - this.oy) / this.u };
  }

  /** сколько на самом деле прошло между кадрами: долго медленно — рисуем чуть менее чётко */
  pace(ms: number) {
    if (ms > 200) return;
    this.slow = this.slow * 0.97 + (ms > 27 ? 0.03 : 0);
    if (this.slow > 0.75 && this.quality > 0.5) {
      this.quality -= 0.25;
      this.slow = 0;
    }
  }

  /* ---------- события ---------- */

  handle(events: GameEvent[]) {
    const s = this.s!;
    const { w } = s.grid;
    const mid = (c: number) => ({ x: (c % w) + 0.5, y: ((c / w) | 0) + 0.5 });
    for (const e of events) {
      if (e.t === "sprout") {
        this.sproutAt.set(e.cell, this.clock);
        const p = mid(e.cell);
        this.burst("dust", p.x, p.y + 0.2, 2, s.biome.soil[2]);
      } else if (e.t === "rewind") {
        this.sproutAt.delete(e.cell);
        this.wilting.push({ cell: e.cell, at: this.clock });
      } else if (e.t === "wilt") {
        e.cells.forEach((c, i) => {
          this.wilting.push({ cell: c, at: this.clock + (e.cells.length - i) * 0.012 });
          this.sproutAt.delete(c);
          const p = mid(c);
          if (i % 2 === 0) this.burst("petal", p.x, p.y, 1, "#8fdca0");
        });
      } else if (e.t === "bloom") {
        let far = 1;
        const d = e.cells.map((c) => {
          const p = mid(c);
          const k = Math.hypot(p.x - e.x - 0.5, p.y - e.y - 0.5);
          far = Math.max(far, k);
          return k;
        });
        const k = Math.min(WAVE, MAX_WAVE / far);
        e.cells.forEach((c, i) => {
          this.born[c] = this.clock + d[i] * k + cellHash(s.seed, c, 40) * 0.12;
          this.growUntil = Math.max(this.growUntil, this.born[c] + 0.3 + PLANT_T);
          this.sproutAt.delete(c);
        });
        this.addPlants(e.cells);
        const colors = [s.biome.garden[1], "#fffaf0", "#f6d55c", "#f3a9b8"];
        for (let i = 0; i < Math.min(26, e.cells.length); i++) {
          const p = mid(e.cells[(Math.random() * e.cells.length) | 0]);
          this.burst("petal", p.x, p.y, 1, colors[i % 4]);
        }
        if (e.cells.length > 12) this.joyUntil = this.clock + 0.9;
      } else if (e.t === "tame") {
        for (let i = 0; i < 7; i++) this.burst("heart", e.x + (Math.random() - 0.5) * 0.8, e.y - 0.8, 1, i % 3 ? "#e8707c" : "#f3a9b8");
        this.joyUntil = this.clock + 1.1;
      } else if (e.t === "play") {
        // приручённый возится с растением рядом: оно качается, летят лепестки
        for (const p of this.plants) if (Math.hypot(p.x - e.x, p.y - e.y) < 1.3) p.bend = 1;
        this.burst("petal", e.x, e.y - 0.5, 3, "#fffaf0");
        if (Math.random() < 0.4) this.burst("heart", e.x, e.y - 1, 1, "#e8707c");
      } else if (e.t === "land") this.burst("dust", e.x, e.y, e.tamed ? 2 : 5, e.tamed ? s.biome.garden[1] : s.biome.soil[2]);
      else if (e.t === "wet") this.burst("drop", e.x, e.y, 6, "#7db4dc");
      else if (e.t === "win") {
        this.joyUntil = this.clock + 6;
        for (let i = 0; i < 60; i++) this.burst("petal", Math.random() * w, Math.random() * s.grid.h, 1, ["#f3a9b8", "#f6d55c", "#fffaf0", "#b9a8ff"][i % 4]);
      }
    }
  }

  private burst(kind: Particle["kind"], x: number, y: number, n: number, color: string) {
    if (this.parts.length > 240) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const v = kind === "heart" ? 0.5 : 0.6 + Math.random() * 1.4;
      const full = kind === "heart" ? 1.2 + Math.random() * 0.5 : kind === "petal" ? 1.1 + Math.random() : 0.45 + Math.random() * 0.3;
      this.parts.push({
        kind, x, y, color, full, life: full,
        vx: Math.cos(a) * v,
        vy: kind === "heart" ? -1.1 - Math.random() * 0.5 : Math.sin(a) * v * 0.6 - (kind === "petal" ? 1.6 : 1.2),
        g: kind === "heart" ? 0.2 : kind === "petal" ? 1.7 : 5,
        size: (kind === "heart" ? 0.26 : kind === "petal" ? 0.15 : 0.1) * (0.8 + Math.random() * 0.5),
        spin: Math.random() * TAU,
      });
    }
  }

  private addPlants(cells: number[]) {
    const s = this.s!;
    for (const c of cells) for (const p of plantCell(s.biome, s.seed, s.grid.w, s.grid.h, c)) this.plants.push({ ...p, cell: c, bend: 0 });
    this.plants.sort((a, b) => a.y - b.y);
    this.meadow = null;
  }

  /* ---------- слои, которые рисуются один раз ---------- */

  private canvas() {
    const c = document.createElement("canvas");
    c.width = this.W;
    c.height = this.H;
    return c;
  }

  private drawSoil() {
    const s = this.s!;
    const { w, h } = s.grid;
    const b = s.biome;
    const cv = (this.soil = this.canvas());
    const g = cv.getContext("2d")!;
    const u = this.u;
    g.lineCap = g.lineJoin = "round";
    // заросли вокруг
    g.fillStyle = b.hedge[0];
    g.fillRect(0, 0, this.W, this.H);
    g.setTransform(u, 0, 0, u, this.ox, this.oy);
    const x0 = -this.ox / u;
    const y0 = -this.oy / u;
    const x1 = x0 + this.W / u;
    const y1 = y0 + this.H / u;
    let n = 0;
    for (let y = y0; y < y1; y += 1.15)
      for (let x = x0 + (n % 2) * 0.7; x < x1; x += 1.5) {
        const r = cellHash(5, n++);
        g.beginPath();
        g.arc(x + r * 0.6, y + cellHash(6, n) * 0.6, 0.34 + r * 0.16, Math.PI * 1.02, Math.PI * 1.85);
        g.strokeStyle = r > 0.45 ? b.hedge[1] : INK;
        g.globalAlpha = r > 0.45 ? 1 : 0.35;
        g.lineWidth = 0.075;
        g.stroke();
      }
    g.globalAlpha = 1;
    // поляна с неровным краем: кружки по периметру
    const edge = (grow: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.rect(-0.05, -0.05, w + 0.1, h + 0.1);
      g.fill();
      g.beginPath();
      const put = (x: number, y: number, i: number) => {
        const r = 0.52 + cellHash(3, i) * 0.16 + grow;
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, TAU);
      };
      for (let i = 0; i <= w; i++) put(i, 0.18, i), put(i, h - 0.18, i + 100);
      for (let i = 0; i <= h; i++) put(0.18, i, i + 200), put(w - 0.18, i, i + 300);
      g.fill();
    };
    edge(0.09, INK);
    edge(0, b.soil[0]);
    // пятна, камешки, штрихи — только внутри поляны
    g.beginPath();
    g.rect(-0.1, -0.1, w + 0.2, h + 0.2);
    g.clip();
    for (let i = 0; i < w * h; i++) {
      const r = cellHash(s.seed, i, 60);
      const x = (i % w) + cellHash(s.seed, i, 61);
      const y = ((i / w) | 0) + cellHash(s.seed, i, 62);
      if (r < 0.09) {
        g.fillStyle = b.soil[1];
        g.beginPath();
        g.ellipse(x, y, 0.7 + r * 6, 0.35 + r * 3, 0, 0, TAU);
        g.fill();
      } else if (r > 0.95) {
        g.fillStyle = b.soil[1];
        g.strokeStyle = b.soil[2];
        g.lineWidth = 0.06;
        g.beginPath();
        g.ellipse(x, y, 0.17, 0.12, 0, 0, TAU);
        g.fill();
        g.stroke();
      } else if (r > 0.87) {
        g.strokeStyle = b.soil[2];
        g.lineWidth = 0.055;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 0.3, y - 0.04);
        if (r > 0.91) {
          g.moveTo(x + 0.12, y + 0.16);
          g.lineTo(x + 0.34, y + 0.13);
        }
        g.stroke();
      }
    }
  }

  /** земля сада: пухлые кружки сливаются в одну поляну с волнистым краем */
  private drawGround(g: Ctx, only: ((cell: number) => number) | null) {
    const s = this.s!;
    const { w, cells } = s.grid;
    const [main, light, dark] = s.biome.garden;
    const pass = (color: string, grow: number, dy: number) => {
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < cells.length; i++) {
        const k = only ? only(i) : cells[i] === GARDEN ? 1 : 0;
        if (k <= 0) continue;
        const r = (0.72 + cellHash(s.seed, i, 50) * 0.1 + grow) * k;
        const x = (i % w) + 0.5;
        const y = ((i / w) | 0) + 0.5 + dy;
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, TAU);
      }
      g.fill();
    };
    pass(INK, 0.08, 0.05);
    pass(dark, 0, 0.05);
    pass(main, -0.02, -0.12);
    g.fillStyle = light;
    g.beginPath();
    for (let i = 0; i < cells.length; i++) {
      const k = only ? only(i) : cells[i] === GARDEN ? 1 : 0;
      const r = cellHash(s.seed, i, 51);
      if (k <= 0 || r > 0.3) continue;
      const x = (i % w) + 0.5;
      const y = ((i / w) | 0) + 0.4;
      const rx = (0.3 + r) * k;
      g.moveTo(x + rx, y);
      g.ellipse(x, y, rx, rx * 0.5, 0, 0, TAU);
    }
    g.fill();
  }

  private drawMeadow() {
    const cv = (this.meadow = this.canvas());
    const g = cv.getContext("2d")!;
    g.setTransform(this.u, 0, 0, this.u, this.ox, this.oy);
    this.drawGround(g, null);
    for (const p of this.plants) if (p.low) this.sprite(g, `plant/${p.id}`, 0, p.x, p.y, p.scale, p.scale, p.flip);
    // мелочь светится ровно — это тоже можно запечь
    g.globalCompositeOperation = "lighter";
    for (const p of this.plants) {
      const c = p.low && getPlant(p.id)?.glow;
      if (c) this.glow(g, c, p.x, p.y - 0.15, 0.7, 0.26);
    }
  }

  /* ---------- мелочи ---------- */

  private sprite(g: Ctx, key: string, phase: number, x: number, y: number, sx = 1, sy = sx, flip = false, skew = 0) {
    const b: Bitmap | null = this.assets.get(key, phase);
    if (!b) return;
    // матрицу считаем сами: растений сотни, save/restore на каждое — дорого для телефона
    const u = this.u;
    const kx = flip ? -sx : sx;
    g.setTransform(u * kx, 0, u * skew * sy, u * sy, this.ox + u * x, this.oy + u * y);
    g.drawImage(b.img, -b.w * b.ax, -b.h * b.ay, b.w, b.h);
    g.setTransform(u, 0, 0, u, this.ox, this.oy);
  }

  private glow(g: Ctx, color: string, x: number, y: number, r: number, a: number) {
    let cv = this.glows.get(color);
    if (!cv) {
      cv = document.createElement("canvas");
      cv.width = cv.height = 64;
      const c = cv.getContext("2d")!;
      const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, color);
      grad.addColorStop(1, `${color}00`);
      c.fillStyle = grad;
      c.fillRect(0, 0, 64, 64);
      this.glows.set(color, cv);
    }
    g.globalAlpha = a;
    g.drawImage(cv, x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }

  private shadow(g: Ctx, x: number, y: number, rx: number, a = 0.2) {
    g.fillStyle = `rgba(40, 18, 14, ${a})`;
    g.beginPath();
    g.ellipse(x, y, rx, rx * 0.38, 0, 0, TAU);
    g.fill();
  }

  /* ---------- кадр ---------- */

  frame(dt: number) {
    const s = this.s;
    if (!s) return;
    this.resize();
    if (!this.W) return;
    this.clock += dt;
    const now = this.clock;
    const g = this.ctx;
    const growing = now < this.growUntil;
    if (!this.soil) this.drawSoil();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.soil!, 0, 0);
    g.setTransform(this.u, 0, 0, this.u, this.ox, this.oy);
    g.lineCap = g.lineJoin = "round";

    this.drawBurrows(g, dt);
    this.drawTrailPath(g);

    if (growing) {
      this.meadow = null;
      this.drawGround(g, (i) => {
        const t = (now - this.born[i]) / GROUND_T;
        return t <= 0 ? 0 : t >= 1 ? 1 : back(t);
      });
      for (const p of this.plants) {
        if (!p.low) continue;
        const t = (now - this.born[p.cell] - 0.18) / PLANT_T;
        if (t <= 0) continue;
        const k = t >= 1 ? 1 : back(t);
        this.sprite(g, `plant/${p.id}`, 0, p.x, p.y, p.scale * k, p.scale * k, p.flip);
      }
    } else {
      if (!this.meadow) this.drawMeadow();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.meadow!, 0, 0);
      g.setTransform(this.u, 0, 0, this.u, this.ox, this.oy);
    }

    this.drawRain(g, true);
    this.drawStanding(g, dt);
    if (s.biome.night) this.drawNight(g);
    this.drawRain(g, false);
    this.drawAmbient(g, dt);
    this.drawParticles(g, dt);
  }

  private drawBurrows(g: Ctx, dt: number) {
    const s = this.s!;
    for (const c of s.creatures) {
      if (c.kind !== "mole" || c.tamed || c.mode !== "under" || !dt) continue;
      const last = this.burrow[this.burrow.length - 1];
      if (!this.burrow.some((b) => this.clock - b.at < 0.3 && Math.hypot(b.x - c.x, b.y - c.y) < 0.34) || !last) this.burrow.push({ x: c.x, y: c.y, at: this.clock });
    }
    this.burrow = this.burrow.filter((b) => this.clock - b.at < 2.6);
    const each = (f: (b: { x: number; y: number }, k: number) => void) => this.burrow.forEach((b) => f(b, clamp((2.6 - (this.clock - b.at)) / 1.2)));
    for (const [col, r, dy] of [[s.biome.soil[2], 0.34, 0.05], [s.biome.soil[1], 0.27, -0.02]] as const) {
      g.fillStyle = col;
      g.beginPath();
      each((b, k) => {
        g.moveTo(b.x + r * k, b.y + dy);
        g.ellipse(b.x, b.y + dy, r * k, r * 0.62 * k, 0, 0, TAU);
      });
      g.fill();
    }
  }

  private drawTrailPath(g: Ctx) {
    const s = this.s!;
    if (!s.trail.length) return;
    const { w } = s.grid;
    const p = semikPos(s);
    g.beginPath();
    s.trail.forEach((c, i) => {
      const x = (c % w) + 0.5;
      const y = ((c / w) | 0) + 0.55;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    if (s.semik.entered) g.lineTo(p.x, p.y + 0.05);
    g.strokeStyle = s.biome.soil[2];
    g.lineWidth = 0.62;
    g.stroke();
    g.strokeStyle = s.biome.garden[1];
    g.globalAlpha = 0.55;
    g.lineWidth = 0.42;
    g.stroke();
    g.globalAlpha = 1;
  }

  /** всё, что стоит на земле, — от дальнего к ближнему */
  private drawStanding(g: Ctx, dt: number) {
    const s = this.s!;
    const now = this.clock;
    const { w } = s.grid;
    const m = semikPos(s);
    const list: { y: number; draw: () => void }[] = [];

    // ростки на дорожке
    for (const c of s.trail) {
      const x = (c % w) + 0.5;
      const y = ((c / w) | 0) + 0.72;
      const t = (now - (this.sproutAt.get(c) ?? 0)) / 0.35;
      list.push({ y: y - 0.15, draw: () => this.sprite(g, "trail/sprout", 0, x, y, t >= 1 ? 1 : back(clamp(t)), undefined, c % 2 === 0, Math.sin(now * 2 + c) * 0.08) });
    }
    this.wilting = this.wilting.filter((q) => now - q.at < 0.5);
    for (const q of this.wilting) {
      const k = 1 - clamp((now - q.at) / 0.5);
      list.push({ y: ((q.cell / w) | 0) + 0.7, draw: () => this.sprite(g, "trail/sprout", 0, (q.cell % w) + 0.5, ((q.cell / w) | 0) + 0.72, 1, k, false, (1 - k) * 0.9) });
    }

    // растения: качаются от ветра и гнутся, когда рядом кто-то идёт
    const walkers = [...s.creatures.filter((c) => c.tamed && c.kind !== "cloud"), m];
    const gust = s.wind.x * 0.07;
    for (const p of this.plants) {
      if (p.low) continue;
      const t = (now - this.born[p.cell] - 0.28) / PLANT_T;
      if (t <= 0) continue;
      const k = p.scale * (t >= 1 ? 1 : back(t));
      let skew = this.calm ? 0 : Math.sin(now * 1.5 + p.x * 0.7 + p.y * 0.4) * 0.045 + gust * (1 + Math.sin(now * 7 + p.x) * 0.25);
      for (const q of walkers) {
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        if (dx * dx + dy * dy < 0.8) p.bend = Math.max(p.bend, 0.5);
      }
      if (p.bend > 0) {
        skew += Math.sin(now * 13 + p.x * 3) * 0.22 * p.bend;
        p.bend = Math.max(0, p.bend - dt * 1.1);
      }
      // растение прямо перед Семиком становится полупрозрачным, чтобы его не терять
      const veil = p.y > m.y + 0.3 && p.y < m.y + 2 && Math.abs(p.x - m.x) < 0.9;
      list.push({
        y: p.y,
        draw: () => {
          if (veil) g.globalAlpha = 0.45;
          this.sprite(g, `plant/${p.id}`, 0, p.x, p.y, k * 1.15, k * 1.15, p.flip, -skew);
          g.globalAlpha = 1;
        },
      });
    }

    for (const c of s.creatures) if (c.kind !== "cloud") list.push({ y: c.y, draw: () => this.drawCreature(g, c) });
    list.push({ y: m.y + 0.02, draw: () => this.drawHero(g, dt, m) });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) it.draw();
    for (const c of s.creatures) if (c.kind === "cloud") this.drawCreature(g, c);
  }

  private drawCreature(g: Ctx, c: Creature) {
    const now = this.clock;
    const done = c.full ? clamp(1 - c.t / c.full) : 0;
    const speed = { snail: 0.9, hopper: 0.8, puff: 1.3, mole: 1.4, cloud: 0.5 }[c.kind];
    let phase = now * speed; // свой ритм у каждого вида
    let lift = 0;
    let state: string = c.mode;
    if (c.mode === "jump") {
      lift = Math.sin(done * Math.PI) * 1.3;
      phase = done * 0.99;
    } else if (c.mode === "crouch") phase = done * 0.99;
    if (c.tamed) {
      // дружелюбный вид; отдыхая — подпрыгивает от радости
      state = "friend";
      if (c.mode === "rest" && c.kind !== "hopper") lift = Math.abs(Math.sin(now * 5)) * 0.12;
    }
    if (c.kind === "cloud") {
      const y = c.y - 1.5;
      this.shadow(g, c.x, c.y + 0.1, c.mode === "gather" && !c.tamed ? 1.6 + Math.sin(now * 9) * 0.1 : 1.1, c.mode === "gather" && !c.tamed ? 0.22 : 0.12);
      if (c.tamed) g.globalAlpha = 0.92;
      this.sprite(g, `creature/${c.id}/${state}`, phase, c.x, y, 1.4, 1.4, c.face < 0);
      g.globalAlpha = 1;
      return;
    }
    const y = c.y + 0.3;
    if (c.mode !== "under" || c.tamed) this.shadow(g, c.x, y, 0.5 - lift * 0.14);
    // место, куда прыгнет попрыгунчик
    if (c.mode === "jump" && c.jump && !c.tamed) {
      g.strokeStyle = "rgba(74, 29, 24, .45)";
      g.lineWidth = 0.07;
      g.setLineDash([0.18, 0.16]);
      g.beginPath();
      g.ellipse(c.jump.x1, c.jump.y1 + 0.3, 0.5, 0.24, 0, 0, TAU);
      g.stroke();
      g.setLineDash([]);
    }
    const rise = c.mode === "up" && !c.tamed ? back(clamp(done * 5)) * (done > 0.88 ? clamp((1 - done) / 0.12) : 1) : 1;
    const big = 1.4;
    if (c.mode === "up" && !c.tamed && rise < 0.98) this.sprite(g, `creature/${c.id}/under`, 0, c.x, y, 1);
    this.sprite(g, `creature/${c.id}/${state}`, phase, c.x, y - lift, big, big * Math.max(0.05, rise), c.face < 0);
  }

  private drawHero(g: Ctx, dt: number, m: { x: number; y: number; lift: number }) {
    const s = this.s!;
    const h = s.semik;
    const pose = h.back > 0 ? "hop" : h.moving ? "walk" : this.clock < this.joyUntil ? "joy" : "idle";
    this.walkPhase += dt * (pose === "walk" ? 2.7 : pose === "joy" ? 1.8 : 0.35);
    const view = pose === "joy" || pose === "hop" ? "down" : h.dir === "up" ? "up" : h.dir === "down" ? "down" : "side";
    const y = m.y + 0.32;
    this.shadow(g, m.x, y, 0.5, 0.24);
    this.sprite(g, `semik/${pose}-${view}`, this.walkPhase, m.x, y - m.lift * 1.8, 1.15, 1.15, view === "side" && h.dir === "left");
  }

  private drawNight(g: Ctx) {
    const s = this.s!;
    g.fillStyle = "rgba(24, 18, 74, .2)";
    g.fillRect(-this.ox / this.u, -this.oy / this.u, this.W / this.u, this.H / this.u);
    g.globalCompositeOperation = "lighter";
    for (const p of this.plants) {
      if (p.low) continue;
      const c = getPlant(p.id)?.glow;
      if (!c || this.clock < this.born[p.cell] + 0.5) continue;
      this.glow(g, c, p.x, p.y - 0.8, 1.35, 0.26 + Math.sin(this.clock * 1.4 + p.x * 2 + p.y) * 0.09);
    }
    for (const c of s.creatures) if (c.id === "hopper-glow") this.glow(g, "#66e0e0", c.x, c.y - 0.5, 1.6, 0.35);
    const m = semikPos(s);
    this.glow(g, "#ffdf9a", m.x, m.y - 0.8, 2.6, 0.24);
    g.globalCompositeOperation = "source-over";
  }

  /** дождь: лужа на земле (ground) и капли сверху */
  private drawRain(g: Ctx, ground: boolean) {
    const s = this.s!;
    const R = TUNE.cloud.radius;
    for (const c of s.creatures) {
      if (c.kind !== "cloud" || (c.mode !== "rain" && c.mode !== "gather")) continue;
      const age = c.full - c.t;
      const k = c.mode === "gather" ? 0 : clamp(age * 3) * clamp(c.t * 2.5);
      const r = c.tamed ? R * 0.55 : R;
      if (ground) {
        if (c.tamed || (c.mode === "gather" && age < 0.3)) continue;
        g.save();
        g.beginPath();
        g.rect(0, 0, s.grid.w, s.grid.h);
        g.clip();
        g.beginPath();
        g.ellipse(c.x, c.y, r, r / 1.25, 0, 0, TAU);
        if (k) {
          g.fillStyle = `rgba(108, 168, 214, ${0.42 * k})`;
          g.fill();
        }
        g.setLineDash([0.3, 0.24]);
        g.lineDashOffset = -this.clock * 0.6;
        g.strokeStyle = `rgba(62, 116, 170, ${c.mode === "gather" ? 0.6 * clamp(age) : 0.75 * k})`;
        g.lineWidth = 0.09;
        g.stroke();
        g.restore();
      } else if (k) {
        g.strokeStyle = s.biome.night ? "#a9c4ff" : "#4f93c6";
        g.lineWidth = 0.07;
        g.globalAlpha = 0.8 * k;
        g.beginPath();
        const n = c.tamed ? 7 : 20;
        for (let i = 0; i < n; i++) {
          const a = cellHash(1, i) * TAU;
          const d = Math.sqrt(cellHash(2, i)) * r * 0.92;
          const x = c.x + Math.cos(a) * d;
          const y = c.y + (Math.sin(a) * d) / 1.25;
          const fall = (this.clock * 1.9 + cellHash(3, i)) % 1;
          const top = y - 1.7 * (1 - fall);
          if (fall < 0.86) {
            g.moveTo(x, top);
            g.lineTo(x - 0.03, top + 0.28);
          } else {
            const q = (fall - 0.86) * 2;
            g.moveTo(x + q, y);
            g.ellipse(x, y, q, q * 0.4, 0, 0, TAU);
          }
        }
        g.stroke();
        g.globalAlpha = 1;
      }
    }
  }

  private drawAmbient(g: Ctx, dt: number) {
    const s = this.s!;
    if (this.calm) return;
    const { w, h } = s.grid;
    const kind = s.biome.ambient;
    const t = this.clock;
    const wrap = (n: number, m: number) => ((n % m) + m) % m;
    if (s.wind.gust > 0) {
      // порыв: длинные завитки
      g.strokeStyle = s.biome.night ? "rgba(214, 208, 255, .5)" : "rgba(255, 253, 246, .85)";
      g.lineWidth = 0.09;
      const dir = Math.sign(s.wind.x) || 1;
      g.beginPath();
      for (let i = 0; i < 9; i++) {
        const y = (cellHash(11, i) * 0.96 + 0.02) * h;
        const x = wrap(cellHash(12, i) * w + t * dir * (9 + i), w + 6) - 3;
        const len = 2 + cellHash(13, i) * 2;
        g.moveTo(x - dir * len, y);
        g.quadraticCurveTo(x - dir * len * 0.4, y - 0.25, x, y);
        if (i % 3 === 0) g.arc(x, y - 0.3, 0.3, Math.PI / 2, dir > 0 ? -Math.PI * 0.8 : Math.PI * 1.8, dir > 0);
      }
      g.globalAlpha = clamp(s.wind.gust * 1.5);
      g.stroke();
      g.globalAlpha = 1;
    }
    for (const [i, q] of this.motes.entries()) {
      if (kind === "drizzle" && i > 14) break;
      q.x = wrap(q.x + dt * (s.wind.x * 1.2 + (kind === "wind" ? 0.9 : 0.15) * q.k), w);
      q.y = wrap(q.y + dt * (kind === "spores" ? -0.25 : kind === "pollen" ? 0.12 : s.wind.y) * q.k, h);
      const y = q.y + Math.sin(t * q.k + q.a) * 0.3;
      if (kind === "fireflies") {
        const a = clamp(Math.sin(t * 1.3 * q.k + q.a) * 0.9 + 0.35);
        const x = q.x + Math.cos(t * 0.5 * q.k + q.a) * 0.8;
        g.globalCompositeOperation = "lighter";
        this.glow(g, "#ffe88a", x, y, 0.45, a * 0.5);
        g.globalCompositeOperation = "source-over";
        g.fillStyle = `rgba(255, 250, 205, ${a})`;
        g.beginPath();
        g.arc(x, y, 0.06, 0, TAU);
        g.fill();
      } else if (kind === "drizzle") {
        g.strokeStyle = "rgba(79, 147, 198, .35)";
        g.lineWidth = 0.05;
        const fall = wrap(t * 0.8 * q.k + q.a, 1);
        g.beginPath();
        g.ellipse(q.x, q.y, fall * 0.35, fall * 0.15, 0, 0, TAU);
        g.globalAlpha = 1 - fall;
        g.stroke();
        g.globalAlpha = 1;
        if (fall < 0.05) q.x = Math.random() * w;
      } else {
        g.fillStyle = kind === "spores" ? "rgba(255, 246, 214, .75)" : "rgba(255, 253, 240, .85)";
        g.beginPath();
        g.arc(q.x, y, 0.05 + q.k * 0.03, 0, TAU);
        g.fill();
      }
    }
  }

  private drawParticles(g: Ctx, dt: number) {
    this.parts = this.parts.filter((p) => (p.life -= dt) > 0);
    for (const p of this.parts) {
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.globalAlpha = clamp((p.life / p.full) * 2.2);
      g.fillStyle = p.color;
      g.save();
      g.translate(p.x + (p.kind === "petal" ? Math.sin(p.life * 5 + p.spin) * 0.15 : 0), p.y);
      if (p.kind === "heart") {
        const k = p.size * (1 + Math.sin(p.life * 8) * 0.08);
        g.scale(k, k);
        g.beginPath();
        g.moveTo(0, 0.9);
        g.bezierCurveTo(-1.5, 0, -0.9, -1.1, 0, -0.35);
        g.bezierCurveTo(0.9, -1.1, 1.5, 0, 0, 0.9);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 0.24;
        g.stroke();
      } else {
        g.rotate(p.spin + p.life * 3);
        g.beginPath();
        g.ellipse(0, 0, p.size, p.size * (p.kind === "petal" ? 0.55 : 0.8), 0, 0, TAU);
        g.fill();
      }
      g.restore();
    }
    g.globalAlpha = 1;
  }
}
