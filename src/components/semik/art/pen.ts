/* Карандаш для временной векторной графики: 100 единиц = 1 клетка, (0, 0) — точка опоры, вверх — минус.
   Контур — тёплый коричневый, как на рисунках энциклопедии. */

export type Pen = CanvasRenderingContext2D;
export const INK = "#4a1d18";
export const LINE = 5.6;

/** залить и обвести */
export function shape(g: Pen, fill: string | null, path: () => void, lw = LINE, ink = INK) {
  g.beginPath();
  path();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (lw) {
    g.strokeStyle = ink;
    g.lineWidth = lw;
    g.stroke();
  }
}
export const line = (g: Pen, path: () => void, lw = LINE, color = INK) => shape(g, null, path, lw, color);

export const oval = (g: Pen, fill: string | null, x: number, y: number, rx: number, ry = rx, a = 0, lw = LINE) =>
  shape(g, fill, () => g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2), lw);

export const dot = (g: Pen, color: string, x: number, y: number, r: number) => oval(g, color, x, y, r, r, 0, 0);

/** лист: растёт из точки (x, y) под углом a (0 — вверх) */
export function leaf(g: Pen, fill: string, x: number, y: number, len: number, w: number, a = 0, vein = true, lw = LINE) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  shape(
    g,
    fill,
    () => {
      g.moveTo(-w * 0.18, 0);
      g.bezierCurveTo(-w * 0.75, -len * 0.4, -w * 0.6, -len, 0, -len);
      g.bezierCurveTo(w * 0.6, -len, w * 0.75, -len * 0.4, w * 0.18, 0);
    },
    lw,
  );
  if (vein) line(g, () => (g.moveTo(0, -len * 0.18), g.lineTo(0, -len * 0.66)), lw * 0.6);
  g.restore();
}

/** стебель: кривая с контуром */
export function stem(g: Pen, fill: string, x0: number, y0: number, x1: number, y1: number, w = 9, bend = 0) {
  const path = () => {
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2, x1, y1);
  };
  line(g, path, w + LINE * 1.7);
  line(g, path, w, fill);
}

/** пышное облачко-куст с волнистым краем */
export function fluff(g: Pen, fill: string, cx: number, cy: number, rx: number, ry: number, n: number, lw = LINE, turn = 0) {
  shape(
    g,
    fill,
    () => {
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2 + turn;
        const m = ((i - 0.5) / n) * Math.PI * 2 + turn;
        const x = cx + Math.cos(a) * rx;
        const y = cy + Math.sin(a) * ry;
        if (!i) g.moveTo(x, y);
        else g.quadraticCurveTo(cx + Math.cos(m) * rx * 1.42, cy + Math.sin(m) * ry * 1.42, x, y);
      }
      g.closePath();
    },
    lw,
  );
}

/** цветок из круглых лепестков */
export function bloom(g: Pen, petal: string, core: string, x: number, y: number, r: number, n: number, lw = LINE) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    oval(g, petal, x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.46, r * 0.3, a, lw);
  }
  oval(g, core, x, y, r * 0.36, r * 0.36, 0, lw);
}

export function smile(g: Pen, x: number, y: number, w: number, lw = LINE * 0.75) {
  line(g, () => (g.moveTo(x - w, y), g.quadraticCurveTo(x, y + w * 1.1, x + w, y)), lw);
}
export const eyes = (g: Pen, x: number, y: number, gap: number, r = 6, closed = false) => {
  for (const k of [-1, 1])
    if (closed) line(g, () => (g.moveTo(x + k * gap - r, y), g.quadraticCurveTo(x + k * gap, y + r * 1.2, x + k * gap + r, y)), LINE * 0.75);
    else dot(g, INK, x + k * gap, y, r);
};
