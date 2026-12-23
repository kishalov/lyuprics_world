/* Временные рисунки существ. p — фаза движения 0…1, friend — уже приручён (в цветочке и улыбается).
   Все смотрят вправо; влево экран их отражает сам. */

import type { CreatureKind } from "@/semik/config/creatures";
import { INK, LINE, bloom, dot, eyes, fluff, leaf, line, oval, shape, smile, stem, type Pen } from "./pen";

type C = [string, string, string];
const TAU = Math.PI * 2;
const wave = (p: number) => Math.sin(p * TAU);

/** цветок за ухом — знак дружбы */
const badge = (g: Pen, x: number, y: number) => bloom(g, "#ffd3dc", "#f6d55c", x, y, 17, 5, 4.5);

function snail(g: Pen, c: C, p: number, friend: boolean) {
  const s = wave(p) * 5;
  // тело растягивается волной
  shape(g, c[1], () => {
    g.moveTo(-62 - s, 0);
    g.quadraticCurveTo(-30, -26, 14, -24);
    g.quadraticCurveTo(24, -58, 40 + s * 0.4, -58);
    g.quadraticCurveTo(64 + s * 0.4, -58, 60 + s * 0.4, -28);
    g.quadraticCurveTo(58, 0, 34, 0);
    g.closePath();
  });
  // рожки с глазами
  for (const [x, k] of [[38, -1], [54, 1]]) {
    line(g, () => (g.moveTo(x + s * 0.4, -56), g.lineTo(x + k * 5 + s * 0.8, -80)), 5.5);
    dot(g, INK, x + k * 5 + s * 0.8, -82, 7);
  }
  if (friend) smile(g, 50 + s * 0.4, -32, 7);
  else line(g, () => (g.moveTo(46, -28), g.lineTo(57, -30)), 5);
  // домик с окошком и трубой
  oval(g, c[0], -12, -46, 40, 38);
  line(g, () => {
    for (let a = 0; a < 13; a += 0.4) {
      const r = 29 - a * 2.1;
      const x = -12 + Math.cos(a) * r;
      const y = -46 + Math.sin(a) * r * 0.95;
      if (a) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
  }, 5);
  if (friend) badge(g, -22, -88);
  else {
    // у диких — росток на крыше: цветок бывает только у друзей
    leaf(g, "#6fae58", -20, -82, 22, 13, -0.7, false, 4);
    leaf(g, "#8cc474", -20, -82, 22, 13, 0.5, false, 4);
  }
}

function hopper(g: Pen, c: C, p: number, friend: boolean, mode: string) {
  const squat = mode === "crouch" ? 0.35 + Math.sin(p * Math.PI * 6) * 0.05 : mode === "jump" ? -0.12 : wave(p) * 0.025;
  const legs = mode === "jump" ? 26 : 15 * (1 - Math.max(0, squat) * 1.6);
  for (const k of [-1, 1]) {
    const kick = mode === "jump" ? k * 9 : 0;
    line(g, () => (g.moveTo(k * 10, -legs - 8), g.lineTo(k * 12 + kick, -6)), 15);
    line(g, () => (g.moveTo(k * 10, -legs - 8), g.lineTo(k * 12 + kick, -9)), 7, "#68a854");
    shape(g, "#74625f", () => g.ellipse(k * 15 + kick, -3, 13, 8, 0, 0, TAU), 5.5);
  }
  g.save();
  g.translate(0, -legs);
  g.scale(1 + squat * 0.5, 1 - squat);
  shape(g, c[1], () => (g.moveTo(-22, -52), g.quadraticCurveTo(-34, 4, 0, 4), g.quadraticCurveTo(34, 4, 22, -52)));
  eyes(g, 4, -30, 10, 5.5, friend && p > 0.8);
  if (friend) smile(g, 4, -19, 6);
  else oval(g, INK, 4, -17, 4, mode === "jump" ? 5 : 3, 0, 0);
  shape(g, c[0], () => (g.moveTo(-56, -46), g.bezierCurveTo(-50, -114, 50, -114, 56, -46), g.quadraticCurveTo(0, -30, -56, -46)));
  for (const [x, y, r] of [[-28, -66, 8], [2, -84, 10], [32, -62, 7], [0, -56, 5]]) dot(g, c[2], x, y, r);
  if (friend) badge(g, 28, -88);
  g.restore();
}

function puff(g: Pen, c: C, p: number, friend: boolean) {
  const b = wave(p) * 4;
  for (const [x, k] of [[-13, 1], [13, -1]]) {
    line(g, () => (g.moveTo(x, -34), g.lineTo(x + wave(p) * 9 * k, -5)), 6);
    line(g, () => (g.moveTo(x + wave(p) * 9 * k, -5), g.lineTo(x + wave(p) * 9 * k + 10, -4)), 7);
  }
  g.save();
  g.translate(0, -66 + b);
  fluff(g, c[0], 0, 0, 35, 33, 13, LINE, p * 0.5);
  for (const [x, y, a] of [[-24, -12, 0.4], [-18, 16, -0.4], [22, 18, 0.3], [-4, -24, 0]]) line(g, () => (g.moveTo(x, y), g.lineTo(x + Math.sin(a) * 9, y - 9)), 4, c[1]);
  eyes(g, 8, -3, 11, 6, friend && p > 0.8);
  dot(g, c[2], 8, 6, 5);
  if (friend) smile(g, 8, 11, 6);
  stem(g, "#a9a83e", -2, -40, -8, -60, 4, 4);
  if (friend) badge(g, -8, -62);
  else fluff(g, "#fffdf6", -9, -64, 9, 9, 7, 4);
  g.restore();
}

function mole(g: Pen, c: C, p: number, friend: boolean, mode: string) {
  if (mode === "under") {
    // движущийся холмик
    fluff(g, "#a5714c", 0, -12 - Math.abs(wave(p)) * 4, 38, 15, 8, LINE, p);
    line(g, () => (g.moveTo(-16, -16), g.lineTo(-8, -20), g.moveTo(8, -14), g.lineTo(18, -17)), 4.5);
    return;
  }
  const up = friend ? 0 : 6;
  if (friend) for (const k of [-1, 1]) oval(g, c[1], k * 17 + 4, -4 - Math.max(0, wave(p) * k) * 7, 14, 8);
  shape(g, c[0], () => (g.moveTo(-36, up), g.bezierCurveTo(-42, -96, 42, -96, 38, up), g.closePath()));
  for (const k of [-1, 1]) {
    oval(g, c[1], k * 34, -22 + wave(p) * 3 * k, 11, 14, k * 0.4);
    line(g, () => (g.moveTo(k * 32, -14), g.lineTo(k * 31, -20), g.moveTo(k * 38, -15), g.lineTo(k * 38, -21)), 3.5);
  }
  // очки: под землёй темно
  for (const k of [-1, 1]) {
    oval(g, "#fffdf6", 8 + k * 13, -50, 12, 12, 0, 5);
    dot(g, INK, 10 + k * 13, -49, 5);
  }
  oval(g, c[1], 10, -33, 9, 7, 0, 5);
  if (friend) smile(g, 10, -21, 8);
  // шляпа-листик
  leaf(g, c[2], -26, -64, 62, 30, 1.45);
  if (friend) badge(g, -20, -76);
  if (!friend) fluff(g, "#a5714c", 0, 2, 40, 11, 9);
}

function cloud(g: Pen, c: C, p: number, friend: boolean, mode: string) {
  const heavy = mode === "gather" || mode === "rain";
  const b = wave(p) * 4;
  for (const [x, k] of [[-20, 1], [16, -1]]) {
    line(g, () => (g.moveTo(x, -30 + b), g.lineTo(x + wave(p) * 5 * k, -6 + b)), 6);
    shape(g, "#d9604f", () => g.ellipse(x + 4 + wave(p) * 5 * k, -5 + b, 12, 7.5, 0, 0, TAU), 5.5);
  }
  g.save();
  g.translate(0, -62 + b);
  if (mode === "gather") g.scale(1 + Math.sin(p * TAU * 2) * 0.04, 1 - Math.sin(p * TAU * 2) * 0.04);
  fluff(g, heavy ? c[1] : c[0], 0, 0, 62, 32, 9, LINE, 0.2);
  line(g, () => (g.moveTo(-44, 6), g.quadraticCurveTo(-34, 16, -22, 9), g.moveTo(24, -20), g.quadraticCurveTo(34, -28, 44, -16)), 5, heavy ? c[2] : c[1]);
  eyes(g, 8, -2, 15, 6, !heavy || friend);
  if (friend) smile(g, 8, 8, 8);
  else oval(g, INK, 8, 12, heavy ? 6 : 4, heavy ? 7 : 3, 0, 0);
  for (const k of [-1, 1]) dot(g, "rgba(232, 122, 130, .5)", 8 + k * 28, 8, 8);
  if (friend) badge(g, -30, -32);
  g.restore();
}

export const CREATURE_ART: Record<CreatureKind, { w: number; h: number; draw: (g: Pen, c: C, p: number, friend: boolean, mode: string) => void }> = {
  snail: { w: 1.7, h: 1.3, draw: snail },
  hopper: { w: 1.5, h: 1.7, draw: hopper },
  puff: { w: 1.4, h: 1.7, draw: puff },
  mole: { w: 1.4, h: 1.2, draw: mole },
  cloud: { w: 2.2, h: 1.5, draw: cloud },
};
