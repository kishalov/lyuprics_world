/* =====================================================================
   СЕМИК И ЖИВОЙ САД — СЕТКА И ЗАМЫКАНИЕ КОНТУРОВ
   Клетки хранятся сами по себе и ничего не знают о рисунке.
   ===================================================================== */

export const EMPTY = 0;
export const GARDEN = 1;
export const TRAIL = 2;

export interface Grid {
  w: number;
  h: number;
  cells: Uint8Array;
}

export const newGrid = (w: number, h: number): Grid => ({ w, h, cells: new Uint8Array(w * h) });
export const inside = (g: Grid, x: number, y: number) => x >= 0 && y >= 0 && x < g.w && y < g.h;
export const at = (g: Grid, x: number, y: number) => y * g.w + x;

interface Region {
  cells: number[];
  /** касается ли край поля */
  edge: boolean;
}

/** Все связные пустые области (заливка по четырём сторонам) */
export function emptyRegions(g: Grid): Region[] {
  const seen = new Uint8Array(g.cells.length);
  const out: Region[] = [];
  for (let i = 0; i < g.cells.length; i++) {
    if (seen[i] || g.cells[i] !== EMPTY) continue;
    const cells = [i];
    let edge = false;
    seen[i] = 1;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k];
      const x = c % g.w;
      const y = (c / g.w) | 0;
      if (x === 0 || y === 0 || x === g.w - 1 || y === g.h - 1) edge = true;
      const add = (n: number) => {
        if (!seen[n] && g.cells[n] === EMPTY) {
          seen[n] = 1;
          cells.push(n);
        }
      };
      if (x > 0) add(c - 1);
      if (x < g.w - 1) add(c + 1);
      if (y > 0) add(c - g.w);
      if (y < g.h - 1) add(c + g.w);
    }
    out.push({ cells, edge });
  }
  return out;
}

/**
 * Что оказалось внутри контура (дорожка и сад — стенки).
 * Области, не касающиеся края поля, — всегда внутри. Если дорожка отрезала кусок
 * у самого края, расцветает меньшая часть, а бóльшая остаётся снаружи.
 */
export function enclosed(g: Grid): number[] {
  const regions = emptyRegions(g);
  if (regions.length < 2) return [];
  const edge = regions.filter((r) => r.edge);
  const pool = edge.length ? edge : regions;
  const outside = pool.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
  return regions.filter((r) => r !== outside).flatMap((r) => r.cells);
}
