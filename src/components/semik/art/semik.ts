/* Временный Семик по рисунку из энциклопедии: луковые листья вместо волос, красная футболка, зелёные носки, лейка */

import { INK, dot, eyes, leaf, line, oval, shape, smile, type Pen } from "./pen";

const SKIN = "#ebe7b8";
const SHIRT = "#cd5f49";
const PANTS = "#4a1f1a";
const SOCK = "#68a854";
const SHOE = "#776663";
const HAIR = ["#8aa650", "#abab58", "#99ac58"];
const CAN = "#8a625c";
const TAU = Math.PI * 2;

export type SemikView = "down" | "up" | "side";
export type SemikPose = "idle" | "walk" | "hop" | "joy";

/** листья на макушке; sway — качаются при ходьбе */
function hair(g: Pen, sway: number, view: SemikView) {
  const lean = view === "side" ? -0.35 : 0;
  const L: [number, number, number, number][] = [
    [-34, -0.95, 50, 1], [34, 0.95, 48, 0], [-24, -0.55, 72, 2], [25, 0.55, 70, 1], [-9, -0.18, 88, 0], [11, 0.2, 84, 1], [0, 0.02, 66, 2],
  ];
  for (const [x, a, len, c] of L) leaf(g, HAIR[c], x, -176, len, 25, a + lean + sway * (0.6 + len / 160), true, 6);
}

function leg(g: Pen, x: number, swing: number, lift: number, side: boolean) {
  const dx = side ? swing * 20 : 0;
  const y = -lift * 12;
  line(g, () => (g.moveTo(x, -58), g.lineTo(x + dx, -14 + y)), 21);
  line(g, () => (g.moveTo(x, -58), g.lineTo(x + dx, -24 + y)), 10, SKIN);
  line(g, () => (g.moveTo(x + dx * 0.72, -26 + y), g.lineTo(x + dx, -14 + y)), 13, SOCK);
  oval(g, SHOE, x + dx + (side ? 7 : 0), -7 + y, side ? 20 : 15, 11, 0, 6);
}

function arm(g: Pen, x: number, a: number) {
  g.save();
  g.translate(x, -104);
  g.rotate(a);
  line(g, () => (g.moveTo(0, 0), g.lineTo(0, 38)), 21);
  line(g, () => (g.moveTo(0, 14), g.lineTo(0, 38)), 10, SKIN);
  line(g, () => (g.moveTo(0, 0), g.lineTo(0, 13)), 14, SHIRT);
  dot(g, SKIN, 0, 39, 8);
  g.restore();
}

function can(g: Pen, x: number, y: number, a: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  line(g, () => (g.moveTo(16, 14), g.lineTo(40, -6)), 14);
  line(g, () => (g.moveTo(16, 14), g.lineTo(38, -4)), 6, "#a5705f");
  oval(g, INK, 41, -7, 5, 10, 0.7, 5);
  line(g, () => g.arc(0, 0, 15, Math.PI, TAU), 6);
  shape(g, CAN, () => (g.moveTo(-17, 0), g.lineTo(17, 0), g.lineTo(21, 30), g.quadraticCurveTo(0, 38, -21, 30), g.closePath()), 6);
  g.restore();
}

export function drawSemik(g: Pen, view: SemikView, pose: SemikPose, p: number) {
  const s = Math.sin(p * TAU);
  const walk = pose === "walk";
  const joy = pose === "joy";
  const hop = pose === "hop";
  const swing = walk ? s : hop ? 0.8 : 0;
  const bob = walk ? Math.abs(Math.cos(p * TAU)) * 5 : joy ? Math.abs(s) * 16 : s * 1.5;
  const side = view === "side";

  g.save();
  if (joy) g.translate(0, -bob);
  // ноги
  if (side) {
    leg(g, -3, -swing, Math.max(0, -Math.cos(p * TAU)) * (walk ? 1 : 0), true);
    leg(g, 3, swing, Math.max(0, Math.cos(p * TAU)) * (walk ? 1 : 0), true);
  } else {
    leg(g, -13, 0, walk ? Math.max(0, s) : 0, false);
    leg(g, 13, 0, walk ? Math.max(0, -s) : 0, false);
  }
  g.translate(0, joy ? 0 : -bob);

  const swingA = walk ? s * 0.55 : 0;
  const up = joy || hop;
  if (side) arm(g, 6, up ? -2.4 : -swingA - 0.2);
  if (view === "up" && !up) can(g, 40, -72, 0.1 + swingA * 0.3);

  // шорты и футболка
  shape(g, PANTS, () => (g.moveTo(-25, -72), g.lineTo(25, -72), g.lineTo(27, -44), g.lineTo(3, -42), g.lineTo(0, -52), g.lineTo(-3, -42), g.lineTo(-27, -44), g.closePath()), 6);
  shape(g, SHIRT, () => (g.moveTo(-15, -118), g.quadraticCurveTo(-30, -112, -29, -66), g.quadraticCurveTo(0, -58, 29, -66), g.quadraticCurveTo(30, -112, 15, -118), g.closePath()), 6);

  if (side) {
    if (!up) can(g, 22 - swingA * 26, -70, -0.1 + swingA * 0.25);
    arm(g, -2, up ? 2.4 : swingA - 0.45);
  } else {
    arm(g, -25, up ? 2.5 + s * 0.2 : 0.25 + (walk ? s * 0.25 : 0));
    arm(g, 25, up ? -2.5 - s * 0.2 : -0.35);
    if (view === "down" && !up) can(g, 40, -72, 0.1 + swingA * 0.3);
  }

  // голова: волосы сзади, если лицо к нам, и спереди — если спиной
  const sway = walk ? s * 0.07 : s * 0.03;
  const lean = side ? 6 : 0;
  g.translate(lean, 0);
  hair(g, sway, view);
  shape(g, SKIN, () => {
    g.moveTo(-42, -178);
    for (let i = 0; i < 6; i++) g.quadraticCurveTo(-35 + i * 14, -194 + Math.abs(i - 2.5) * 2, -28 + i * 14, -181);
    g.bezierCurveTo(54, -142, 34, -112, 0, -112);
    g.bezierCurveTo(-34, -112, -54, -142, -42, -178);
  }, 6);
  if (view === "up") {
    for (const [x, a, len, c] of [[-20, -0.3, 46, 1], [20, 0.3, 46, 0], [0, 0, 52, 2]] as const) leaf(g, HAIR[c], x, -148, len, 24, a + sway, true, 6);
  } else {
    const ex = side ? 17 : 0;
    eyes(g, ex, -150, side ? 13 : 16, 6.5, joy || (pose === "idle" && p > 0.92));
    line(g, () => (g.moveTo(ex + 1, -140), g.quadraticCurveTo(ex + 7, -138, ex + 2, -133)), 4);
    smile(g, ex, -128, joy ? 13 : 9, 5.5);
  }
  g.restore();
}
