/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — РИСОВАНИЕ НА CANVAS
   Временная графика из фигур, пока нет рисунков: небо, три ряда гор
   с параллаксом, склон, камни, монетки, герой, всплывающие надписи.
   Когда появятся рисунки, меняются только функции этого файла.
   ===================================================================== */

import { groundY, type RunState } from "@/safari/engine";
import { rng } from "@/safari/terrain";

/** логический размер экрана: всё рисуется в этих единицах, потом масштабируется под canvas */
export const VIEW_W = 960;
export const VIEW_H = 540;

const INK = "#1c1917";
/** рукописный шрифт сайта (canvas не понимает CSS-переменные — экран передаёт имя сюда) */
let HAND = "'Comic Sans MS', cursive";
export const setHandFont = (family: string) => {
  if (family.trim()) HAND = family;
};

export interface Popup {
  text: string;
  sub?: string;
  /** мировые координаты, где появилась */
  x: number;
  y: number;
  t: number;
  color: string;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Look {
  cam: Camera;
  /** «средняя» высота камеры: медленно догоняет камеру. Горы сдвигаются только
      от отклонения камеры от неё (прыжки, трамплины), а не от того, что склон
      всё время идёт вниз — иначе за долгий забег горы уезжали бы за край экрана */
  baseY: number | null;
  popups: Popup[];
  /** снежная пыль из-под доски */
  dust: { x: number; y: number; vx: number; vy: number; t: number }[];
  /** осколки разбитых камней */
  debris: { x: number; y: number; vx: number; vy: number; r: number; spin: number; t: number }[];
  ridges: Ridge[];
}

interface Ridge {
  /** насколько медленнее камеры движется ряд (0 — стоит, 1 — как склон) */
  k: number;
  color: string;
  base: number;
  waves: { len: number; amp: number; phase: number }[];
  snow?: boolean;
}

export function newLook(seed: number): Look {
  const r = rng(seed ^ 0x9e3779b9);
  const ridge = (k: number, color: string, base: number, amp: number, snow?: boolean): Ridge => ({
    k,
    color,
    base,
    snow,
    waves: [
      { len: 700 + r() * 300, amp, phase: r() * 6.28 },
      { len: 260 + r() * 120, amp: amp * 0.35, phase: r() * 6.28 },
    ],
  });
  return {
    cam: { x: 0, y: 0, zoom: 1 },
    baseY: null,
    popups: [],
    dust: [],
    debris: [],
    ridges: [ridge(0.06, "#b9a7d6", 250, 90, true), ridge(0.16, "#9d8ac4", 320, 60), ridge(0.3, "#8fb07a", 395, 38)],
  };
}

/** камера: герой на трети экрана слева, отдаляется, когда он высоко в воздухе */
export function moveCamera(look: Look, s: RunState, dt: number) {
  const p = s.rider;
  const ground = s.terrain.y(p.x);
  const height = Math.max(0, ground - p.y);
  const zoomTarget = Math.max(0.68, Math.min(1, 1 - (height - 60) / 700));
  look.cam.zoom += (zoomTarget - look.cam.zoom) * Math.min(1, dt * 3);
  const z = look.cam.zoom;
  look.cam.x = p.x - (VIEW_W * 0.3) / z;
  // по вертикали держим середину между героем и землёй под ним
  const focus = (p.y + Math.min(ground, p.y + 200)) / 2;
  const ty = focus - (VIEW_H * 0.56) / z;
  look.cam.y += (ty - look.cam.y) * Math.min(1, dt * 6);
  if (look.baseY === null) look.baseY = look.cam.y;
  look.baseY += (look.cam.y - look.baseY) * Math.min(1, dt * 0.8);
}

/** камень разлетается на куски */
export function addDebris(look: Look, x: number, y: number) {
  for (let i = 0; i < 9; i++)
    look.debris.push({ x, y, vx: 80 + Math.random() * 260, vy: -150 - Math.random() * 260, r: 4 + Math.random() * 6, spin: Math.random() * 6, t: 0 });
}

export function addPopup(look: Look, s: RunState, text: string, color: string, sub?: string) {
  look.popups.push({ text, sub, x: s.rider.x, y: s.rider.y - 70, t: 0, color });
}

export function draw(ctx: CanvasRenderingContext2D, s: RunState, look: Look, dt: number) {
  const { cam } = look;
  const z = cam.zoom;
  const p = s.rider;

  /* небо */
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, "#c9b8ea");
  sky.addColorStop(0.55, "#f3cfd6");
  sky.addColorStop(1, "#fbe6c8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#fff4d6";
  ctx.beginPath();
  ctx.arc(VIEW_W * 0.78, 120, 46, 0, Math.PI * 2);
  ctx.fill();

  /* дальние ряды гор: рисуются в экранных координатах со своим сдвигом */
  for (const r of look.ridges) {
    const off = cam.x * r.k;
    // лёгкий вертикальный параллакс — от отклонения камеры, в пределах ±40 единиц
    const yOff = Math.max(-40, Math.min(40, ((cam.y - (look.baseY ?? cam.y)) * r.k) / 2));
    ctx.beginPath();
    ctx.moveTo(0, VIEW_H);
    for (let sx = 0; sx <= VIEW_W + 8; sx += 8) {
      let h = r.base - yOff;
      for (const w of r.waves) h += Math.sin(((sx + off) / w.len) * 6.283 + w.phase) * w.amp;
      ctx.lineTo(sx, h);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.closePath();
    ctx.fillStyle = r.color;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.globalAlpha = 0.35;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /* дальше — мир: камера и масштаб */
  ctx.save();
  ctx.scale(z, z);
  ctx.translate(-cam.x, -cam.y);
  const x0 = cam.x - 20;
  const x1 = cam.x + VIEW_W / z + 20;
  const bottom = cam.y + VIEW_H / z + 40;

  // камни рисуются ДО склона: нижняя часть уходит под снег, и на неровном склоне
  // камень выглядит вкопанным, а не висящим или наложенным поверх
  for (const rk of s.rocks) {
    if (rk.broken || rk.x < x0 - 40 || rk.x > x1 + 40) continue;
    const gy = s.terrain.y(rk.x);
    const half = rk.h * 1.05;
    // запас вниз — чтобы низ был под снегом с обеих сторон даже на крутом склоне
    const sink = rk.h * 0.6 + half * Math.abs(s.terrain.slope(rk.x));
    ctx.beginPath();
    ctx.ellipse(rk.x, gy - rk.h * 0.45, half, rk.h * 0.75, 0, Math.PI, 0);
    ctx.lineTo(rk.x + half, gy + sink);
    ctx.lineTo(rk.x - half, gy + sink);
    ctx.closePath();
    ctx.fillStyle = "#9a8f86";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // склон
  ctx.beginPath();
  ctx.moveTo(x0, bottom);
  for (let x = x0; x <= x1; x += 6) ctx.lineTo(x, s.terrain.y(x));
  ctx.lineTo(x1, bottom);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, cam.y, 0, bottom);
  g.addColorStop(0, "#f7f3ea");
  g.addColorStop(1, "#dcd2ec");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.beginPath();
  for (let x = x0; x <= x1; x += 6) ctx[x === x0 ? "moveTo" : "lineTo"](x, s.terrain.y(x));
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // трамплины: дощатый подъём с обрывом на краю
  for (const rp of s.ramps) {
    const end = rp.x + rp.len;
    if (end < x0 - 20 || rp.x > x1 + 20) continue;
    ctx.beginPath();
    ctx.moveTo(rp.x, s.terrain.y(rp.x));
    for (let x = rp.x; x <= end; x += 5) ctx.lineTo(x, groundY(s, x));
    ctx.lineTo(end, groundY(s, end));
    ctx.lineTo(end, s.terrain.y(end) + 3);
    for (let x = end; x >= rp.x; x -= 10) ctx.lineTo(x, s.terrain.y(x) + 3);
    ctx.closePath();
    ctx.fillStyle = "#d9a066";
    ctx.fill();
    // доски
    ctx.save();
    ctx.clip();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(28, 25, 23, .35)";
    for (let x = rp.x + rp.len * 0.35; x < end; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, groundY(s, x) - 2);
      ctx.lineTo(x, s.terrain.y(x) + 4);
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.moveTo(rp.x, s.terrain.y(rp.x));
    for (let x = rp.x; x <= end; x += 5) ctx.lineTo(x, groundY(s, x));
    ctx.lineTo(end, groundY(s, end));
    ctx.lineTo(end, s.terrain.y(end) + 3);
    ctx.stroke();
  }

  // монетки (сплющиваются — будто крутятся)
  const spinK = Math.abs(Math.sin(s.time * 4));
  for (const c of s.coins) {
    if (c.taken || c.x < x0 || c.x > x1) continue;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 3 + 8 * spinK, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f6d55c";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // снежная пыль из-под доски
  if (p.grounded && Math.random() < 0.7)
    look.dust.push({ x: p.x - 10, y: p.y - 2, vx: -40 - Math.random() * 60, vy: -40 - Math.random() * 60, t: 0 });
  ctx.fillStyle = "#ffffff";
  for (const d of look.dust) {
    d.t += dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.vy += 200 * dt;
    ctx.globalAlpha = Math.max(0, 1 - d.t / 0.6);
    ctx.beginPath();
    ctx.arc(d.x, d.y, 4 - d.t * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  look.dust = look.dust.filter((d) => d.t < 0.6);

  // осколки
  for (const d of look.debris) {
    d.t += dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.vy += 900 * dt;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.spin + d.t * 8);
    ctx.globalAlpha = Math.max(0, 1 - d.t / 1.2);
    ctx.fillStyle = "#9a8f86";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-d.r, -d.r * 0.4);
    ctx.lineTo(d.r * 0.3, -d.r);
    ctx.lineTo(d.r, d.r * 0.5);
    ctx.lineTo(-d.r * 0.5, d.r * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  look.debris = look.debris.filter((d) => d.t < 1.2);

  drawRider(ctx, s);

  // всплывающие надписи
  for (const pp of look.popups) {
    pp.t += dt;
    const a = Math.max(0, 1 - pp.t / 1.4);
    ctx.globalAlpha = a;
    ctx.textAlign = "center";
    ctx.font = `28px ${HAND}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#fff";
    const y = pp.y - pp.t * 50;
    ctx.strokeText(pp.text, pp.x, y);
    ctx.fillStyle = pp.color;
    ctx.fillText(pp.text, pp.x, y);
    if (pp.sub) {
      ctx.font = "bold 16px system-ui, sans-serif";
      ctx.strokeText(pp.sub, pp.x, y + 22);
      ctx.fillStyle = INK;
      ctx.fillText(pp.sub, pp.x, y + 22);
    }
  }
  ctx.globalAlpha = 1;
  look.popups = look.popups.filter((pp) => pp.t < 1.4);

  ctx.restore();
}

/** временный герой: доска и фигурка цвета персонажа */
function drawRider(ctx: CanvasRenderingContext2D, s: RunState) {
  const p = s.rider;
  const c = s.char;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  // неуязвимость после комбо: золотое мерцающее сияние (последняя секунда — мигает)
  if (s.power > 0 && (s.power > 1 || Math.floor(s.time * 10) % 2 === 0)) {
    const r = 46 + Math.sin(s.time * 12) * 4;
    const glow = ctx.createRadialGradient(0, -30, 6, 0, -30, r);
    glow.addColorStop(0, "rgba(255, 236, 140, .85)");
    glow.addColorStop(0.6, "rgba(246, 213, 92, .35)");
    glow.addColorStop(1, "rgba(246, 213, 92, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -30, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  // доска
  ctx.beginPath();
  ctx.roundRect(-26, -7, 52, 8, 4);
  ctx.fillStyle = c.board;
  ctx.fill();
  ctx.stroke();
  // ножки
  ctx.beginPath();
  ctx.moveTo(-7, -7);
  ctx.lineTo(-5, -22);
  ctx.moveTo(7, -7);
  ctx.lineTo(5, -22);
  ctx.stroke();
  // туловище
  ctx.beginPath();
  ctx.ellipse(0, -32, 13, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = c.body;
  ctx.fill();
  ctx.stroke();
  // голова
  ctx.beginPath();
  ctx.arc(4, -55, 12, 0, Math.PI * 2);
  ctx.fillStyle = c.body;
  ctx.fill();
  ctx.stroke();
  // глаз и шарф
  ctx.beginPath();
  ctx.arc(9, -57, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-10, -44);
  ctx.quadraticCurveTo(-26, -44 - Math.sin(s.time * 14) * 4, -34, -38);
  ctx.lineWidth = 5;
  ctx.strokeStyle = s.power > 0 ? "#f2b33d" : "#e0604f";
  ctx.stroke();
  // щит — светящийся пузырь вокруг
  if (s.buffs.shield) {
    ctx.beginPath();
    ctx.arc(0, -32, 42, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(140, 197, 221, .9)";
    ctx.fillStyle = "rgba(140, 197, 221, .15)";
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
