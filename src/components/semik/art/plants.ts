/* Временные рисунки растений. Каждый рисует одну форму цветами из src/semik/config/plants.ts */

import { INK, LINE, bloom, dot, fluff, leaf, line, oval, shape, stem, type Pen } from "./pen";

type Draw = (g: Pen, c: [string, string, string]) => void;

export const PLANT_ART: Record<string, { w: number; h: number; draw: Draw }> = {
  /* ---------- низкие ---------- */
  tuft: {
    w: 1, h: 0.8,
    draw(g, c) {
      leaf(g, c[0], -12, 0, 34, 15, -0.6, false, 3.4);
      leaf(g, c[0], 13, 0, 32, 15, 0.6, false, 3.4);
      leaf(g, c[1], 0, 2, 46, 17, 0.05, false, 3.4);
    },
  },
  clover: {
    w: 1, h: 0.8,
    draw(g, c) {
      for (const [x, y, k] of [[-20, -14, 1], [17, -20, 1.15]]) {
        line(g, () => (g.moveTo(x * 0.4, 0), g.quadraticCurveTo(x * 0.5, y, x, y)), 3.4);
        for (const a of [-2.1, 0, 2.1]) oval(g, c[k > 1 ? 1 : 0], x + Math.sin(a) * 9 * k, y - Math.cos(a) * 9 * k, 8.5 * k, 8.5 * k, 0, 3.4);
      }
    },
  },
  daisies: {
    w: 1.1, h: 0.9,
    draw(g, c) {
      leaf(g, c[2], 0, 0, 22, 13, -1, false, 3.4);
      leaf(g, c[2], 0, 0, 22, 13, 1, false, 3.4);
      bloom(g, c[0], c[1], -16, -20, 18, 6, 3);
      bloom(g, c[0], c[1], 19, -30, 16, 6, 3);
    },
  },
  moss: {
    w: 1.1, h: 0.7,
    draw(g, c) {
      fluff(g, c[0], 0, -10, 30, 12, 9, 3.4);
      fluff(g, c[1], -6, -14, 16, 7, 7, 0);
      for (const [x, y] of [[-14, -16], [4, -9], [16, -14]]) dot(g, INK, x, y, 2);
    },
  },
  tinyshrooms: {
    w: 1, h: 0.8,
    draw(g, c) {
      for (const [x, k] of [[-20, 0.8], [18, 0.7], [0, 1.1]]) {
        shape(g, c[1], () => g.roundRect(x - 4 * k, -18 * k, 8 * k, 20 * k, 3), 3.4);
        shape(g, c[0], () => (g.moveTo(x - 14 * k, -16 * k), g.quadraticCurveTo(x, -46 * k, x + 14 * k, -16 * k), g.closePath()), 3.4);
      }
    },
  },
  puddle: {
    w: 1.3, h: 0.8,
    draw(g, c) {
      fluff(g, c[0], 0, -12, 40, 13, 6, 3.4, 0.3);
      line(g, () => (g.moveTo(-20, -16), g.quadraticCurveTo(-8, -22, 6, -17)), 4, c[1]);
      line(g, () => (g.moveTo(8, -7), g.lineTo(20, -9)), 4, c[1]);
    },
  },

  /* ---------- высокие ---------- */
  daisy: {
    w: 1.2, h: 1.6,
    draw(g, c) {
      stem(g, c[2], 0, 0, 4, -75, 8, -14);
      leaf(g, c[2], -3, -14, 44, 24, -1.05);
      leaf(g, c[2], -2, -22, 38, 22, 1.1);
      bloom(g, c[0], c[1], 4, -92, 42, 9);
    },
  },
  tulip: {
    w: 1.2, h: 1.6,
    draw(g, c) {
      stem(g, c[2], 0, 0, 0, -70, 8, 8);
      leaf(g, c[2], 0, 0, 62, 24, -0.5);
      leaf(g, c[2], 0, 0, 54, 22, 0.55);
      leaf(g, c[1], -9, -70, 48, 30, -0.35, false);
      leaf(g, c[1], 9, -70, 48, 30, 0.35, false);
      leaf(g, c[0], 0, -66, 54, 40, 0, false);
    },
  },
  bush: {
    w: 2, h: 1.6,
    draw(g, c) {
      fluff(g, c[0], 0, -42, 52, 34, 11);
      for (const [x, y] of [[-26, -36], [14, -28], [2, -58]]) line(g, () => (g.arc(x, y, 9, Math.PI, Math.PI * 1.75), g.moveTo(x + 6, y - 6)), 4.5, c[1]);
      for (const [x, y] of [[-34, -56], [-8, -40], [28, -50], [8, -74], [-18, -20], [36, -26]]) oval(g, c[2], x, y, 8, 8, 0, 4.5);
    },
  },
  sprig: {
    w: 1.5, h: 1.5,
    draw(g, c) {
      stem(g, c[0], 0, 0, 0, -48, 9, 4);
      leaf(g, c[1], 0, -40, 62, 34, 0.25);
      leaf(g, c[0], 0, -26, 60, 36, -1.05);
      leaf(g, c[0], 0, -22, 58, 36, 1.15);
    },
  },
  mushroom: {
    w: 1.5, h: 1.6,
    draw(g, c) {
      shape(g, c[1], () => (g.moveTo(-14, -58), g.quadraticCurveTo(-10, -30, -20, -2), g.quadraticCurveTo(0, 8, 20, -2), g.quadraticCurveTo(10, -30, 14, -58)));
      shape(g, c[0], () => (g.moveTo(-54, -56), g.bezierCurveTo(-52, -122, 52, -122, 54, -56), g.quadraticCurveTo(0, -38, -54, -56)));
      for (const [x, y, r] of [[-26, -76, 9], [6, -92, 10], [30, -70, 7], [2, -64, 5]]) dot(g, c[2], x, y, r);
    },
  },
  fern: {
    w: 1.9, h: 1.5,
    draw(g, c) {
      // контур — общий на всю ветку, иначе мелкие листики сливаются в тёмное пятно
      for (const [a, len, k] of [[-1.15, 74, 1], [1.15, 74, 1], [-0.52, 94, 0], [0.56, 92, 0], [0, 104, 0]] as const) {
        g.save();
        g.rotate(a);
        for (const pass of [0, 1]) {
          const col = pass ? c[k] : INK;
          const fat = pass ? 0 : 9;
          for (let y = 22; y < len - 10; y += 17) {
            const w = 25 * (1 - y / len) + 11;
            for (const q of [-1, 1]) line(g, () => (g.moveTo(0, -y), g.lineTo(q * w, -y - 9)), 9 + fat, col);
          }
          line(g, () => (g.moveTo(0, 0), g.lineTo(0, -len)), 8 + fat, col);
        }
        g.restore();
      }
    },
  },
  tallgrass: {
    w: 1.6, h: 1.7,
    draw(g, c) {
      leaf(g, c[2], -16, 0, 80, 20, -0.5);
      leaf(g, c[2], 16, 0, 76, 20, 0.55);
      leaf(g, c[0], -8, 0, 108, 22, -0.18);
      leaf(g, c[1], 10, 0, 120, 22, 0.16);
      leaf(g, c[0], 0, 2, 74, 20, 0.02);
    },
  },
  dandelion: {
    w: 1.3, h: 1.8,
    draw(g, c) {
      stem(g, c[2], 0, 0, 0, -88, 6, 14);
      leaf(g, c[2], 0, 0, 44, 22, -0.95);
      leaf(g, c[2], 0, 0, 40, 22, 1);
      fluff(g, c[0], 0, -112, 30, 30, 12);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        line(g, () => (g.moveTo(Math.cos(a) * 9, -112 + Math.sin(a) * 9), g.lineTo(Math.cos(a) * 24, -112 + Math.sin(a) * 24)), 3.5, c[1]);
      }
      dot(g, INK, 0, -112, 5);
    },
  },
  pampas: {
    w: 1.6, h: 1.9,
    draw(g, c) {
      for (const [a, k, col] of [[-0.35, 0.9, c[1]], [0.38, 0.85, c[1]], [0, 1.05, c[0]]] as const) {
        g.save();
        g.rotate(a);
        g.scale(k, k);
        stem(g, c[2], 0, 0, 0, -76, 6);
        shape(g, col, () => (g.moveTo(-8, -66), g.bezierCurveTo(-30, -100, -12, -134, 2, -154), g.bezierCurveTo(22, -130, 24, -98, 8, -66), g.closePath()));
        line(g, () => (g.moveTo(-4, -84), g.lineTo(-10, -98), g.moveTo(4, -96), g.lineTo(8, -112), g.moveTo(-2, -112), g.lineTo(-5, -126)), 4);
        g.restore();
      }
    },
  },
  reed: {
    w: 1.4, h: 1.9,
    draw(g, c) {
      leaf(g, c[1], -10, 0, 96, 18, -0.28);
      leaf(g, c[2], 14, 0, 84, 18, 0.35);
      for (const [x, y] of [[-8, -108], [18, -84]]) {
        stem(g, c[1], x * 0.4, 0, x, y, 6);
        line(g, () => (g.moveTo(x, y - 34), g.lineTo(x, y - 46)), 5);
        shape(g, c[0], () => g.roundRect(x - 10, y - 34, 20, 44, 10));
      }
    },
  },
  lotus: {
    w: 1.8, h: 1.2,
    draw(g, c) {
      oval(g, c[2], -14, -12, 46, 18);
      line(g, () => (g.moveTo(-14, -12), g.lineTo(-52, -20)), 4.5);
      oval(g, c[2], 38, -7, 26, 11);
      for (const [a, k] of [[-1.05, 0], [1.05, 0], [-0.55, 1], [0.55, 1], [0, 0]] as const) leaf(g, c[k], -4, -18, 52, 30, a, false);
    },
  },
  bells: {
    w: 1.4, h: 1.7,
    draw(g, c) {
      line(g, () => (g.moveTo(0, 0), g.bezierCurveTo(-8, -60, -4, -120, 34, -104)), 6 + LINE * 1.7);
      line(g, () => (g.moveTo(0, 0), g.bezierCurveTo(-8, -60, -4, -120, 34, -104)), 6, c[2]);
      leaf(g, c[2], 0, 0, 60, 24, -0.6);
      leaf(g, c[2], 0, 0, 46, 22, 0.8);
      for (const [x, y, k] of [[34, -104, 1], [6, -100, 1.05], [-6, -66, 0.85]]) {
        shape(g, c[0], () => (g.moveTo(x - 7 * k, y + 2), g.bezierCurveTo(x - 15 * k, y + 14 * k, x - 14 * k, y + 26 * k, x - 20 * k, y + 34 * k), g.quadraticCurveTo(x, y + 42 * k, x + 20 * k, y + 34 * k), g.bezierCurveTo(x + 14 * k, y + 26 * k, x + 15 * k, y + 14 * k, x + 7 * k, y + 2), g.closePath()));
        dot(g, c[1], x, y + 30 * k, 5 * k);
      }
    },
  },

  /* ---------- семена-сюрпризы ---------- */
  pitaya: {
    w: 1.6, h: 1.7,
    draw(g, c) {
      for (const a of [-0.75, 0.75, 0]) leaf(g, c[0], 0, 0, 88, 26, a);
      for (const [x, y] of [[-44, -72], [44, -72], [0, -104]]) {
        oval(g, c[1], x, y, 21, 25);
        for (const [dx, dy, a] of [[-16, 2, -0.9], [16, 2, 0.9], [-9, -18, -0.4], [9, -18, 0.4]]) leaf(g, c[2], x + dx, y + dy, 15, 10, a, false, 4);
      }
    },
  },
  rogalik: {
    w: 1.7, h: 1.8,
    draw(g, c) {
      stem(g, "#8a7078", 0, 0, 0, -70, 12, 8);
      leaf(g, c[2], 0, -62, 52, 30, -1.1);
      leaf(g, c[2], 0, -62, 52, 30, 1.1);
      leaf(g, c[2], 0, -66, 50, 30, 0);
      g.save();
      g.translate(0, -58);
      shape(g, c[0], () => (g.moveTo(-42, 12), g.quadraticCurveTo(-46, -28, 0, -32), g.quadraticCurveTo(46, -28, 42, 12), g.quadraticCurveTo(30, 14, 26, 2), g.quadraticCurveTo(0, -14, -26, 2), g.quadraticCurveTo(-30, 14, -42, 12)));
      line(g, () => (g.moveTo(-20, -26), g.lineTo(-14, -4), g.moveTo(0, -31), g.lineTo(0, -8), g.moveTo(20, -26), g.lineTo(14, -4)), 4.5, c[1]);
      g.restore();
    },
  },
  heartberry: {
    w: 1.6, h: 1.8,
    draw(g, c) {
      stem(g, c[2], 0, 0, 0, -110, 8, 6);
      leaf(g, c[2], 0, -96, 48, 32, 0.5);
      leaf(g, c[2], 0, -70, 54, 34, -1.1);
      leaf(g, c[2], 0, -40, 50, 32, 1.2);
      for (const [x, y] of [[-26, -44], [28, -82], [6, -20]]) {
        shape(g, c[0], () => (g.moveTo(x, y + 20), g.bezierCurveTo(x - 30, y + 2, x - 18, y - 22, x, y - 8), g.bezierCurveTo(x + 18, y - 22, x + 30, y + 2, x, y + 20)));
        dot(g, c[1], x - 8, y - 4, 4);
      }
    },
  },
};

/** молодой росток на дорожке */
export function drawSprout(g: Pen) {
  oval(g, "#8d5a3c", 0, -3, 24, 9, 0, 4.5);
  stem(g, "#6fc48a", 0, -4, 0, -24, 6);
  leaf(g, "#8fdca0", 0, -22, 32, 20, -0.85, false, 5);
  leaf(g, "#6fc48a", 0, -22, 32, 20, 0.85, false, 5);
}
