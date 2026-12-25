/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — РИСОВАНИЕ НА CANVAS
   Временная графика из фигур, пока нет рисунков: небо, три ряда гор
   с параллаксом, склон, камни, монетки, герой, всплывающие надписи.
   Когда появятся рисунки, меняются только функции этого файла.
   ===================================================================== */

import { chasmAt, groundY, honeyAt, syrupAt, type Honey, type RunState } from "@/safari/engine";
import { chasmWallX, rng } from "@/safari/terrain";
import { getBoard, type Board } from "@/safari/content";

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
  /** травинки и пыльца из-под доски */
  dust: { x: number; y: number; vx: number; vy: number; t: number }[];
  /** осколки разбитых камней */
  /** шлейф доски: нарисованные частички из-под хвоста */
  trail: TrailBit[];
  trailT: number;
  /** радужная струя: где был хвост доски последние доли секунды */
  ribbon: { x: number; y: number; t: number }[];
  debris: { x: number; y: number; vx: number; vy: number; r: number; spin: number; t: number }[];
  ridges: Ridge[];
  /** подсказку про мёд уже показали в этом забеге */
  honeyHinted?: boolean;
  /** круги по мёду: от отскоков, въезда и от доски на ходу */
  ripples: { x: number; t0: number; amp: number }[];
  /** медовые брызги */
  drops: { x: number; y: number; vx: number; vy: number; r: number; t: number }[];
  /** когда доска последний раз пустила волну на ходу */
  wakeT: number;
  /** пружинящие лепестки: x трамплина → когда и как сильно его толкнули */
  springs: Map<number, { t0: number; amp: number }>;
  /** на каком трамплине герой стоял в прошлом кадре и был ли на земле */
  onRamp?: number;
  wasGrounded?: boolean;
  /** изгиб растений на ветру (пружинка у каждого): номер клетки → наклон и скорость */
  deco: Map<number, { b: number; v: number }>;
  /** время суток и погода */
  env: EnvState;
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
    trail: [],
    trailT: 0,
    ribbon: [],
    debris: [],
    ripples: [],
    drops: [],
    wakeT: 0,
    springs: new Map(),
    deco: new Map(),
    env: newEnv(r),
    ridges: [ridge(0.06, "#b9a7d6", 250, 90, true), ridge(0.16, "#9d8ac4", 320, 60), ridge(0.3, "#8fb07a", 395, 38)],
  };
}

/** камера: герой на трети экрана слева, отдаляется, когда он высоко в воздухе */
export function moveCamera(look: Look, s: RunState, dt: number) {
  const p = s.rider;
  const ground = s.terrain.y(p.x);
  const height = Math.max(0, ground - p.y);
  let zoomTarget = Math.max(0.68, Math.min(1, 1 - (height - 60) / 700));
  // над пропастью камера отъезжает, чтобы был виден дальний край
  const c = s.terrain.chasmAt(p.x, 30);
  if (c && !p.grounded && p.x < c.x + c.w) zoomTarget = Math.min(zoomTarget, Math.max(0.68, 0.92 - c.w / 1400));
  look.cam.zoom += (zoomTarget - look.cam.zoom) * Math.min(1, dt * 3);
  const z = look.cam.zoom;
  look.cam.x = p.x - (VIEW_W * 0.3) / z;
  // по вертикали держим середину между героем и землёй под ним;
  // падает в пропасть — камера остаётся у края, а герой проваливается вниз за экран
  const fy = s.falling ? Math.min(p.y, s.terrain.y(s.falling.x + s.falling.w) + 40) : p.y;
  const focus = (fy + Math.min(ground, fy + 200)) / 2;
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

/** всплеск мёда: волна, расходящаяся от точки, и брызги (strength — высота волны, px) */
export function addSplash(look: Look, s: RunState, x: number, strength: number) {
  const h = honeyAt(s, x);
  if (!h) return;
  look.ripples.push({ x, t0: s.time, amp: strength });
  const n = Math.round(strength * 0.9);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const v = 120 + Math.random() * strength * 22;
    look.drops.push({ x: x + (Math.random() - 0.5) * 30, y: h.level, vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v, r: 2.5 + Math.random() * 3.5, t: 0 });
  }
}

/** смещение поверхности мёда вниз (px) в точке x: лёгкая зыбь + круги от всплесков.
    У берегов волны гаснут */
export function honeyWave(look: Look, s: RunState, h: Honey, x: number) {
  const t = s.time;
  const shore = Math.max(0, Math.min(1, (x - h.x) / 45, (h.x + h.len - x) / 45));
  let d = 1.6 * Math.sin(x / 55 + t * 2.2) + 0.9 * Math.sin(x / 21 - t * 3.1) + 0.6 * Math.sin(x / 97 + t * 1.3);
  for (const r of look.ripples) {
    if (r.x < h.x || r.x > h.x + h.len) continue;
    const age = t - r.t0;
    const dist = Math.abs(x - r.x);
    // ямка в месте удара, которая потом раскачивается вверх-вниз
    d += r.amp * Math.exp(-age * 2.4) * Math.cos(age * 9) * Math.exp(-((dist / 48) ** 2));
    // расходящийся вал: мёд густой, волна идёт медленно и быстро гаснет
    const off = dist - 150 * age;
    d += -r.amp * 0.8 * Math.exp(-age * 1.3) * Math.exp(-((off / 60) ** 2)) * Math.cos(off / 14);
  }
  return d * shore;
}

export function addPopup(look: Look, s: RunState, text: string, color: string, sub?: string) {
  look.popups.push({ text, sub, x: s.rider.x, y: s.rider.y - 70, t: 0, color });
}

/** кадр целиком: небо (время суток), горы и мир — отдельным слоем, который подкрашивается
    под время суток и погоду, поверх — лучи солнца, дождь и всплывающие надписи */
export function draw(ctx: CanvasRenderingContext2D, s: RunState, look: Look, dt: number) {
  const env = updateEnv(look, s, dt);
  drawSky(ctx, look, env, s.time);

  // горы и мир рисуем в отдельный слой: так их можно подкрасить (вечер, ночь, дождь), не трогая неба
  const L = layerFor(ctx);
  L.setTransform(1, 0, 0, 1, 0, 0);
  L.clearRect(0, 0, L.canvas.width, L.canvas.height);
  L.setTransform(ctx.getTransform());
  drawScene(L, s, look, dt);
  if (env.tintA > 0.003) {
    L.save();
    L.setTransform(1, 0, 0, 1, 0, 0);
    L.globalCompositeOperation = "source-atop"; // только там, где что-то нарисовано
    L.globalAlpha = env.tintA;
    L.fillStyle = env.tint;
    L.fillRect(0, 0, L.canvas.width, L.canvas.height);
    L.restore();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(L.canvas, 0, 0);
  ctx.restore();

  drawRays(ctx, env, s.time, look.cam.x);
  drawWind(ctx, look, env, dt);
  drawRain(ctx, s, look, env, dt);

  // монетки и бонусы светятся — поверх подкраски вечера и ночи
  ctx.save();
  ctx.scale(look.cam.zoom, look.cam.zoom);
  ctx.translate(-look.cam.x, -look.cam.y);
  drawLitItems(ctx, s, look, env);
  ctx.restore();

  // всплывающие надписи — поверх всего и не темнеют ночью
  ctx.save();
  ctx.scale(look.cam.zoom, look.cam.zoom);
  ctx.translate(-look.cam.x, -look.cam.y);
  drawPopups(ctx, look, dt);
  ctx.restore();
}

function drawScene(ctx: CanvasRenderingContext2D, s: RunState, look: Look, dt: number) {
  const { cam } = look;
  const z = cam.zoom;
  const p = s.rider;

  /* дальние ряды гор: рисуются в экранных координатах со своим сдвигом */
  loadArt();
  for (const [ri, r] of look.ridges.entries()) {
    const off = cam.x * r.k;
    // лёгкий вертикальный параллакс — от отклонения камеры, в пределах ±40 единиц
    const yOff = Math.max(-40, Math.min(40, ((cam.y - (look.baseY ?? cam.y)) * r.k) / 2));
    // нарисованный ряд: картинка во весь экран, повторяется по горизонтали; если ряд приподнялся —
    // снизу продолжаем его нижним цветом
    const img = art.ridges[ri];
    if (img) {
      const w = img.width / ART_SCALE;
      const h = img.height / ART_SCALE;
      const y = -yOff;
      for (let x = -(((off % w) + w) % w); x < VIEW_W; x += w) ctx.drawImage(img, x, y, w + 0.5, h);
      if (y + h < VIEW_H) {
        ctx.fillStyle = ridgeBottom(img);
        ctx.fillRect(0, y + h - 1, VIEW_W, VIEW_H - y - h + 1);
      }
      continue;
    }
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

  // стволы леса за склоном: основания прячутся за землёй
  drawForest(ctx, s, look, bottom, false);
  // низкая трава, задний ряд — за склоном, торчит из-за кромки
  drawTufts(ctx, s, look, x0, x1, false);
  // декор — трава, кусты, цветы — тоже ДО склона: корни уходят под землю
  drawDeco(ctx, s, look, x0, x1, dt);

  // камни рисуются ДО склона: нижняя часть уходит под снег, и на неровном склоне
  // камень выглядит вкопанным, а не висящим или наложенным поверх
  for (const rk of s.rocks) {
    if (rk.broken || rk.x < x0 - 40 || rk.x > x1 + 40) continue;
    const gy = s.terrain.y(rk.x);
    const half = rk.h * 1.05;
    // запас вниз — чтобы низ был под снегом с обеих сторон даже на крутом склоне
    const sink = rk.h * 0.6 + half * Math.abs(s.terrain.slope(rk.x));
    const img = rockArt(rk.x);
    if (img) {
      drawRockArt(ctx, img, rk.x, gy, rk.h, sink);
      continue;
    }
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
  for (let x = x0; x <= x1; x += 6) {
    const c = s.terrain.chasmAt(x);
    if (c && x > c.x && x < c.x + c.w) {
      // у пропасти склон обрывается: спускаемся по ближней стенке и поднимаемся по дальней
      const { L, R } = chasmFaces(s, c.x, c.w, bottom);
      for (const [px, py] of L) ctx.lineTo(px, py);
      for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
      x = c.x + c.w;
    }
    ctx.lineTo(x, s.terrain.y(x));
  }
  ctx.lineTo(x1, bottom);
  ctx.closePath();
  const ground = groundArt(ctx);
  if (ground) {
    // нарисованная земля: заливка — бесшовной текстурой, по линии склона — изогнутая полоса кромки
    ctx.fillStyle = ground.fill;
    ctx.fill();
    drawEdge(ctx, s, ground.edge, x0, x1);
    // низкая трава, передний ряд — поверх кромки, камней и корней декора: даёт объём
    drawTufts(ctx, s, look, x0, x1, true);
  } else {
    // травяной склон: сверху светлая трава, вглубь — темнее
    const g = ctx.createLinearGradient(0, cam.y, 0, bottom);
    g.addColorStop(0, "#a9d387");
    g.addColorStop(1, "#6f9e58");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    let pen = false;
    for (let x = x0; x <= x1; x += 6) {
      const c = s.terrain.chasmAt(x);
      if (c && x > c.x && x < c.x + c.w) {
        // край пропасти — ровно в точке обрыва
        if (pen) ctx.lineTo(c.x, s.terrain.y(c.x));
        pen = false;
        continue;
      }
      if (!pen) {
        const c0 = s.terrain.chasmAt(x - 6);
        if (c0 && x - 6 < c0.x + c0.w) ctx.moveTo(c0.x + c0.w, s.terrain.y(c0.x + c0.w));
        else ctx.moveTo(x, s.terrain.y(x));
        if (c0) ctx.lineTo(x, s.terrain.y(x));
        pen = true;
      } else ctx.lineTo(x, s.terrain.y(x));
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    // травинки вдоль края склона (стоят на месте в мире, поэтому видно движение)
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#4f7f3c";
    ctx.beginPath();
    for (let x = Math.ceil(x0 / 23) * 23; x <= x1; x += 23) {
      const k = Math.sin(x * 12.9898) * 43758.5453;
      const r = k - Math.floor(k);
      if (r < 0.45) continue;
      if (chasmAt(s, x - 6) || chasmAt(s, x + 6)) continue;
      const gy = s.terrain.y(x);
      const h = 6 + r * 8;
      ctx.moveTo(x - 3, gy + 1);
      ctx.lineTo(x - 5, gy - h);
      ctx.moveTo(x + 2, gy + 1);
      ctx.lineTo(x + 4, gy - h * 0.8);
    }
    ctx.stroke();
  }

  // пропасти: тёмная расщелина с земляными стенками
  for (const c of s.chasms) {
    if (c.x + c.w < x0 - 40 || c.x > x1 + 40) continue;
    drawChasm(ctx, s, c.x, c.w, bottom);
  }

  // лепесток пружинит: прогибается, когда герой на него приземляется или отталкивается от него
  updateSprings(look, s);

  // трамплины-лепестки: огромный лепесток лежит на склоне, кончик приподнят
  for (const rp of s.ramps) {
    const end = rp.x + rp.len;
    if (end < x0 - 20 || rp.x > x1 + 20) continue;
    const pimg = petalArt();
    if (pimg) {
      drawPetalArt(ctx, s, pimg, rp, springAt(look, s, rp.x));
      continue;
    }
    const tipY = groundY(s, end);
    const restX = rp.x + rp.len * 0.55; // где низ лепестка ложится на землю
    const petal = () => {
      ctx.beginPath();
      ctx.moveTo(rp.x - 6, s.terrain.y(rp.x - 6) + 2);
      for (let x = rp.x; x <= end; x += 5) ctx.lineTo(x, groundY(s, x));
      ctx.quadraticCurveTo(end + 14, tipY - 6, end + 6, tipY + 8); // скруглённый кончик
      ctx.quadraticCurveTo(end - rp.len * 0.15, s.terrain.y(end) - rp.h * 0.15, restX, s.terrain.y(restX) + 2); // нижняя сторона
      for (let x = restX; x >= rp.x - 6; x -= 10) ctx.lineTo(x, s.terrain.y(x) + 2);
      ctx.closePath();
    };
    petal();
    const pg = ctx.createLinearGradient(rp.x, 0, end, 0);
    pg.addColorStop(0, "#f6c6d8");
    pg.addColorStop(1, "#e98bb0");
    ctx.fillStyle = pg;
    ctx.fill();
    // прожилки
    ctx.save();
    ctx.clip();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(160, 60, 100, .35)";
    ctx.beginPath();
    for (let x = rp.x + 10; x <= end; x += 5) {
      const y = groundY(s, x) + 10 + (x - rp.x) * 0.02;
      if (x === rp.x + 10) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = 1; i <= 3; i++) {
      const vx = rp.x + rp.len * (0.3 + i * 0.17);
      ctx.moveTo(vx, groundY(s, vx) + 10);
      ctx.lineTo(vx - 18, groundY(s, vx - 18) + 2);
    }
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    petal();
    ctx.stroke();
  }

  // медовые озёра: мёд заполняет впадину гладью, по которой бегут волны
  look.ripples = look.ripples.filter((r) => s.time - r.t0 < 3.5);
  const onHoney = p.grounded ? honeyAt(s, p.x) : null;
  if (onHoney && s.time - look.wakeT > 0.22) {
    // доска на ходу пускает мелкую волну
    look.wakeT = s.time;
    look.ripples.push({ x: p.x, t0: s.time, amp: 2.5 });
  }
  for (const h of s.honey) {
    const end = h.x + h.len;
    if (end < x0 - 20 || h.x > x1 + 20) continue;
    const L = h.level;
    const surf: [number, number][] = [];
    for (let x = h.x; x < end; x += 5) surf.push([x, L + honeyWave(look, s, h, x)]);
    surf.push([end, L]);
    let bottom = L;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(h.x, L);
    for (const [x, y] of surf) ctx.lineTo(x, y);
    for (let x = end; x >= h.x; x -= 6) {
      const y = s.terrain.y(x) + 2;
      bottom = Math.max(bottom, y);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const hart = honeyArt(ctx, s.time);
    if (hart) {
      // нарисованный мёд: толща — анимированной бесшовной текстурой (пузыри поднимаются и лопаются),
      // поверх — затемнение в глубину, по волнам — полоса поверхности с контуром
      ctx.fillStyle = hart.fill;
      ctx.fill();
      const dg = ctx.createLinearGradient(0, L, 0, bottom);
      dg.addColorStop(0, "rgba(150, 70, 0, 0)");
      dg.addColorStop(0.4, "rgba(150, 70, 0, .12)");
      dg.addColorStop(1, "rgba(120, 50, 0, .45)");
      ctx.fillStyle = dg;
      ctx.fill();
      // полоса поверхности не должна вылезать на траву у берегов — режем по форме озера (чуть выше глади — для контура)
      ctx.save();
      ctx.beginPath();
      surf.forEach(([x, y], i) => (i ? ctx.lineTo(x, y - 6) : ctx.moveTo(x, y - 6)));
      for (let x = end; x >= h.x; x -= 6) ctx.lineTo(x, s.terrain.y(x) + 2);
      ctx.closePath();
      ctx.clip();
      drawHoneySurface(ctx, hart.surface, surf);
      ctx.restore();
    } else {
      const hg = ctx.createLinearGradient(0, L - 10, 0, bottom);
      hg.addColorStop(0, "#ffd36a");
      hg.addColorStop(0.35, "#f5b73a");
      hg.addColorStop(1, "#d98a17");
      ctx.fillStyle = hg;
      ctx.fill();
      // пузырьки в толще
      ctx.fillStyle = "rgba(255, 236, 170, .55)";
      for (let i = 0; i < h.len / 90; i++) {
        const bx = h.x + ((i * 97 + 40) % h.len);
        const depth = s.terrain.y(bx) - L;
        if (depth < 20) continue;
        const by = L + depth * (0.35 + ((i * 37) % 50) / 100) - ((s.time * 6 + i * 13) % 12);
        ctx.beginPath();
        ctx.arc(bx, by, 3 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      // светлая полоса под гребнями: на вершинах волн мёд светлее
      ctx.beginPath();
      surf.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + 5) : ctx.moveTo(x, y + 5)));
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(255, 244, 200, .55)";
      ctx.stroke();
      // тёмная кромка по волнам
      ctx.beginPath();
      surf.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    // блики плывут по гребням
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 252, 235, .9)";
    for (let i = 0; i < Math.max(1, Math.floor(h.len / 200)); i++) {
      const bx = h.x + 30 + ((i * 200 + s.time * 12) % Math.max(60, h.len - 90));
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) {
        const x = bx + k * 6;
        const y = L + honeyWave(look, s, h, x) + 6;
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  // сиропные облачка: струйка сиропа льётся на склон и стекает по нему
  for (const sy of s.syrups) {
    if (sy.x + sy.len < x0 - 40 || sy.x > x1 + 120) continue;
    drawSyrup(ctx, s, sy.x, sy.len);
  }

  // медовые брызги
  ctx.fillStyle = "#f5b73a";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  for (const d of look.drops) {
    d.t += dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.vy += 1100 * dt;
    ctx.beginPath();
    // капля вытягивается по направлению полёта
    const a = Math.atan2(d.vy, d.vx);
    ctx.ellipse(d.x, d.y, d.r * 1.4, d.r, a, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  look.drops = look.drops.filter((d) => {
    const h = honeyAt(s, d.x);
    const floor = h ? h.level : groundY(s, d.x);
    if (d.t > 0.1 && d.y > floor) {
      // упала обратно в мёд — маленький кружок
      if (h && d.r > 4.5) look.ripples.push({ x: d.x, t0: s.time, amp: 1.5 });
      return false;
    }
    return d.t < 2;
  });

  // монетки и бонусы рисуются позже, поверх подкраски вечера и ночи, — они светятся (drawLitItems)

  // из-под доски на мёде и сиропе летят капли (на траве — только шлейф самой доски)
  if (p.grounded && s.rider.speed > 0 && (honeyAt(s, p.x) || syrupAt(s, p.x)) && Math.random() < 0.7)
    look.dust.push({ x: p.x - 10, y: p.y - 2, vx: -40 - Math.random() * 60, vy: -40 - Math.random() * 60, t: 0 });
  // на мёде из-под доски летят медовые капли
  ctx.fillStyle = !p.grounded ? "#d9efb8" : honeyAt(s, p.x) ? "#f2b33d" : syrupAt(s, p.x) ? "#f58fbf" : "#d9efb8";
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

  // на мёде герой покачивается вместе с волнами
  const bob = onHoney ? honeyWave(look, s, onHoney, p.x) : 0;
  ctx.translate(0, bob);
  // магнит: от героя расходятся красноватые круги
  if (s.magnet > 0) {
    ctx.save();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 2; i++) {
      const k = (s.time * 1.3 + i * 0.5) % 1;
      ctx.globalAlpha = (1 - k) * 0.6 * Math.min(1, s.magnet);
      ctx.strokeStyle = "#e0505a";
      ctx.beginPath();
      ctx.arc(p.x, p.y - 22, 20 + k * 60, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  // пёрышко: кружит над героем, в конце мигает
  if (s.feather > 0 && (s.feather > 1.5 || Math.floor(s.time * 8) % 2 === 0)) {
    const a = s.time * 2.4;
    const fx = p.x + Math.cos(a) * 26;
    const fy = p.y - 64 + Math.sin(a * 2) * 5;
    const fimg = itemArt("feather");
    if (fimg) drawItem(ctx, fimg, fx, fy, 0.6, Math.sin(a) * 0.5);
    else drawFeather(ctx, fx, fy, 0.95, Math.sin(a) * 0.5);
  }
  // тотем возврата при себе: маленький, парит у героя за спиной
  if (s.totem) {
    const tx = p.x - 34;
    const ty = p.y - 70 + Math.sin(s.time * 2.2) * 4;
    const timg = itemArt("totem");
    if (timg) drawItem(ctx, timg, tx, ty, 0.5, Math.sin(s.time * 1.7) * 0.15);
    else drawTotemFallback(ctx, tx, ty, 0);
  }

  // разгон от сиропа: розовые полосы скорости за героем
  if (s.boost > 0) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const k = (s.time * 7 + i * 0.37) % 1;
      const ly = p.y - 14 - i * 9 + Math.sin(i * 2.3) * 3;
      const lx = p.x - 30 - k * 70;
      ctx.globalAlpha = Math.min(1, s.boost * 1.5) * (1 - k) * 0.85;
      ctx.strokeStyle = i % 2 ? "#f58fbf" : "#ffd0e4";
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx - 30, ly);
      ctx.stroke();
    }
    ctx.restore();
  }
  drawTrail(ctx, s, look, dt);
  drawRibbon(ctx, s, look, 1, false);
  drawRider(ctx, s, springLift(look, s));
  ctx.translate(0, -bob);
  if (!s.zen) drawAvalanche(ctx, s, x0);
  // стволы на самом переднем плане: герой проезжает за ними
  drawForest(ctx, s, look, bottom, true);

  ctx.restore();
}

function drawPopups(ctx: CanvasRenderingContext2D, look: Look, dt: number) {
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
}

/** Лавина из листьев: стена из кружащихся листьев, передний край — s.avalanche.x */
const LEAF_COLORS = ["#e7a33e", "#d9642f", "#f2c94c", "#8fb35a", "#c94f3f", "#b5c45e"];
function drawAvalanche(ctx: CanvasRenderingContext2D, s: RunState, x0: number) {
  const front = s.avalanche.x;
  if (front < x0 - 260) return; // ещё далеко за левым краем
  const H = 230; // высота вала над склоном
  const t = s.time;
  // тело вала: идёт вдоль склона от левого края экрана до фронта, верх и фронт волнистые
  ctx.beginPath();
  ctx.moveTo(x0 - 40, s.terrain.y(x0 - 40) + 6);
  for (let x = x0 - 40; x < front - 30; x += 20) ctx.lineTo(x, s.terrain.y(x) - H + Math.sin(t * 3 + x * 0.03) * 12);
  // передний край — сверху вниз, клубится
  for (let y = 0; y <= H; y += 10) {
    const k = y / H;
    const bulge = Math.sin(t * 5 + y * 0.05) * 14 + Math.sin(t * 2.3 + y * 0.11) * 10 + k * 25;
    const x = front - 30 + bulge;
    ctx.lineTo(x, s.terrain.y(x) - (H - y));
  }
  // низ — по склону обратно к левому краю (вал лежит на траве, а не уходит под землю)
  for (let x = front; x >= x0 - 40; x -= 20) ctx.lineTo(x, s.terrain.y(x) + 6);
  ctx.closePath();
  const g = ctx.createLinearGradient(front - 400, 0, front + 30, 0);
  g.addColorStop(0, "#9c4a2a");
  g.addColorStop(0.6, "#d0703a");
  g.addColorStop(1, "#e9a64b");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // кружащиеся листья по фронту и впереди него
  const n = 46;
  for (let i = 0; i < n; i++) {
    const seed = Math.sin(i * 91.17) * 1000;
    const fr = seed - Math.floor(seed);
    const phase = t * (1.5 + fr * 2) + i;
    const lx = front - 260 + ((i * 37 + t * 120 * (0.5 + fr)) % 330);
    const ly = s.terrain.y(front) - 20 - ((i * 53) % H) + Math.sin(phase) * 18;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(phase * 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 4.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = LEAF_COLORS[i % LEAF_COLORS.length];
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }
}

/** временный герой: доска и фигурка цвета персонажа */
function drawRider(ctx: CanvasRenderingContext2D, s: RunState, lift = 0) {
  const p = s.rider;
  const c = s.char;
  ctx.save();
  ctx.translate(p.x, p.y + lift);
  // падает в пропасть — уменьшается, будто улетает в глубину
  if (s.falling) {
    const d = p.y - s.terrain.y(s.falling.x + s.falling.w);
    const k = Math.max(0.12, 1 - d / 520);
    ctx.translate(0, -34);
    ctx.scale(k, k);
    ctx.translate(0, 34);
    ctx.globalAlpha = Math.min(1, k * 2.2);
  }
  // какой кадр нужен: упал — лежит, в воздухе крутит сальто — сальто, иначе — прыжок, на земле — езда
  const anim = s.knocked ? "fall" : p.grounded ? "ride" : p.angVel < -2 ? "spin" : "jump";
  const sprite = heroFrame(c.id, s.time, anim);
  // нарисованный кадр падения уже лежит — его не валим набок, только вздрагивает от тапов
  const lying = s.knocked && sprite?.anim === "fall";
  const shake = s.knocked ? Math.sin(s.time * 30) * 0.03 * s.getUp : 0;
  ctx.rotate(p.angle + shake + (s.knocked && !lying ? -1.35 : 0));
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
  // доска (косметика: выбирается в магазине); упал — доски нет
  if (!s.knocked) {
    const b = getBoard(s.board);
    drawBoard(ctx, b, c.board, s.time);
    // у нарисованной доски дека выше, чем у плоской: герой встаёт на неё
    ctx.translate(0, boardDeck(b) + 7);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  // нарисованный герой: кадр стоит ступнями на доске (лёжа — прямо на земле)
  if (sprite) {
    const k = 1 / ART_SCALE;
    const base = lying ? 0 : -7;
    ctx.drawImage(sprite.img, -sprite.img.width * k * 0.5, base - sprite.feet * k, sprite.img.width * k, sprite.img.height * k);
    drawShield(ctx, s);
    ctx.restore();
    return;
  }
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
  drawShield(ctx, s);
  ctx.restore();
}

/** щит — светящийся пузырь вокруг героя */
function drawShield(ctx: CanvasRenderingContext2D, s: RunState) {
  if (!s.buffs.shield) return;
  ctx.beginPath();
  ctx.arc(0, -34, 46, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(140, 197, 221, .9)";
  ctx.fillStyle = "rgba(140, 197, 221, .15)";
  ctx.fill();
  ctx.stroke();
}

/* ---------- нарисованные герои ----------
   Кадры 288×288 (×3) в public/game/safari/heroes/<id>/<анимация>-N.png.
   feet — на какой высоте в картинке подошвы (px сверху): этой линией герой встаёт на верх доски.
   Пока у героя нет кадров, он рисуется фигурками. */

type HeroAnim = "ride" | "jump" | "spin" | "fall";
/** анимации героя: сколько кадров, скорость и где подошвы (у разных поз — разная высота) */
const HERO_ART: Record<string, Partial<Record<HeroAnim, { n: number; fps: number; feet: number }>>> = {
  lyupi: {
    ride: { n: 4, fps: 8, feet: 264 },
    jump: { n: 4, fps: 8, feet: 237 },
    spin: { n: 4, fps: 10, feet: 231 },
    // как у Пупо: линия земли чуть выше низа тела — тело немного уходит в траву, без щели
    fall: { n: 4, fps: 6, feet: 269 },
  },
  pupo: {
    ride: { n: 4, fps: 8, feet: 257 },
    jump: { n: 4, fps: 8, feet: 236 },
    spin: { n: 4, fps: 10, feet: 234 },
    // лёжа «подошвы» — линия, по которой тело ложится на землю: чуть выше низа (285), чтобы тело
    // немного уходило в траву и на выпуклом склоне не было щели
    fall: { n: 4, fps: 6, feet: 267 },
  },
};
const heroImgs: Record<string, HTMLImageElement[]> = {};

/** кадр анимации: want — какая нужна; если она не нарисована — сальто → прыжок → езда, падение → езда */
function heroFrame(id: string, t: number, want: HeroAnim = "ride"): { img: HTMLImageElement; feet: number; anim: HeroAnim } | null {
  const set = HERO_ART[id];
  if (!set || typeof window === "undefined") return null;
  const name: HeroAnim =
    want === "fall" ? (set.fall ? "fall" : "ride") : want === "spin" && set.spin ? "spin" : want !== "ride" && set.jump ? "jump" : "ride";
  const a = set[name];
  if (!a) return null;
  // грузим сразу все анимации героя, чтобы в прыжке не мигало
  for (const [k, v] of Object.entries(set) as [HeroAnim, { n: number }][]) {
    const key = `${id}/${k}`;
    if (heroImgs[key]) continue;
    heroImgs[key] = [];
    for (let i = 1; i <= v.n; i++) {
      const img = new Image();
      img.src = `/game/safari/heroes/${id}/${k}-${i}.png`;
      heroImgs[key].push(img);
    }
  }
  const frames = heroImgs[`${id}/${name}`];
  if (!frames.every((f) => f.complete && f.naturalWidth)) {
    // эта анимация ещё грузится — пока показываем попроще
    return name === "ride" ? null : heroFrame(id, t, name === "spin" ? "jump" : "ride");
  }
  return { img: frames[Math.floor(t * a.fps) % frames.length], feet: a.feet, anim: name };
}

/* ---------- нарисованный мёд ----------
   honey-1..N.png 384×384 (×3) — бесшовная во все стороны толща, кадры анимации (пузыри поднимаются и лопаются).
   Текстура привязана к миру: стоит на месте, озеро «заливает» её. honey-surface.png 512×48 —
   бесшовная по горизонтали полоса поверхности, контур на y ≈ 10; режется на столбики и ложится по волнам. */
const HONEY_ART = { frames: 11, fps: 8, line: 10 };
const honeyImgs: { fill: (HTMLImageElement | undefined)[]; surface?: HTMLImageElement; loading?: boolean } = { fill: [] };
const honeyPatterns = new WeakMap<HTMLImageElement, CanvasPattern>();
function honeyArt(ctx: CanvasRenderingContext2D, t: number) {
  if (!honeyImgs.loading && typeof window !== "undefined") {
    honeyImgs.loading = true;
    for (let i = 0; i < HONEY_ART.frames; i++) {
      const img = new Image();
      img.onload = () => (honeyImgs.fill[i] = img);
      img.src = `/game/safari/honey-${i + 1}.png`;
    }
    const sf = new Image();
    sf.onload = () => (honeyImgs.surface = sf);
    sf.src = "/game/safari/honey-surface.png";
  }
  if (!honeyImgs.surface || honeyImgs.fill.filter(Boolean).length < HONEY_ART.frames) return null;
  const img = honeyImgs.fill[Math.floor(t * HONEY_ART.fps) % HONEY_ART.frames]!;
  let pat = honeyPatterns.get(img);
  if (!pat) {
    pat = ctx.createPattern(img, "repeat")!;
    pat.setTransform(new DOMMatrix().scale(1 / ART_SCALE));
    honeyPatterns.set(img, pat);
  }
  return { fill: pat, surface: honeyImgs.surface };
}
function drawHoneySurface(ctx: CanvasRenderingContext2D, img: HTMLImageElement, surf: [number, number][]) {
  const H = img.height / ART_SCALE;
  for (let i = 0; i < surf.length - 1; i++) {
    const [xa, ya] = surf[i];
    const [xb, yb] = surf[i + 1];
    const w = xb - xa;
    if (w <= 0) continue;
    const u = (((xa * ART_SCALE) % img.width) + img.width) % img.width;
    const sw = Math.min(w * ART_SCALE, img.width - u);
    ctx.save();
    ctx.transform(1, (yb - ya) / w, 0, 1, xa, ya);
    ctx.drawImage(img, u, 0, sw, img.height, 0, -HONEY_ART.line / ART_SCALE, sw / ART_SCALE + 0.35, H);
    ctx.restore();
  }
}

/* syrup-cloud-1..N.png 384×288 (×3): кадры облачка, идут по кругу. Середина картинки — центр облачка;
   струйка начинается под ним, поэтому её начало прячется за облаком в любом кадре. */
const SYRUP_CLOUD = { frames: 6, fps: 6 };
const syrupCloudImgs: (HTMLImageElement | undefined)[] = [];
let syrupCloudLoading = false;
function syrupCloudArt(t: number) {
  if (!syrupCloudLoading && typeof window !== "undefined") {
    syrupCloudLoading = true;
    for (let i = 0; i < SYRUP_CLOUD.frames; i++) {
      const img = new Image();
      img.onload = () => (syrupCloudImgs[i] = img);
      img.src = `/game/safari/syrup-cloud-${i + 1}.png`;
    }
  }
  if (syrupCloudImgs.filter(Boolean).length < SYRUP_CLOUD.frames) return null;
  return syrupCloudImgs[Math.floor(Math.max(0, t) * SYRUP_CLOUD.fps) % SYRUP_CLOUD.frames]!;
}

const SYRUP = "#f27fb2";
const SYRUP_LIGHT = "#ffc2dc";

/** облачко над склоном, струйка из него и сироп, стекающий по земле на len px */
function drawSyrup(ctx: CanvasRenderingContext2D, s: RunState, sx: number, len: number) {
  const T = s.terrain;
  const t = s.time;
  const gy = T.y(sx);
  const cx = sx + 6;
  const cy = gy - 250 + Math.sin(t * 1.4 + sx) * 6;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Струйка и лужа — одна фигура с одним контуром: струйка сходит из-под облачка, тонеет,
  // у земли плавно расширяется «колоколом» и растекается лужей — немного назад и далеко вниз по склону.
  const top = cy + 12; // начало прячется под облачком
  const BACK = 22; // насколько лужа растекается назад от места падения
  const tipX = sx + len;
  // толщина лужи: у места падения толще, вперёд по склону сходит на нет, назад — короткий скруглённый край
  const th = (x: number) => {
    if (x < cx) {
      const v = (cx - x) / BACK;
      return 6.5 * Math.sqrt(Math.max(0, 1 - v * v));
    }
    const u = (x - cx) / (tipX - cx);
    return 2 + 4.5 * Math.pow(Math.max(0, 1 - u), 0.7) + 0.7 * Math.sin(x / 17 - t * 4) * (1 - u);
  };
  const yb = T.y(cx) - th(cx); // где струйка встречает поверхность лужи
  const FLARE = 18; // высота «колокола»
  const sxc = (y: number) => {
    // колышется, но у лужи успокаивается, чтобы стыка не было видно
    const calm = Math.min(1, Math.max(0, (yb - y) / 40));
    return cx + Math.sin(y / 23 + t * 5) * 1.6 * calm;
  };
  const shw = (y: number) => {
    const v = Math.min(1, Math.max(0, (y - top) / (yb - top)));
    // у облачка шире (стекает с него), дальше тоньше; по струйке бегут утолщения — капли внутри
    let w = 2.3 + 1.8 * Math.pow(1 - v, 2) + 0.55 * Math.sin(y / 11 - t * 22) * (1 - Math.max(0, (y - (yb - FLARE)) / FLARE));
    const f = Math.min(1, Math.max(0, (y - (yb - FLARE)) / FLARE));
    w += 11 * f * f * f; // плавный колокол к луже
    return w;
  };
  const body = () => {
    ctx.beginPath();
    // левая сторона струйки сверху вниз
    for (let y = top; y < yb; y += 3) ctx.lineTo(sxc(y) - shw(y), y);
    const jl = cx - shw(yb);
    const jr = cx + shw(yb);
    ctx.lineTo(jl, T.y(jl) - th(jl));
    // поверхность лужи назад, к скруглённому заднему краю
    for (let x = jl - 3; x > cx - BACK; x -= 3) ctx.lineTo(x, T.y(x) - th(x));
    ctx.quadraticCurveTo(cx - BACK - 3, T.y(cx - BACK), cx - BACK, T.y(cx - BACK) + 2);
    // дно лужи по земле — до кончика
    for (let x = cx - BACK; x <= tipX; x += 10) ctx.lineTo(x, T.y(x) + 2);
    // скруглённый кончик
    ctx.quadraticCurveTo(tipX + 10, T.y(tipX + 6) - 1, tipX, T.y(tipX) - th(tipX));
    // поверхность лужи обратно к струйке
    for (let x = tipX - 4; x > jr; x -= 4) ctx.lineTo(x, T.y(x) - th(x));
    ctx.lineTo(jr, T.y(jr) - th(jr));
    // правая сторона струйки снизу вверх
    for (let y = yb - 1; y >= top; y -= 3) ctx.lineTo(sxc(y) + shw(y), y);
    ctx.closePath();
  };
  body();
  ctx.fillStyle = SYRUP;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // глянец: светлая полоска вдоль струйки и капли, бегущие вниз
  ctx.save();
  body();
  ctx.clip();
  ctx.strokeStyle = SYRUP_LIGHT;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let y = top; y < yb - FLARE * 0.6; y += 4) {
    const x = sxc(y) - shw(y) * 0.35;
    if (y === top) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = SYRUP_LIGHT;
  const fall = yb - top;
  for (let i = 0; i < 4; i++) {
    const y = top + ((t * 300 + i * (fall / 4)) % fall);
    if (y > yb - FLARE) continue;
    ctx.beginPath();
    ctx.ellipse(sxc(y) + 0.4, y, 1.1, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // блики бегут по луже вниз по течению
  ctx.strokeStyle = SYRUP_LIGHT;
  ctx.lineWidth = 2;
  for (let i = 0; i < Math.ceil(len / 90); i++) {
    const bx = cx + 14 + ((i * 90 + t * 70) % Math.max(1, len - 14));
    const u = (bx - cx) / (tipX - cx);
    if (u > 0.85) continue;
    ctx.globalAlpha = 1 - u;
    ctx.beginPath();
    for (let k = 0; k <= 4; k++) {
      const x = bx + k * 5;
      const y = T.y(x) - th(x) + 2.2;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // круги на луже там, где падает струйка
  ctx.strokeStyle = SYRUP_LIGHT;
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 2; i++) {
    const k = (t * 1.4 + i / 2) % 1;
    ctx.globalAlpha = 1 - k;
    ctx.beginPath();
    ctx.ellipse(cx, yb + 2, 8 + k * 16, 1.5 + k * 1.5, Math.atan(T.slope(cx)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // капелька на кончике потихоньку ползёт вперёд и пропадает: сироп течёт
  const crawl = (t * 0.6) % 1;
  const dx = tipX + 6 + crawl * 26;
  ctx.globalAlpha = 1 - crawl;
  ctx.beginPath();
  ctx.ellipse(dx, T.y(dx) - 2, 4, 2.5, Math.atan(T.slope(dx)), 0, Math.PI * 2);
  ctx.fillStyle = SYRUP;
  ctx.fill();
  ctx.globalAlpha = 1;

  // нарисованное облачко: кадры по кругу; середина картинки — в (cx, cy), струйка начинается под ним
  const cimg = syrupCloudArt(t + sx * 0.01);
  if (cimg) {
    const k = 1 / ART_SCALE;
    ctx.drawImage(cimg, cx - cimg.width * k * 0.5, cy - cimg.height * k * 0.5, cimg.width * k, cimg.height * k);
    ctx.restore();
    return;
  }
  // облачко: пухлое, снизу порозовевшее от сиропа
  const puffs: [number, number, number][] = [
    [-34, 4, 18],
    [-14, -10, 24],
    [12, -14, 26],
    [36, 0, 19],
    [0, 8, 22],
  ];
  const cloud = () => {
    ctx.beginPath();
    for (const [px, py, pr] of puffs) {
      ctx.moveTo(cx + px + pr, cy + py);
      ctx.arc(cx + px, cy + py, pr, 0, Math.PI * 2);
    }
  };
  cloud();
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  const cg = ctx.createLinearGradient(0, cy - 40, 0, cy + 30);
  cg.addColorStop(0, "#fffafc");
  cg.addColorStop(0.6, "#ffe3ef");
  cg.addColorStop(1, "#ffb8d6");
  ctx.fillStyle = cg;
  cloud();
  ctx.fill();
  // капля, которая вот-вот сорвётся
  ctx.beginPath();
  ctx.ellipse(cx, cy + 26, 5, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = SYRUP;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** магнитик-подкова: красная, с серебряными кончиками */
export function drawMagnet(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  const u = () => {
    ctx.beginPath();
    ctx.moveTo(-13, -14);
    ctx.lineTo(-13, 2);
    ctx.arc(0, 2, 13, Math.PI, 0, true);
    ctx.lineTo(13, -14);
  };
  u();
  ctx.lineCap = "butt";
  ctx.lineWidth = 15;
  ctx.strokeStyle = INK;
  ctx.stroke();
  u();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#e0505a";
  ctx.stroke();
  // кончики
  for (const sx of [-13, 13]) {
    ctx.fillStyle = "#e6e9ee";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.rect(sx - 6.5, -20, 13, 8);
    ctx.fill();
    ctx.stroke();
  }
  // блик
  ctx.beginPath();
  ctx.arc(0, 2, 13, Math.PI * 0.85, Math.PI * 0.6, true);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(255, 255, 255, .7)";
  ctx.stroke();
  ctx.restore();
}

/** пёрышко: белое с сиреневым стержнем */
export function drawFeather(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot - 0.6);
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.bezierCurveTo(12, -14, 12, 6, 2, 16);
  ctx.lineTo(-2, 16);
  ctx.bezierCurveTo(-12, 6, -12, -14, 0, -22);
  ctx.closePath();
  ctx.fillStyle = "#fbf8ff";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // бородки
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#b9a7d6";
  for (let i = 0; i < 4; i++) {
    const yy = -12 + i * 7;
    ctx.beginPath();
    ctx.moveTo(0, yy + 3);
    ctx.lineTo(-7, yy - 1);
    ctx.moveTo(0, yy + 3);
    ctx.lineTo(7, yy - 1);
    ctx.stroke();
  }
  // стержень
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.quadraticCurveTo(1, 4, 0, 24);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#8f7bbd";
  ctx.stroke();
  ctx.restore();
}

/** пропасть: тёмный провал с неровными земляными стенками, которые сужаются в глубину,
    подмытыми краями, нависающей травой, корнями и уступами. Дальний край ниже ближнего */
function chasmFaces(s: RunState, a: number, w: number, bottom: number) {
  const T = s.terrain;
  const b = a + w;
  const ya = T.y(a);
  const yb = T.y(b);
  const seedA = a * 0.013;
  const seedB = b * 0.017;
  const ch = { x: a, w, drop: 0 };
  // стенка на глубине d от края: dir = 1 — левая (уходит вправо), -1 — правая (форма — в terrain.ts)
  const face = (_x: number, d: number, dir: number, _sd?: number) => chasmWallX(ch, d, dir === 1 ? 1 : -1);
  const depth = (y0: number) => Math.max(60, bottom + 60 - y0);
  const path = (x: number, y0: number, dir: number, sd: number) => {
    const pts: [number, number][] = [];
    const D = depth(y0);
    for (let d = 0; d <= D; d += 8) pts.push([face(x, d, dir, sd), y0 + d]);
    return pts;
  };
  const L = path(a, ya, 1, seedA);
  const R = path(b, yb, -1, seedB);
  return { L, R, face, ya, yb, seedA, seedB };
}

function drawChasm(ctx: CanvasRenderingContext2D, s: RunState, a: number, w: number, bottom: number) {
  const b = a + w;
  const { L, R, face, ya, yb, seedA, seedB } = chasmFaces(s, a, w, bottom);

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // провал между стенками: выше нижнего края — просто воздух, ниже — темнеет в глубину
  const top = Math.max(ya, yb);
  ctx.beginPath();
  const Lb = L.filter(([, y]) => y >= top - 30);
  const Rb = R.filter(([, y]) => y >= top - 30);
  Lb.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  for (let i = Rb.length - 1; i >= 0; i--) ctx.lineTo(Rb[i][0], Rb[i][1]);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, top - 30, 0, top + 360);
  g.addColorStop(0, "rgba(91, 74, 110, 0)");
  g.addColorStop(0.14, "rgba(76, 60, 94, .85)");
  g.addColorStop(0.45, "#2a2033");
  g.addColorStop(1, "#110c15");
  ctx.fillStyle = g;
  ctx.fill();

  // в глубине клубится туман
  ctx.fillStyle = "rgba(185, 167, 214, .12)";
  for (let i = 0; i < 4; i++) {
    const yy = Math.max(ya, yb) + 110 + i * 34;
    const lx = face(a, yy - ya, 1, seedA);
    const rx = face(b, yy - yb, -1, seedB);
    if (rx - lx < 20) continue;
    ctx.beginPath();
    ctx.ellipse((lx + rx) / 2 + Math.sin(s.time * 0.7 + i * 1.9) * (rx - lx) * 0.15, yy, (rx - lx) * 0.42, 9 + i * 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // земляные стенки: полоса земли вдоль обрыва, дальше вглубь — обычный склон
  const wall = (pts: [number, number][], dir: number, sd: number) => {
    const back = (d: number) => 26 + 10 * Math.sin(d / 53 + sd * 5);
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y - 2)));
    for (let i = pts.length - 1; i >= 0; i--) {
      const [x, y] = pts[i];
      const d = y - pts[0][1];
      ctx.lineTo(x - dir * back(d) * Math.min(1, d / 14), y);
    }
    ctx.closePath();
    const wg = ctx.createLinearGradient(0, pts[0][1], 0, pts[0][1] + 320);
    wg.addColorStop(0, "#9a7552");
    wg.addColorStop(1, "#4a3828");
    ctx.fillStyle = wg;
    ctx.fill();
    // слои земли и камешки в стенке
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(48, 32, 20, .4)";
    for (let i = 3; i < pts.length - 3; i += 5) {
      const [x, y] = pts[i];
      const d = y - pts[0][1];
      ctx.beginPath();
      ctx.moveTo(x - dir * 4, y);
      ctx.quadraticCurveTo(x - dir * back(d) * 0.5, y + 4, x - dir * back(d) * 0.9, y + 1);
      ctx.stroke();
    }
    ctx.fillStyle = "#b3a596";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    for (let i = 6; i < pts.length - 2; i += 11) {
      const [x, y] = pts[i];
      const r = 4 + ((i * 7 + Math.round(sd * 10)) % 4);
      ctx.beginPath();
      ctx.ellipse(x - dir * 12, y + 3, r * 1.3, r, 0.3 * dir, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // уступ, торчащий из стенки
    const li = Math.min(pts.length - 2, 14 + (Math.round(sd * 100) % 8));
    const [lx, ly] = pts[li];
    ctx.beginPath();
    ctx.moveTo(lx - dir * 4, ly - 6);
    ctx.quadraticCurveTo(lx + dir * 16, ly - 9, lx + dir * 22, ly - 2);
    ctx.quadraticCurveTo(lx + dir * 10, ly + 8, lx - dir * 4, ly + 6);
    ctx.closePath();
    ctx.fillStyle = "#8a6a4a";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // контур обрыва
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  };
  wall(L, 1, seedA);
  wall(R, -1, seedB);

  // травяная кромка, нависающая над краем, и свисающие корни
  for (const [x, y0, dir, sd] of [
    [a, ya, 1, seedA],
    [b, yb, -1, seedB],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x - dir * 22, y0 - 1);
    ctx.quadraticCurveTo(x + dir * 6, y0 - 4, x + dir * 10, y0 + 9);
    ctx.lineWidth = 7;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#8fc46e";
    ctx.stroke();
    // травинки свешиваются
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#4f7f3c";
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(x + dir * (2 + k * 4), y0 + 2 + k * 2);
      ctx.lineTo(x + dir * (6 + k * 5), y0 + 12 + k * 3);
      ctx.stroke();
    }
    // корни качаются
    ctx.strokeStyle = "#3b2a1c";
    for (let k = 0; k < 2; k++) {
      const sway = Math.sin(s.time * 1.3 + sd * 9 + k) * 3;
      const len = 26 + k * 18 + (Math.round(sd * 50) % 10);
      ctx.beginPath();
      ctx.moveTo(x + dir * (k * 6 - 4), y0 + 8 + k * 6);
      ctx.bezierCurveTo(x + dir * (k * 6 + 6), y0 + 8 + len * 0.4, x + dir * (k * 6 + sway + 2), y0 + 8 + len * 0.7, x + dir * (k * 6 + 2) + sway, y0 + 8 + len);
      ctx.stroke();
    }
  }

  // изредка с края осыпаются камешки
  ctx.fillStyle = "#6e5a48";
  for (let k = 0; k < 2; k++) {
    const per = 2.6 + k * 1.1;
    const t = (s.time + seedA * 3 + k) % per;
    if (t > 1.2) continue;
    const x0 = (k ? b : a) + (k ? -10 : 10);
    const y0 = (k ? yb : ya) + 10;
    ctx.globalAlpha = 1 - t / 1.2;
    ctx.beginPath();
    ctx.arc(x0 + (k ? -1 : 1) * t * 12, y0 + 0.5 * 900 * t * t, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* ---------- доски ---------- */

/** контур доски: обычная — скруглённая планка, лепесток и листик — острые */
function boardPath(ctx: CanvasRenderingContext2D, b: Board) {
  ctx.beginPath();
  if (b.pattern === "petal") {
    ctx.moveTo(-24, -7);
    ctx.quadraticCurveTo(10, -9, 31, -10);
    ctx.quadraticCurveTo(22, 1, -22, 1);
    ctx.quadraticCurveTo(-29, -3, -24, -7);
  } else if (b.pattern === "leaf") {
    ctx.moveTo(-27, -3);
    ctx.quadraticCurveTo(-6, -11, 29, -4);
    ctx.quadraticCurveTo(-4, 4, -27, -3);
  } else ctx.roundRect(-26, -7, 52, 8, 4);
}

/* ---------- нарисованные доски ----------
   boards/<id доски>.png 192×72 (×3), нос вправо, середина по x. feet — линия подошв в картинке,
   bottom — низ доски: им она касается земли. Доски без картинки рисуются кодом.
   Анимированная доска: boards/<id>-1..N.png (frames: N, fps), кадры идут туда-обратно (1-2-3-4-3-2…),
   чтобы последний кадр не перескакивал на первый; loop: true — подряд по кругу (1-2-3-4-1…). */
/** glow — доска светится: в темноте она источник света (свечение вокруг, сама и её осколки не темнеют) */
const BOARD_ART: Record<string, { feet: number; bottom: number; sink?: number; frames?: number; fps?: number; loop?: boolean; glow?: [number, number, number][]; selfGlow?: number }> = {
  // sink — на сколько px мира доска утоплена в траву
  own: { feet: 46, bottom: 70, sink: 5 },
  // кадры уже нарисованы по кругу (4-й ведёт обратно к 1-му) — играем подряд, а не туда-обратно
  mushroom: { feet: 46, bottom: 71, sink: 5, frames: 4, fps: 8, loop: true },
  // цвет свечения по кадрам: от розового к сиреневому
  // ковёр парит: sink < 0 — над травой
  carpet: { feet: 42, bottom: 70, sink: -3, frames: 4, fps: 6, selfGlow: 0.12, glow: [[255, 170, 160], [250, 215, 150], [150, 225, 210], [180, 160, 255]] },
  prism: { feet: 44, bottom: 68, sink: 5, frames: 4, fps: 5, glow: [[255, 120, 200], [240, 120, 230], [200, 130, 255], [160, 140, 255]] },
};
const boardImgs: Record<string, HTMLImageElement[]> = {};
let boardsLoading = false;
export function boardArt(b: Board, t = 0) {
  if (!boardsLoading && typeof window !== "undefined") {
    boardsLoading = true;
    for (const [id, a] of Object.entries(BOARD_ART)) {
      boardImgs[id] = [];
      const n = a.frames ?? 1;
      for (let i = 0; i < n; i++) {
        const img = new Image();
        img.onload = () => (boardImgs[id][i] = img);
        img.src = n > 1 ? `/game/safari/boards/${id}-${i + 1}.png` : `/game/safari/boards/${id}.png`;
      }
    }
  }
  const a = BOARD_ART[b.id];
  const imgs = boardImgs[b.id];
  if (!a || !imgs?.[0]) return null;
  const n = a.frames ?? 1;
  let f = 0;
  if (n > 1) {
    const step = Math.floor(Math.max(0, t) * (a.fps ?? 6));
    if (a.loop) f = step % n;
    else {
      const cyc = 2 * n - 2;
      const k = step % cyc;
      f = k < n ? k : cyc - k;
    }
  }
  return { img: imgs[f] ?? imgs[0], frame: f, ...a };
}
export function boardAnimated(b: Board) {
  return (BOARD_ART[b.id]?.frames ?? 1) > 1;
}
/* ---------- радужная струя ----------
   Вместо частичек из хвоста доски тянется лента из цветных полос по пути, который доска прошла.
   К концу лента сужается, колышется и тает. lit — второй проход после ночной подкраски: лента светится. */
const BOARD_RIBBON: Record<string, { colors: [number, number, number][]; band: number; life: number }> = {
  carpet: {
    colors: [[236, 140, 132], [240, 178, 138], [238, 214, 140], [178, 226, 140], [132, 216, 206], [134, 172, 236], [172, 136, 236]],
    band: 2.1,
    life: 0.75,
  },
};
function drawRibbon(ctx: CanvasRenderingContext2D, s: RunState, look: Look, k: number, lit: boolean) {
  const cfg = BOARD_RIBBON[s.board];
  const p = s.rider;
  if (!lit) {
    if (cfg && !s.knocked && !s.falling && !s.over) {
      const b = getBoard(s.board);
      const art = boardArt(b, s.time);
      // хвост доски: левый край, по середине высоты картинки
      const cy = art ? 1 + (art.sink ?? 0) - (art.bottom - 36) / ART_SCALE : -4;
      const tx = -28;
      const last = look.ribbon[look.ribbon.length - 1];
      if (!last || last.t !== s.time)
        look.ribbon.push({ x: p.x + tx * Math.cos(p.angle) - cy * Math.sin(p.angle), y: p.y + tx * Math.sin(p.angle) + cy * Math.cos(p.angle), t: s.time });
    }
    const life = cfg?.life ?? 0.75;
    while (look.ribbon.length && (s.time - look.ribbon[0].t > life || look.ribbon[0].t > s.time)) look.ribbon.shift();
  }
  if (!cfg || look.ribbon.length < 2) return;
  const pts = look.ribbon;
  const n = cfg.colors.length;
  ctx.save();
  if (lit) {
    ctx.globalCompositeOperation = "lighter";
    k *= 0.5;
  }
  // точки ленты со смещением по нормали; рисуем кусками по CHUNK сегментов одной прозрачности —
  // иначе на стыках полупрозрачных отрезков видна «штриховка»
  const CHUNK = 4;
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  const norm = pts.map((b, j) => {
    const a = pts[Math.max(0, j - 1)];
    const c = pts[Math.min(pts.length - 1, j + 1)];
    let dx = c.x - a.x;
    let dy = c.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const age = s.time - b.t;
    const u = Math.min(1, age / cfg.life); // 0 — у доски, 1 — кончик
    return { x: b.x, y: b.y, nx: -dy, ny: dx, u, age, w: 1 - 0.6 * u, wave: Math.sin(s.time * 9 - age * 16) * 2.5 * u };
  });
  for (let j0 = 0; j0 < norm.length - 1; j0 += CHUNK) {
    const j1 = Math.min(norm.length - 1, j0 + CHUNK);
    const mid = norm[Math.floor((j0 + j1) / 2)];
    if (lit && mid.age < 0.05) continue; // у самой доски свечение не ложится на героя
    const alpha = Math.pow(1 - mid.u, 1.3) * k;
    if (alpha <= 0.01) continue;
    ctx.lineWidth = cfg.band * mid.w + 0.5;
    for (let i = 0; i < n; i++) {
      const [r, g, bl] = cfg.colors[i];
      ctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, ${alpha})`;
      ctx.beginPath();
      for (let j = j0; j <= j1; j++) {
        const q = norm[j];
        const o = (i - (n - 1) / 2) * cfg.band * q.w + q.wave;
        if (j === j0) ctx.moveTo(q.x + q.nx * o, q.y + q.ny * o);
        else ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------- шлейфы досок ----------
   boards/trail/<id>-1..N.png 48×48 (×3 → 16 px мира), частичка по центру.
   Частички вылетают из-под хвоста доски, падают, подпрыгивают и катятся по траве, потом тают. */
interface TrailBit { img: number; x: number; y: number; vx: number; vy: number; k: number; rot: number; spin: number; t: number; life: number }
/** roll — падает, подпрыгивает и катится; flutter — лёгкое, кружится и медленно опускается */
/** sparkle — осколки кристалла: парят позади, вращаются и мерцают */
type TrailStyle = "roll" | "flutter" | "sparkle";
const BOARD_TRAIL: Record<string, { count: number; rateGround: number; rateAir: number; life: number; bounce: number; style: TrailStyle }> = {
  prism: { count: 3, rateGround: 8, rateAir: 6, life: 1.3, bounce: 0, style: "sparkle" },
  own: { count: 3, rateGround: 7, rateAir: 4, life: 1.8, bounce: 0, style: "flutter" },
  mushroom: { count: 3, rateGround: 9, rateAir: 3, life: 1.5, bounce: 0.45, style: "roll" },
};
const trailImgs: Record<string, HTMLImageElement[]> = {};
let trailsLoading = false;
function trailArt(id: string) {
  if (!trailsLoading && typeof window !== "undefined") {
    trailsLoading = true;
    for (const [bid, t] of Object.entries(BOARD_TRAIL)) {
      trailImgs[bid] = [];
      for (let i = 0; i < t.count; i++) {
        const img = new Image();
        img.onload = () => (trailImgs[bid][i] = img);
        img.src = `/game/safari/boards/trail/${bid}-${i + 1}.png`;
      }
    }
  }
  return trailImgs[id];
}
function drawTrail(ctx: CanvasRenderingContext2D, s: RunState, look: Look, dt: number) {
  const id = s.board;
  const cfg = BOARD_TRAIL[id];
  const imgs = trailArt(id);
  const p = s.rider;
  if (cfg && imgs?.length && !s.knocked && !s.over && dt > 0) {
    look.trailT += dt * (p.grounded ? cfg.rateGround : cfg.rateAir);
    while (look.trailT >= 1) {
      look.trailT -= 1;
      // хвост доски с учётом наклона и сальто
      const a = p.angle;
      const tx = -24 + Math.random() * 8;
      const ty = -4;
      const img = Math.floor(Math.random() * cfg.count);
      look.trail.push({
        img,
        x: p.x + tx * Math.cos(a) - ty * Math.sin(a),
        y: p.y + tx * Math.sin(a) + ty * Math.cos(a),
        vx: p.vx * (0.2 + Math.random() * 0.25) - 30,
        vy: cfg.style === "flutter" ? -60 - Math.random() * 120 : cfg.style === "sparkle" ? -40 - Math.random() * 110 : -120 - Math.random() * 160,
        k: 0.7 + Math.random() * 0.5,
        rot: Math.random() * 0.6 - 0.3,
        spin: (Math.random() - 0.5) * 4,
        t: 0,
        life: cfg.life * (0.75 + Math.random() * 0.5),
      });
    }
  }
  if (!look.trail.length) return;
  const T = s.terrain;
  const bounce = cfg?.bounce ?? 0.45;
  const flutter = cfg?.style === "flutter";
  const sparkle = cfg?.style === "sparkle";
  for (const b of look.trail) {
    b.t += dt;
    if (sparkle) {
      // осколок: почти невесомый, тормозит в воздухе, крутится и мерцает
      b.vy += 120 * dt;
      b.vy *= 1 - 1.8 * dt;
      b.vx *= 1 - 1.5 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * 1.5 * dt;
    }
    const r = 8 * b.k; // половина частички в px мира
    const gy = T.y(b.x) - r * 0.8;
    if (sparkle) {
      if (b.y > gy) b.y = gy;
    } else if (flutter) {
      // листик: сопротивление воздуха, плавное покачивание из стороны в сторону
      b.vy += 300 * dt;
      b.vy *= 1 - 2.2 * dt;
      b.vx *= 1 - 1.6 * dt;
      b.x += (b.vx + Math.sin(b.t * 6 + b.img * 2) * 40) * dt;
      b.y += b.vy * dt;
      b.rot = Math.sin(b.t * 5 + b.spin) * 0.9;
      if (b.y > gy) {
        // лёг на траву и остался
        b.y = gy;
        b.vy = 0;
        b.vx *= 0.5;
      }
    } else {
      b.vy += 1000 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
    }
    if (!flutter && !sparkle && b.y > gy) {
      // подпрыгнул и покатился по траве
      b.y = gy;
      if (b.vy > 0) b.vy = b.vy > 60 ? -b.vy * bounce : 0;
      b.vx *= 0.82;
      b.spin = b.vx / Math.max(4, r);
    }
    const img = imgs?.[b.img];
    if (!img) continue;
    const fade = Math.min(1, (b.life - b.t) / 0.35);
    const twinkle = sparkle ? 0.75 + 0.25 * Math.sin(b.t * 18 + b.spin * 5) : 1;
    const k = (b.k / ART_SCALE) * (0.6 + 0.4 * Math.max(0, fade)) * twinkle;
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade) * (sparkle ? 0.7 + 0.3 * twinkle : 1);
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot);
    ctx.drawImage(img, -img.width * k * 0.5, -img.height * k * 0.5, img.width * k, img.height * k);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  look.trail = look.trail.filter((b) => b.t < b.life);
}

/** где подошвы героя относительно точки на земле (y вверх — минус) */
function boardDeck(b: Board) {
  const a = boardArt(b);
  return a ? 1 + (a.sink ?? 0) - (a.bottom - a.feet) / ART_SCALE : -7;
}

/** доска в своих координатах: середина по x — 0, верх — y −7, низ — y 1.
    own — цвет «родной» доски героя, t — время (для мерцания и переливов) */
export function drawBoard(ctx: CanvasRenderingContext2D, b: Board, own: string, t: number, outline = 3) {
  const art = boardArt(b, t);
  if (art) {
    const k = 1 / ART_SCALE;
    ctx.drawImage(art.img, -art.img.width * k * 0.5, 1 + (art.sink ?? 0) - art.bottom * k, art.img.width * k, art.img.height * k);
    return;
  }
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // стебелёк у листика торчит сзади
  if (b.pattern === "leaf") {
    ctx.beginPath();
    ctx.moveTo(-26, -3);
    ctx.quadraticCurveTo(-32, -3, -35, -7);
    ctx.lineWidth = 3;
    ctx.strokeStyle = b.accent;
    ctx.stroke();
  }
  boardPath(ctx, b);
  if (b.pattern === "rainbow") {
    const g = ctx.createLinearGradient(-26, 0, 26, 0);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 55 + t * 70) % 360}, 80%, 68%)`);
    ctx.fillStyle = g;
  } else if (b.pattern === "gold") {
    const g = ctx.createLinearGradient(0, -7, 0, 1);
    g.addColorStop(0, "#ffe27a");
    g.addColorStop(1, "#d39d22");
    ctx.fillStyle = g;
  } else ctx.fillStyle = b.pattern === "own" ? own : b.base;
  ctx.fill();

  // узор — внутри контура
  ctx.save();
  boardPath(ctx, b);
  ctx.clip();
  ctx.fillStyle = b.accent;
  ctx.strokeStyle = b.accent;
  switch (b.pattern) {
    case "dots":
      for (let x = -22; x <= 24; x += 7) {
        ctx.beginPath();
        ctx.arc(x, (x / 7) % 2 ? -4.5 : -1.5, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "stripes":
      ctx.lineWidth = 3.5;
      for (let x = -34; x <= 30; x += 9) {
        ctx.beginPath();
        ctx.moveTo(x, 2);
        ctx.lineTo(x + 8, -8);
        ctx.stroke();
      }
      break;
    case "petal":
      ctx.lineWidth = 1.3;
      for (const k of [-0.5, 0, 0.5]) {
        ctx.beginPath();
        ctx.moveTo(-22, -3);
        ctx.quadraticCurveTo(2, -4 + k * 4, 26, -8 + k * 3);
        ctx.stroke();
      }
      break;
    case "leaf":
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-26, -3);
      ctx.quadraticCurveTo(0, -5, 28, -4);
      ctx.stroke();
      for (let x = -16; x <= 18; x += 8) {
        ctx.beginPath();
        ctx.moveTo(x, -4);
        ctx.lineTo(x + 5, -9);
        ctx.moveTo(x, -4);
        ctx.lineTo(x + 5, 1);
        ctx.stroke();
      }
      break;
    case "flame":
      // языки пламени тянутся от носа назад и чуть колышутся
      for (let i = 0; i < 3; i++) {
        const y = -5 + i * 2.2;
        const len = 20 + i * 5 + Math.sin(t * 9 + i) * 2;
        ctx.beginPath();
        ctx.moveTo(26, y);
        ctx.quadraticCurveTo(26 - len * 0.5, y - 3.5, 26 - len, y + 0.5);
        ctx.quadraticCurveTo(26 - len * 0.45, y + 2.5, 26, y + 1.5);
        ctx.fillStyle = i === 1 ? "#ff8a3d" : b.accent;
        ctx.fill();
      }
      break;
    case "honey":
      ctx.lineWidth = 1.3;
      for (let col = 0; col < 9; col++) {
        const cx = -24 + col * 6;
        const cy = col % 2 ? -1.5 : -5;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          ctx[k ? "lineTo" : "moveTo"](cx + Math.cos(a) * 3.2, cy + Math.sin(a) * 3.2);
        }
        ctx.closePath();
        ctx.stroke();
      }
      break;
    case "syrup":
      // розовая полоса сверху и подтёки вниз
      ctx.fillRect(-27, -8, 54, 3.2);
      for (const [x, l] of [
        [-18, 3.5],
        [-7, 5],
        [5, 2.8],
        [16, 4.6],
      ]) {
        ctx.beginPath();
        ctx.roundRect(x - 1.5, -6, 3, l + 1, 1.5);
        ctx.fill();
      }
      break;
    case "stars":
      for (const [x, y, ph] of [
        [-19, -4, 0],
        [-9, -2, 1.7],
        [0, -5, 3.1],
        [10, -2.5, 0.9],
        [19, -4.5, 2.3],
      ]) {
        const r = 1.2 + 1.3 * (0.5 + 0.5 * Math.sin(t * 4 + ph));
        ctx.beginPath();
        ctx.moveTo(x, y - r * 1.6);
        ctx.lineTo(x + r * 0.45, y - r * 0.45);
        ctx.lineTo(x + r * 1.6, y);
        ctx.lineTo(x + r * 0.45, y + r * 0.45);
        ctx.lineTo(x, y + r * 1.6);
        ctx.lineTo(x - r * 0.45, y + r * 0.45);
        ctx.lineTo(x - r * 1.6, y);
        ctx.lineTo(x - r * 0.45, y - r * 0.45);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case "gold": {
      // блик пробегает по доске
      const k = ((t * 0.6) % 1.6) - 0.3;
      const x = -30 + k * 60;
      ctx.fillStyle = "rgba(255, 252, 225, .85)";
      ctx.beginPath();
      ctx.moveTo(x, 2);
      ctx.lineTo(x + 6, 2);
      ctx.lineTo(x + 12, -8);
      ctx.lineTo(x + 6, -8);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  // мягкий блик сверху у всех досок
  ctx.fillStyle = "rgba(255, 255, 255, .28)";
  ctx.fillRect(-27, -8, 54, 2.5);
  ctx.restore();

  boardPath(ctx, b);
  ctx.lineWidth = outline;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

/* ---------- нарисованная земля ----------
   Картинки в масштабе ×3: 3 px картинки = 1 px мира.
   grass.png 512×512 — бесшовная заливка под линией склона (повторяется по миру).
   edge.png 512×96 — бесшовная полоса кромки: линия склона в ней на высоте EDGE_LINE px сверху;
   код режет полосу на узкие столбики и сдвигает каждый по склону (наклон «сдвигом»,
   а не поворотом — так между столбиками не бывает щелей). Пока картинки не загрузились — рисуем кодом. */

const ART_SCALE = 3;
const EDGE_LINE = 10;
const EDGE_SLICE = 16; // ширина столбика в px картинки

const DECO_KINDS = ["grass", "grass-2", "bush", "bush-2", "flower", "tulip", "daisy", "lupine", "swirls", "buds"] as const;
type DecoKind = (typeof DECO_KINDS)[number];
const art: {
  grass?: HTMLImageElement;
  edge?: HTMLImageElement;
  loading?: boolean;
  deco: Partial<Record<DecoKind, HTMLImageElement>>;
  /** ряды фона: 0 — дальние горы, 1 — средний ряд, 2 — ближние холмы */
  ridges: (HTMLImageElement | undefined)[];
  /** низкая трава deco/tuft-1..3.png */
  tufts: (HTMLImageElement | undefined)[];
} = { deco: {}, ridges: [], tufts: [] };
/** нижний цвет нарисованного ряда — им продолжаем ряд вниз, если он приподнялся */
const ridgeBottoms = new WeakMap<HTMLImageElement, string>();
function ridgeBottom(img: HTMLImageElement) {
  let c = ridgeBottoms.get(img);
  if (c) return c;
  const cv = document.createElement("canvas");
  cv.width = 1;
  cv.height = 1;
  const g = cv.getContext("2d")!;
  g.drawImage(img, img.width / 2, img.height - 2, 1, 1, 0, 0, 1, 1);
  const d = g.getImageData(0, 0, 1, 1).data;
  c = `rgb(${d[0]},${d[1]},${d[2]})`;
  ridgeBottoms.set(img, c);
  return c;
}
const patterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

function loadArt() {
  if (art.loading || typeof window === "undefined") return;
  art.loading = true;
  const load = (src: string, key: "grass" | "edge") => {
    const img = new Image();
    img.onload = () => (art[key] = img);
    img.src = src;
  };
  load("/game/safari/grass.png", "grass");
  load("/game/safari/edge.png", "edge");
  for (let i = 0; i < 3; i++) {
    const img = new Image();
    img.onload = () => (art.ridges[i] = img);
    img.src = `/game/safari/bg/ridge-${i + 1}.png`;
  }
  for (const k of DECO_KINDS) {
    const img = new Image();
    img.onload = () => (art.deco[k] = img);
    img.src = `/game/safari/deco/${k}.png`;
  }
  for (let i = 0; i < TUFT_KINDS; i++) {
    const img = new Image();
    img.onload = () => (art.tufts[i] = img);
    img.src = `/game/safari/deco/tuft-${i + 1}.png`;
  }
}

/* ---------- камни и лепестки ----------
   obstacles/rock-1..3.png 192×160: линия земли на y = 120, опора (96, 120); купол ~95 px над землёй
   соответствует самому большому камню (h = 26), меньшие — уменьшаются. Вид камня выбирается по его x.
   obstacles/petal.png 660×210: задний край (30, 180), кончик (630, 30), верх по y = 180 − 150·t².
   Лепесток режется на узкие столбики: каждый растягивается под длину и высоту трамплина
   и сдвигается вдоль склона — верх картинки ложится ровно на поверхность, по которой едет герой. */

const ROCK_KINDS = 3;
const ROCK_GROUND = 120;
const ROCK_FULL_H = 26;
const PETAL_X0 = 30;
const PETAL_X1 = 630;
const PETAL_BASE = 180;
const PETAL_RISE = 150;
const PETAL_SLICE = 12; // ширина столбика в px картинки
const obstacles: { rocks: (HTMLImageElement | undefined)[]; petal?: HTMLImageElement; loading?: boolean } = { rocks: [] };
function loadObstacles() {
  if (obstacles.loading || typeof window === "undefined") return;
  obstacles.loading = true;
  for (let i = 0; i < ROCK_KINDS; i++) {
    const img = new Image();
    img.onload = () => (obstacles.rocks[i] = img);
    img.src = `/game/safari/obstacles/rock-${i + 1}.png`;
  }
  const img = new Image();
  img.onload = () => (obstacles.petal = img);
  img.src = "/game/safari/obstacles/petal.png";
}
function rockArt(x: number) {
  loadObstacles();
  const k = Math.sin(x * 78.233) * 43758.5453;
  const i = Math.floor((k - Math.floor(k)) * ROCK_KINDS);
  return obstacles.rocks[i];
}
function petalArt() {
  loadObstacles();
  return obstacles.petal;
}

function drawRockArt(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, gy: number, h: number, sink: number) {
  const k = (h / ROCK_FULL_H) / ART_SCALE;
  const w = img.width * k;
  const top = gy - ROCK_GROUND * k;
  const low = (img.height - ROCK_GROUND) * k; // сколько картинки уходит под землю
  const flip = Math.sin(x * 12.9898) > 0;
  ctx.save();
  ctx.translate(x, 0);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -w / 2, top, w, img.height * k);
  // на крутом склоне низ продлеваем нижним рядом картинки, чтобы камень не висел
  if (sink > low) ctx.drawImage(img, 0, img.height - 2, img.width, 2, -w / 2, gy + low - 0.5, w, sink - low + 0.5);
  ctx.restore();
}

type RampLike = { x: number; len: number; h: number };
const SPRING = { land: 0.16, push: 0.26, damp: 4.5, freq: 19 };
function rampUnder(s: RunState, x: number) {
  return s.ramps.find((r) => x >= r.x && x <= r.x + r.len);
}
function updateSprings(look: Look, s: RunState) {
  const p = s.rider;
  const rp = p.grounded ? rampUnder(s, p.x) : undefined;
  const push = (x: number, amp: number) => {
    const old = springAt(look, s, x);
    look.springs.set(x, { t0: s.time, amp: Math.min(0.32, amp + Math.abs(old) * 0.5) });
  };
  // приземлился на лепесток сверху
  if (rp && look.wasGrounded === false) push(rp.x, SPRING.land);
  // оттолкнулся: прыжок с лепестка или вылет с кончика
  if (!p.grounded && look.wasGrounded && look.onRamp !== undefined) push(look.onRamp, SPRING.push);
  look.onRamp = rp?.x;
  look.wasGrounded = p.grounded;
  for (const [x, sp] of look.springs) if (s.time - sp.t0 > 2) look.springs.delete(x);
}
/** насколько лепесток сейчас прижат вниз (доля высоты; меньше нуля — подбросило вверх) */
function springAt(look: Look, s: RunState, x: number) {
  const sp = look.springs.get(x);
  if (!sp) return 0;
  const t = s.time - sp.t0;
  return sp.amp * Math.exp(-SPRING.damp * t) * Math.cos(SPRING.freq * t);
}
/** кончик гнётся сильнее, чем лежащий на земле край */
const bendAt = (t: number) => 0.25 + 0.95 * Math.max(0, Math.min(1, t));
/** насколько опустить героя, едущего по прогнувшемуся лепестку */
function springLift(look: Look, s: RunState) {
  const p = s.rider;
  if (!p.grounded) return 0;
  const rp = rampUnder(s, p.x);
  if (!rp) return 0;
  const d = springAt(look, s, rp.x);
  return (s.terrain.y(p.x) - groundY(s, p.x)) * d * bendAt((p.x - rp.x) / rp.len);
}

function drawPetalArt(ctx: CanvasRenderingContext2D, s: RunState, img: HTMLImageElement, rp: RampLike, press = 0) {
  const T = s.terrain;
  const sx = rp.len / (PETAL_X1 - PETAL_X0);
  const sy = rp.h / PETAL_RISE;
  for (let u = 0; u < img.width; u += PETAL_SLICE) {
    const sw = Math.min(PETAL_SLICE, img.width - u);
    const xs = rp.x + (u - PETAL_X0) * sx;
    const xe = xs + sw * sx;
    const ys = T.y(xs);
    const k = (T.y(xe) - ys) / (xe - xs);
    ctx.save();
    ctx.transform(1, k, 0, 1, xs, ys);
    // +0.3 px внахлёст, чтобы на стыках не просвечивало
    // прогиб: высота столбика над землёй уменьшается (или растёт при отдаче)
    const m = 1 - press * bendAt((u + sw / 2 - PETAL_X0) / (PETAL_X1 - PETAL_X0));
    ctx.drawImage(img, u, 0, sw, img.height, 0, -PETAL_BASE * sy * m, sw * sx + 0.3, img.height * sy * m);
    ctx.restore();
  }
}

function groundArt(ctx: CanvasRenderingContext2D) {
  loadArt();
  if (!art.grass || !art.edge) return null;
  let fill = patterns.get(ctx);
  if (!fill) {
    fill = ctx.createPattern(art.grass, "repeat")!;
    fill.setTransform(new DOMMatrix().scale(1 / ART_SCALE));
    patterns.set(ctx, fill);
  }
  return { fill, edge: art.edge };
}

function drawEdge(ctx: CanvasRenderingContext2D, s: RunState, edge: HTMLImageElement, x0: number, x1: number) {
  const T = s.terrain;
  const W = EDGE_SLICE / ART_SCALE;
  const H = edge.height / ART_SCALE;
  const per = Math.round(edge.width / EDGE_SLICE); // столбиков на одну картинку
  // считаем столбики целыми номерами: так кусок картинки всегда берётся целиком, без щелей на стыках
  for (let n = Math.floor(x0 / W); n * W < x1; n++) {
    const x = n * W;
    let xs = x;
    let xe = x + W;
    // у пропасти кромка обрывается ровно на краях
    const c = T.chasmAt(x + W / 2, W);
    if (c && xe > c.x && xs < c.x + c.w) {
      if (xs < c.x) xe = c.x;
      else if (xe > c.x + c.w) xs = c.x + c.w;
      else continue;
    }
    if (xe - xs < 0.05) continue;
    const ys = T.y(xs);
    const k = (T.y(xe) - ys) / (xe - xs);
    const u = (((n % per) + per) % per) * EDGE_SLICE + (xs - x) * ART_SCALE;
    const sw = Math.min((xe - xs) * ART_SCALE, edge.width - u);
    ctx.save();
    ctx.transform(1, k, 0, 1, xs, ys);
    // +0.35 px внахлёст, чтобы на стыках столбиков не просвечивало
    ctx.drawImage(edge, u, 0, sw, edge.height, 0, -EDGE_LINE / ART_SCALE, sw / ART_SCALE + 0.35, H);
    ctx.restore();
  }
}

/* ---------- декор: трава, кусты, цветы ----------
   Картинки 288×288 (×3), точка опоры — середина нижнего края. Расставляются по склону
   по клеткам DECO_CELL px: в каждой клетке псевдослучайно (от номера клетки и seed мира) решается,
   есть ли растение, какое, где именно, какого размера и отражено ли. Мир один и тот же — и декор тот же.
   Растения качаются на ветру: у каждого пружинка, которую тянут ровный ветер, бегущие порывы
   и герой, проезжающий рядом. Изгиб рисуется полосками: чем выше полоска, тем сильнее сдвиг. */

const DECO_CELL = 70;
const DECO_CHANCE = 0.5;
/** вероятность каждого вида (в сумме 1) и насколько сильно гнётся */
const DECO_MIX: { kind: DecoKind; p: number; bend: number }[] = [
  // травы — чаще всего, гнутся сильнее всех
  { kind: "grass", p: 0.18, bend: 1 },
  { kind: "grass-2", p: 0.17, bend: 1 },
  // кусты — плотные, почти не гнутся
  { kind: "bush", p: 0.12, bend: 0.35 },
  { kind: "bush-2", p: 0.11, bend: 0.35 },
  // цветы — на тонких стеблях, качаются заметно
  { kind: "flower", p: 0.07, bend: 0.8 },
  { kind: "tulip", p: 0.07, bend: 0.8 },
  { kind: "daisy", p: 0.07, bend: 0.85 },
  { kind: "lupine", p: 0.07, bend: 0.7 },
  { kind: "swirls", p: 0.07, bend: 0.8 },
  { kind: "buds", p: 0.07, bend: 0.6 },
];
const DECO_STRIP = 6; // высота полоски в px картинки

function hash01(n: number, k: number) {
  const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function drawDeco(ctx: CanvasRenderingContext2D, s: RunState, look: Look, x0: number, x1: number, dt: number) {
  loadArt();
  const T = s.terrain;
  const p = s.rider;
  const t = s.time;
  const seed = T.seed % 997;
  const first = Math.floor((x0 - 60) / DECO_CELL);
  const last = Math.floor((x1 + 60) / DECO_CELL);
  // клетки, ушедшие за левый край, забываем
  for (const key of look.deco.keys()) if (key < first - 2) look.deco.delete(key);
  for (let n = first; n <= last; n++) {
    const id = n * 1.618 + seed;
    if (hash01(id, 1) > DECO_CHANCE) continue;
    const r = hash01(id, 2);
    let acc = 0;
    const mix = DECO_MIX.find((m) => (acc += m.p) >= r) || DECO_MIX[0];
    const img = art.deco[mix.kind];
    if (!img) continue;
    const x = n * DECO_CELL + hash01(id, 3) * DECO_CELL;
    if (x < 300) continue;
    const scale = 0.75 + hash01(id, 4) * 0.3;
    const flip = hash01(id, 5) < 0.5 ? -1 : 1;
    const W = (img.width / ART_SCALE) * scale;
    const H = (img.height / ART_SCALE) * scale;
    // не у самого края пропасти, не в мёду и не на лепестке
    if (T.chasmAt(x, W * 0.5 + 10)) continue;
    if (s.honey.some((h) => x > h.x - W * 0.5 && x < h.x + h.len + W * 0.5)) continue;
    if (s.ramps.some((rp) => x > rp.x - 20 && x < rp.x + rp.len + 10)) continue;

    // ветер: ровное покачивание + порывы, бегущие по склону; герой рядом приминает растение
    const phase = hash01(id, 6) * 6.28;
    const gust = 0.5 + 0.5 * Math.sin(t * 0.9 - x * 0.0035);
    // ветер клонит растения в свою сторону, порывы раскачивают; в штиль — лишь чуть-чуть колышутся
    const wind = look.env.wind;
    const wa = Math.abs(wind);
    let target = wind * (0.06 + 0.16 * gust) * (0.65 + 0.35 * Math.sin(t * (1.6 + 1.6 * wa) + phase)) + (0.015 + 0.03 * wa) * Math.sin(t * (3.5 + 3 * wa) + phase * 2);
    const near = Math.abs(x - p.x);
    if (near < 50 && p.y > T.y(x) - H * 0.8) target += 0.45 * (1 - near / 50) * Math.sign(p.vx || 1);
    target *= mix.bend;
    let st = look.deco.get(n);
    if (!st) look.deco.set(n, (st = { b: target, v: 0 }));
    // пружинка: тянется к цели, немного перелетает и качается
    st.v += ((target - st.b) * 55 - st.v * 5) * dt;
    st.b += st.v * dt;

    const gy = T.y(x) + 4 + Math.abs(T.slope(x)) * W * 0.35;
    const rows = Math.ceil(img.height / DECO_STRIP);
    const sh = (DECO_STRIP / ART_SCALE) * scale;
    ctx.save();
    ctx.translate(x, gy);
    ctx.scale(flip, 1);
    for (let i = 0; i < rows; i++) {
      const sy = i * DECO_STRIP;
      // доля высоты от корня: 0 — у земли, 1 — макушка
      const f = 1 - (sy + DECO_STRIP / 2) / img.height;
      const dx = st.b * flip * H * Math.pow(Math.max(0, f), 1.7);
      ctx.drawImage(img, 0, sy, img.width, DECO_STRIP, -W / 2 + dx, -H + (sy / ART_SCALE) * scale, W, sh + 0.4);
    }
    ctx.restore();
  }
}

/* ---------- низкая трава ----------
   deco/tuft-1..3.png 288×288 (×3), опора — середина нижнего края. Покрывает почти весь склон:
   густая сетка клеток TUFT.cell, в каждой — пучок с шансом TUFT.chance. Два ряда:
   задний рисуется до склона (выглядывает из-за кромки), передний — после него, поверх кромки,
   камней и корней растений, и чуть ниже линии склона — так у земли появляется объём.
   Пучки низкие (TUFT.scale от высоты картинки) и качаются на ветру без пружинок — их слишком много;
   там, где проехал герой, трава на миг приминается. */
const TUFT_KINDS = 3;
const TUFT = {
  cell: 13,
  back: { chance: 0.7, scaleMin: 0.38, scaleMax: 0.54, sink: 1 },
  front: { chance: 0.55, scaleMin: 0.32, scaleMax: 0.46, sink: 4 },
  strip: 24, // высота полоски для изгиба, px картинки
};

function drawTufts(ctx: CanvasRenderingContext2D, s: RunState, look: Look, x0: number, x1: number, front: boolean) {
  loadArt();
  if (!art.tufts.some(Boolean)) return;
  const T = s.terrain;
  const p = s.rider;
  const t = s.time;
  const cfg = front ? TUFT.front : TUFT.back;
  const seed = (T.seed % 991) + (front ? 500 : 0);
  const wind = look.env.wind;
  const wa = Math.abs(wind);
  const first = Math.floor((x0 - 30) / TUFT.cell);
  const last = Math.floor((x1 + 30) / TUFT.cell);
  for (let n = first; n <= last; n++) {
    const id = n * 2.414 + seed;
    if (hash01(id, 1) > cfg.chance) continue;
    const img = art.tufts[Math.floor(hash01(id, 2) * TUFT_KINDS)];
    if (!img) continue;
    const x = n * TUFT.cell + hash01(id, 3) * TUFT.cell;
    const scale = cfg.scaleMin + hash01(id, 4) * (cfg.scaleMax - cfg.scaleMin);
    const flip = hash01(id, 5) < 0.5 ? -1 : 1;
    const W = (img.width / ART_SCALE) * scale;
    const H = (img.height / ART_SCALE) * scale;
    if (T.chasmAt(x, W * 0.5 + 4)) continue;
    if (s.honey.some((h) => x > h.x - W * 0.3 && x < h.x + h.len + W * 0.3)) continue;
    if (s.ramps.some((rp) => x > rp.x - 6 && x < rp.x + rp.len)) continue;
    // ветер и порывы; герой рядом приминает траву
    const phase = hash01(id, 6) * 6.28;
    const gust = 0.5 + 0.5 * Math.sin(t * 0.9 - x * 0.0035);
    let b = wind * (0.08 + 0.18 * gust) + (0.03 + 0.05 * wa) * Math.sin(t * (3.2 + 3 * wa) + phase);
    const near = x - p.x;
    if (near > -60 && near < 14 && p.grounded) b += 0.55 * (1 - Math.abs(near + 23) / 37) * Math.sign(p.vx || 1);
    const gy = T.y(x) + cfg.sink + Math.abs(T.slope(x)) * W * 0.3;
    const rows = Math.ceil(img.height / TUFT.strip);
    const sh = (TUFT.strip / ART_SCALE) * scale;
    ctx.save();
    ctx.translate(x, gy);
    ctx.scale(flip, 1);
    for (let i = 0; i < rows; i++) {
      const sy = i * TUFT.strip;
      if (sy + TUFT.strip < img.height * 0.3) continue; // верх картинки обычно пустой
      const f = 1 - (sy + TUFT.strip / 2) / img.height;
      const dx = b * flip * H * Math.pow(Math.max(0, f), 1.5);
      ctx.drawImage(img, 0, sy, img.width, TUFT.strip, -W / 2 + dx, -H + (sy / ART_SCALE) * scale, W, sh + 0.4);
    }
    ctx.restore();
  }
}

/* ---------- кусочки леса ----------
   Склон делится на участки по FOREST.zone px; в части участков растёт лес. В лесу два ряда стволов:
   задний — за склоном (ниже по склону их закрывает земля), с параллаксом < 1 и дымкой — чем дальше,
   тем светлее; передний — поверх всего, с параллаксом > 1, тёмный и широкий: герой проезжает за ним.
   Стволы уходят за верх экрана, крон не видно — как в Alto's. Параллакс сделан сдвигом: ствол со скоростью
   k стоит в мире на X + cam.x·(1 − k), а X = k · место в лесу — так оба ряда видны, пока герой в лесу. */
const FOREST = {
  zone: 2800,
  chance: 0.6,
  lenMin: 1200,
  lenMax: 2100,
  back: { gapMin: 40, gapMax: 115, wMin: 26, wMax: 50, kMin: 0.72, kMax: 0.95 },
  front: { gapMin: 240, gapMax: 460, wMin: 50, wMax: 84, kMin: 1.35, kMax: 1.6 },
};
const BARK_FAR = [168, 150, 160];
const BARK_NEAR = [104, 78, 60];
interface Trunk { x: number; k: number; w: number; id: number }
const forestCache = new Map<string, Trunk[]>();
/** стволы одного ряда в участке n (или пусто, если там не лес) */
function forestZone(seed: number, n: number, front: boolean): Trunk[] {
  const key = `${seed}:${n}:${front ? 1 : 0}`;
  const got = forestCache.get(key);
  if (got) return got;
  const out: Trunk[] = [];
  const id0 = n * 3.77 + (seed % 991);
  if (n >= 1 && hash01(id0, 1) < FOREST.chance) {
    const start = n * FOREST.zone + hash01(id0, 2) * (FOREST.zone - FOREST.lenMax);
    const len = FOREST.lenMin + hash01(id0, 3) * (FOREST.lenMax - FOREST.lenMin);
    const c = front ? FOREST.front : FOREST.back;
    let x = start + hash01(id0, front ? 4 : 5) * c.gapMin;
    let i = 0;
    while (x < start + len) {
      const id = id0 * 13.1 + i * 1.37 + (front ? 70 : 0);
      const k = c.kMin + hash01(id, 1) * (c.kMax - c.kMin);
      out.push({ x, k, w: c.wMin + hash01(id, 2) * (c.wMax - c.wMin), id });
      x += c.gapMin + hash01(id, 3) * (c.gapMax - c.gapMin);
      i++;
    }
    // дальние — первыми, ближние рисуются поверх
    out.sort((a, b) => a.k - b.k);
  }
  if (forestCache.size > 64) forestCache.clear();
  forestCache.set(key, out);
  return out;
}

function drawForest(ctx: CanvasRenderingContext2D, s: RunState, look: Look, bottom: number, front: boolean) {
  const cam = look.cam;
  const z = cam.zoom;
  const seed = s.terrain.seed;
  const left = cam.x - 120;
  const right = cam.x + VIEW_W / z + 120;
  const top = cam.y - 40;
  // участки, чьи стволы сейчас могут быть на экране (ствол на экране, когда камера рядом с его местом в лесу)
  const n0 = Math.floor((left - 800) / FOREST.zone);
  const n1 = Math.floor((right + 800) / FOREST.zone);
  for (let n = Math.max(1, n0); n <= n1; n++) {
    for (const tr of forestZone(seed, n, front)) {
      const wx = tr.x * tr.k + cam.x * (1 - tr.k);
      if (wx + tr.w < left || wx - tr.w > right) continue;
      drawTrunk(ctx, tr, wx, top, bottom + 40, front);
    }
  }
}

/* Нарисованные стволы: forest/trunk-1..3.png 288×384 (×3), бесшовные по высоте; ширина ствола в картинке
   (TRUNK_ART.w) у каждой своя — для ствола берётся картинка, чья ширина ближе всего, и масштабируется
   без искажений. forest/branch-1..3.png 96×96: сук торчит влево, бок ствола — правый край, крепление на
   высоте base; для правой стороны отражается. Дымка и затемнение — заранее подкрашенными копиями. */
const TRUNK_ART = [
  { w: 205, cx: 144.5 },
  { w: 94, cx: 152 },
  { w: 229, cx: 145.5 },
];
const BRANCH_ART = [{ base: 53 }, { base: 52 }, { base: 38 }];
const forestArt: { trunks: (HTMLImageElement | undefined)[]; branches: (HTMLImageElement | undefined)[]; loading?: boolean } = { trunks: [], branches: [] };
const tinted = new Map<string, HTMLCanvasElement>();
function loadForest() {
  if (forestArt.loading || typeof window === "undefined") return;
  forestArt.loading = true;
  TRUNK_ART.forEach((_, i) => {
    const img = new Image();
    img.onload = () => (forestArt.trunks[i] = img);
    img.src = `/game/safari/forest/trunk-${i + 1}.png`;
  });
  BRANCH_ART.forEach((_, i) => {
    const img = new Image();
    img.onload = () => (forestArt.branches[i] = img);
    img.src = `/game/safari/forest/branch-${i + 1}.png`;
  });
}
/** копия картинки, подкрашенная цветом col на долю a (дымка — светлым, передний план — тёмным) */
function tint(img: HTMLImageElement, key: string, col: string, a: number) {
  if (a <= 0.001) return img;
  const k = `${key}|${col}|${a.toFixed(2)}`;
  let c = tinted.get(k);
  if (!c) {
    c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = a;
    g.fillStyle = col;
    g.fillRect(0, 0, c.width, c.height);
    tinted.set(k, c);
  }
  return c;
}

function drawTrunkArt(ctx: CanvasRenderingContext2D, tr: Trunk, x: number, top: number, bottom: number, front: boolean, far: number) {
  // картинка с ближайшей шириной
  let best = -1;
  let diff = Infinity;
  TRUNK_ART.forEach((t, i) => {
    if (!forestArt.trunks[i]) return;
    const d = Math.abs(Math.log(t.w / ART_SCALE / tr.w));
    if (d < diff) {
      diff = d;
      best = i;
    }
  });
  if (best < 0) return false;
  const ta = TRUNK_ART[best];
  const img = forestArt.trunks[best]!;
  const k = tr.w / ta.w; // px мира на px картинки
  const col = front ? "#2a1816" : "#d6cfe0";
  const amt = front ? 0.28 : Math.round((0.08 + far * 0.55) * 20) / 20;
  const timg = tint(img, `t${best}`, col, amt);
  const W = img.width * k;
  const H = img.height * k;
  const left = x - ta.cx * k;
  // сучья — до ствола: их основание прячется за его боком
  for (let j = 0; j < 2; j++) {
    const hy = hash01(tr.id, 10 + j);
    if (hy < 0.3) continue;
    const bi = Math.floor(hash01(tr.id, 16 + j) * BRANCH_ART.length);
    const bimg = forestArt.branches[bi];
    if (!bimg) continue;
    const by = top + 60 + hy * Math.max(40, (bottom - top) * 0.45);
    const dir = hash01(tr.id, 12 + j) < 0.5 ? -1 : 1; // −1 — влево
    const bk = k * (0.9 + hash01(tr.id, 18 + j) * 0.4);
    const bw = bimg.width * bk;
    const edge = x + dir * (ta.w / 2) * k - dir * 10 * bk; // заходит за бок ствола, чтобы не висел в воздухе
    ctx.save();
    ctx.translate(edge, by);
    ctx.scale(-dir, 1); // картинка смотрит влево; для правой стороны — отражаем
    ctx.drawImage(tint(bimg, `b${bi}`, col, amt), -bw, -BRANCH_ART[bi].base * bk, bw, bimg.height * bk);
    ctx.restore();
  }
  // ствол: полоса повторяется по высоте, привязана к миру — не «плывёт»
  const y0 = Math.floor(top / H) * H;
  for (let y = y0; y < bottom; y += H) ctx.drawImage(timg, left, y, W, H + 0.5);
  return true;
}

function drawTrunk(ctx: CanvasRenderingContext2D, tr: Trunk, x: number, top: number, bottom: number, front: boolean) {
  loadForest();
  {
    const far0 = front ? 0 : Math.min(1, (0.92 - tr.k) / 0.2);
    if (drawTrunkArt(ctx, tr, x, top, bottom, front, Math.max(0, far0))) return;
  }
  // дымка: задние стволы тем светлее, чем дальше; передние — тёмные
  const far = front ? 0 : Math.min(1, (0.92 - tr.k) / 0.2);
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const [r, g, b] = front ? [78, 56, 44] : mix(BARK_NEAR, BARK_FAR, 0.08 + far * 0.55);
  const w = tr.w;
  // ствол чуть сужается кверху
  const half = (y: number) => w / 2 - (bottom - y) * 0.004;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - half(bottom), bottom);
  ctx.lineTo(x - half(top), top);
  ctx.lineTo(x + half(top), top);
  ctx.lineTo(x + half(bottom), bottom);
  ctx.closePath();
  const gr = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  gr.addColorStop(0, `rgb(${r + 14}, ${g + 12}, ${b + 10})`);
  gr.addColorStop(0.55, `rgb(${r}, ${g}, ${b})`);
  gr.addColorStop(1, `rgb(${Math.max(0, r - 16)}, ${Math.max(0, g - 14)}, ${Math.max(0, b - 12)})`);
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.lineWidth = front ? 4 : 3;
  ctx.strokeStyle = front ? INK : `rgba(67, 31, 24, ${0.75 - far * 0.45})`;
  ctx.stroke();
  // кора: короткие вертикальные штрихи
  ctx.lineWidth = front ? 2.5 : 1.6;
  ctx.strokeStyle = `rgba(40, 22, 14, ${front ? 0.45 : 0.3 - far * 0.18})`;
  ctx.lineCap = "round";
  const step = front ? 46 : 38;
  const y0 = Math.floor(top / step) * step;
  for (let y = y0; y < bottom; y += step) {
    const h = hash01(tr.id + y * 0.013, 7);
    if (h < 0.35) continue;
    const bx = x + (hash01(tr.id + y * 0.017, 8) - 0.5) * w * 0.6;
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.lineTo(bx + (h - 0.65) * 3, y + 10 + h * 16);
    ctx.stroke();
  }
  // обломанные сучья — по одному-два на ствол, на разной высоте
  const fill = ctx.fillStyle;
  for (let j = 0; j < 2; j++) {
    const hy = hash01(tr.id, 10 + j);
    if (hy < 0.3) continue;
    const by = top + 60 + hy * Math.max(40, (bottom - top) * 0.45);
    const dir = hash01(tr.id, 12 + j) < 0.5 ? -1 : 1;
    const L = w * (0.5 + hash01(tr.id, 14 + j) * 0.6);
    const sx = x + dir * half(by) * 0.9;
    ctx.beginPath();
    ctx.moveTo(sx, by);
    // тупой обломок, а не шип
    ctx.lineTo(sx + dir * L, by - L * 0.35);
    ctx.lineTo(sx + dir * L * 1.02, by - L * 0.35 + 7);
    ctx.lineTo(sx, by + 11);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = front ? 3 : 2.2;
    ctx.strokeStyle = front ? INK : `rgba(67, 31, 24, ${0.75 - far * 0.45})`;
    ctx.stroke();
  }
  ctx.restore();
}

/* =====================================================================
   ОКРУЖЕНИЕ: смена дня и ночи, лучи солнца и дождь
   Только для вида — на езду не влияет.
   ===================================================================== */

/** полный круг суток, секунд игрового времени (в замедлении сутки тоже идут медленнее) */
export const DAY_LENGTH = 210;
/** погода: как часто бросаем жребий и с каким шансом начинается дождь */
const WEATHER = { checkMin: 20, checkMax: 55, rainChance: 0.35, rainMin: 25, rainMax: 70 };
/** ветер: как часто меняется (с), шанс штиля, как быстро доходит до новой силы, сколько завитков в секунду при сильном ветре */
const WIND = { changeMin: 15, changeMax: 40, calmChance: 0.2, ease: 0.35, gustsPerSec: 4.5 };

export interface EnvState {
  /** время суток в начале забега: 0 — рассвет, 0.3 — день, 0.56 — закат, 0.75 — ночь */
  phase0: number;
  rain: number;
  rainTarget: number;
  rainEnd: number;
  nextCheck: number;
  stars: { x: number; y: number; r: number; tw: number }[];
  drops: { x: number; y: number; len: number; spd: number }[];
  splashes: { x: number; y: number; t: number }[];
  lastCamX: number | null;
  /** ветер: −1 — сильно влево, 0 — штиль, 1 — сильно вправо; плавно идёт к wind target */
  wind: number;
  windTarget: number;
  nextWind: number;
  gusts: Gust[];
}

function newEnv(r: () => number): EnvState {
  return {
    // забег начинается днём — с утра до середины дня
    phase0: 0.1 + r() * 0.25,
    rain: 0,
    rainTarget: 0,
    rainEnd: 0,
    nextCheck: 15 + r() * 25,
    stars: Array.from({ length: 70 }, () => ({ x: r() * VIEW_W, y: r() * VIEW_H * 0.62, r: 0.6 + r() * 1.4, tw: r() * 6.28 })),
    drops: [],
    splashes: [],
    lastCamX: null,
    wind: 0.35,
    windTarget: 0.35,
    nextWind: 10 + r() * 15,
    gusts: [],
  };
}

/** ключевые моменты суток: небо сверху, посередине, у горизонта; чем и насколько подкрасить горы и мир */
const DAY_KEYS: { at: number; sky: [string, string, string]; tint: string; a: number }[] = [
  { at: 0.0, sky: ["#8f86c9", "#f2b3c0", "#ffd3a8"], tint: "#ff9a7a", a: 0.1 }, // рассвет
  { at: 0.08, sky: ["#b9b2ec", "#f6cfd8", "#ffe6c6"], tint: "#ffffff", a: 0 }, // утро
  { at: 0.3, sky: ["#c9b8ea", "#f3cfd6", "#fbe6c8"], tint: "#ffffff", a: 0 }, // день
  { at: 0.46, sky: ["#c2b2e6", "#f7cfc0", "#ffd9a6"], tint: "#ffb060", a: 0.06 }, // золотой час
  { at: 0.56, sky: ["#8a7cc8", "#f29a9a", "#ffb070"], tint: "#ff7a50", a: 0.16 }, // закат
  { at: 0.63, sky: ["#4f4f9a", "#a97cb8", "#e79a9a"], tint: "#5a4aa0", a: 0.32 }, // сумерки
  { at: 0.72, sky: ["#1c2150", "#2f3a78", "#4a4f8e"], tint: "#14183f", a: 0.5 }, // ночь
  { at: 0.9, sky: ["#1c2150", "#2f3a78", "#4a4f8e"], tint: "#14183f", a: 0.5 },
  { at: 0.96, sky: ["#3b3f86", "#7a6fb0", "#d79aa8"], tint: "#3a3a80", a: 0.3 }, // перед рассветом
  { at: 1.0, sky: ["#8f86c9", "#f2b3c0", "#ffd3a8"], tint: "#ff9a7a", a: 0.1 },
];
/** серое дождливое небо и подкраска */
const RAIN_SKY: [string, string, string] = ["#8d93a8", "#aeb3c2", "#c6c8d0"];
const RAIN_TINT = "#56607a";

const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const mix = (a: string, b: string, k: number) => {
  const x = hex(a);
  const y = hex(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(",")})`;
};
const mixRgb = (a: string, b: string, k: number) => {
  const x = hex(a);
  const y = hex(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join("");
};
const smooth = (k: number) => k * k * (3 - 2 * k);

/** завиток ветра: летит по ветру, покачиваясь, и посередине пути закручивается петлёй */
interface Gust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  curlAt: number;
  turn: number;
  trail: [number, number][];
}

interface Env {
  phase: number;
  sky: [string, string, string];
  tint: string;
  tintA: number;
  /** 0 — день, 1 — глубокая ночь */
  night: number;
  sun: { x: number; y: number; vis: number; low: number; color: string };
  moon: { x: number; y: number; vis: number };
  rain: number;
  wind: number;
}

const devPhase = () => (typeof window !== "undefined" ? (window as unknown as { __safariEnv?: { phase?: number; rain?: number; wind?: number } }).__safariEnv : undefined);

function updateEnv(look: Look, s: RunState, dt: number): Env {
  const e = look.env;
  const dev = process.env.NODE_ENV !== "production" ? devPhase() : undefined;
  const phase = dev?.phase ?? (((e.phase0 + s.time / DAY_LENGTH) % 1) + 1) % 1;

  // погода: время от времени бросаем жребий — начнётся ли дождь; дождь идёт, потом стихает
  if (s.time >= e.nextCheck) {
    const r = Math.random();
    e.nextCheck = s.time + WEATHER.checkMin + r * (WEATHER.checkMax - WEATHER.checkMin);
    if (e.rainTarget === 0 && Math.random() < WEATHER.rainChance) {
      e.rainTarget = 0.55 + Math.random() * 0.45;
      e.rainEnd = s.time + WEATHER.rainMin + Math.random() * (WEATHER.rainMax - WEATHER.rainMin);
    }
  }
  if (e.rainTarget > 0 && s.time > e.rainEnd) e.rainTarget = 0;
  const target = dev?.rain ?? e.rainTarget;
  e.rain += Math.sign(target - e.rain) * Math.min(Math.abs(target - e.rain), dt * 0.12);
  if (dev?.rain !== undefined) e.rain = dev.rain;
  const rain = e.rain;

  // ветер, как в «Террарии»: время от времени выбирает новое направление и силу и плавно к ним идёт;
  // в дождь — обычно сильнее
  if (s.time >= e.nextWind) {
    e.nextWind = s.time + WIND.changeMin + Math.random() * (WIND.changeMax - WIND.changeMin);
    const calm = Math.random() < WIND.calmChance;
    const force = calm ? Math.random() * 0.15 : 0.25 + Math.random() * 0.75;
    e.windTarget = (Math.random() < 0.5 ? -1 : 1) * Math.min(1, force + rain * 0.25);
  }
  e.wind += (e.windTarget - e.wind) * Math.min(1, dt * WIND.ease);
  if (dev?.wind !== undefined) e.wind = dev.wind;

  // цвета суток — между двумя ближайшими ключами
  let i = 0;
  while (i < DAY_KEYS.length - 2 && DAY_KEYS[i + 1].at <= phase) i++;
  const A = DAY_KEYS[i];
  const B = DAY_KEYS[i + 1];
  const k = smooth(Math.min(1, Math.max(0, (phase - A.at) / Math.max(0.0001, B.at - A.at))));
  const sky = [0, 1, 2].map((j) => mixRgb(A.sky[j], B.sky[j], k)) as [string, string, string];
  let tint = mixRgb(A.tint, B.tint, k);
  let tintA = A.a + (B.a - A.a) * k;
  const night = Math.min(1, Math.max(0, tintA / 0.5)) * (phase > 0.6 || phase < 0.05 ? 1 : 0);
  // дождь: небо сереет, всё вокруг чуть темнее и холоднее
  const rk = rain * 0.6;
  const skyR = sky.map((c, j) => mixRgb(c, mixRgb(RAIN_SKY[j], c, night * 0.6), rk)) as [string, string, string];
  if (rain > 0) {
    tint = mixRgb(tint, RAIN_TINT, rain * 0.6 * (1 - night * 0.5));
    tintA = Math.min(0.62, tintA + rain * 0.18);
  }

  // солнце идёт по дуге с рассвета до заката, луна — ночью
  const su = phase / 0.6;
  const sunUp = su > 0 && su < 1 ? Math.sin(Math.PI * su) : 0;
  const sun = {
    x: VIEW_W * (0.1 + 0.8 * su),
    y: 470 - sunUp * 360,
    vis: Math.min(1, sunUp * 3) * (1 - rain * 0.85),
    low: 1 - Math.min(1, sunUp * 1.6),
    color: mixRgb("#fff4d6", "#ffb27a", 1 - Math.min(1, sunUp * 1.8)),
  };
  const mu = (((phase - 0.6) % 1) + 1) % 1 / 0.42;
  const moonUp = mu > 0 && mu < 1 ? Math.sin(Math.PI * mu) : 0;
  const moon = { x: VIEW_W * (0.15 + 0.7 * mu), y: 430 - moonUp * 330, vis: Math.min(1, moonUp * 3) * (1 - rain * 0.8) };
  return { phase, sky: skyR, tint, tintA, night, sun, moon, rain, wind: e.wind };
}

/** небо: градиент по времени суток, звёзды, солнце или луна */
function drawSky(ctx: CanvasRenderingContext2D, look: Look, env: Env, t: number) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, env.sky[0]);
  g.addColorStop(0.55, env.sky[1]);
  g.addColorStop(1, env.sky[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // звёзды мерцают; в дождь их не видно
  const sa = env.night * (1 - env.rain);
  if (sa > 0.02) {
    ctx.fillStyle = "#fffbe8";
    for (const st of look.env.stars) {
      ctx.globalAlpha = sa * (0.55 + 0.45 * Math.sin(t * 1.7 + st.tw));
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // солнце: днём светлое, у горизонта — оранжевое и крупнее, с мягким ореолом
  if (env.sun.vis > 0.01) {
    const { x, y, color } = env.sun;
    const r = 46 + env.sun.low * 10;
    ctx.globalAlpha = env.sun.vis;
    const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 3.2);
    halo.addColorStop(0, color + "88");
    halo.addColorStop(1, color + "00");
    ctx.fillStyle = halo;
    ctx.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // луна: бледная, с парой пятен и голубым ореолом
  if (env.moon.vis > 0.01) {
    const { x, y } = env.moon;
    ctx.globalAlpha = env.moon.vis;
    const halo = ctx.createRadialGradient(x, y, 30, x, y, 120);
    halo.addColorStop(0, "rgba(200, 210, 255, .35)");
    halo.addColorStop(1, "rgba(200, 210, 255, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(x - 120, y - 120, 240, 240);
    ctx.fillStyle = "#f1efff";
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(170, 170, 210, .45)";
    for (const [dx, dy, r] of [
      [-10, -8, 7],
      [9, 6, 5],
      [-4, 12, 4],
    ]) {
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/* ---------- лучи света ----------
   Как в лесу у «Реймана»: широкие мягкие полосы света падают сверху наискосок, почти
   параллельно, из-за края экрана — а не веером из точки. Наклон — от солнца: солнце справа —
   лучи идут вниз-влево, и наоборот. Края у полос размытые, книзу полосы гаснут, сами они
   медленно плывут и «дышат». Плюс лёгкая дымка у верхнего края со стороны солнца.
   Днём видны всегда (источник — небо за кадром), к ночи и в дождь гаснут. */

const RAY_COUNT = 7;
/** заготовка одной полосы: мягкая по краям, яркая вверху и гаснущая книзу. Рисуется один раз на цвет */
const raySprites = new Map<string, HTMLCanvasElement>();
function raySprite(color: string) {
  let c = raySprites.get(color);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = 96;
  c.height = 512;
  const g = c.getContext("2d")!;
  // поперёк — мягкий «колокол»
  const across = g.createLinearGradient(0, 0, c.width, 0);
  across.addColorStop(0, color + "00");
  across.addColorStop(0.25, color + "66");
  across.addColorStop(0.5, color + "ff");
  across.addColorStop(0.75, color + "66");
  across.addColorStop(1, color + "00");
  g.fillStyle = across;
  g.fillRect(0, 0, c.width, c.height);
  // вдоль — сверху ярко, книзу на нет
  g.globalCompositeOperation = "destination-in";
  const along = g.createLinearGradient(0, 0, 0, c.height);
  along.addColorStop(0, "rgba(0,0,0,.85)");
  along.addColorStop(0.15, "rgba(0,0,0,1)");
  along.addColorStop(0.6, "rgba(0,0,0,.45)");
  along.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = along;
  g.fillRect(0, 0, c.width, c.height);
  raySprites.set(color, c);
  return c;
}

function drawRays(ctx: CanvasRenderingContext2D, env: Env, t: number, camX: number) {
  const { sun } = env;
  // днём — всегда (небо за кадром светит), утром и вечером — гуще; ночью и в дождь — нет
  const day = Math.min(1, sun.vis * 1.4);
  const a = day * (0.6 + 0.4 * sun.low) * 0.75;
  if (a < 0.02) return;
  // цвет — от солнца: днём тёплый белый, на закате — золотой (несколько ступеней, чтобы не пересоздавать заготовки)
  const step = Math.round(sun.low * 4) / 4;
  const color = mixRgb("#fff3d8", "#ffc27a", step);
  const sprite = raySprite(color);
  // наклон: солнце справа — лучи вниз-влево; ближе к краю неба — сильнее
  const side = (sun.x - VIEW_W / 2) / (VIEW_W / 2);
  const tilt = -Math.sign(side || 1) * (0.32 + 0.28 * Math.min(1, Math.abs(side)));
  const ang = Math.atan(tilt);
  const H = VIEW_H * 1.35;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // дымка у верхнего края со стороны солнца
  const hx = Math.max(-100, Math.min(VIEW_W + 100, sun.x));
  const haze = ctx.createRadialGradient(hx, -40, 20, hx, -40, VIEW_W * 0.75);
  haze.addColorStop(0, color + "50");
  haze.addColorStop(1, color + "00");
  ctx.globalAlpha = a;
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  for (let i = 0; i < RAY_COUNT; i++) {
    const seed = i * 2.399;
    // лучи плывут очень медленно и чуть-чуть сдвигаются с камерой — будто они далеко
    const span = VIEW_W + 500;
    const x = ((((i + 0.5) / RAY_COUNT) * span + Math.sin(t * 0.05 + seed) * 60 - camX * 0.04) % span + span) % span - 250;
    const w = 70 + 150 * (0.5 + 0.5 * Math.sin(seed * 3.1)) + 30 * Math.sin(t * 0.17 + seed);
    const k = 0.55 + 0.45 * Math.sin(t * 0.23 + seed * 1.7);
    ctx.globalAlpha = a * k * (0.35 + 0.3 * Math.sin(seed * 5.3) ** 2);
    ctx.save();
    ctx.translate(x, -30);
    ctx.rotate(-ang);
    ctx.drawImage(sprite, -w / 2, 0, w, H);
    ctx.restore();
  }
  ctx.restore();
}

/** дождь: косые струйки (смещаются, когда камера едет), брызги на земле, тучки сверху */
function drawRain(ctx: CanvasRenderingContext2D, s: RunState, look: Look, env: Env, dt: number) {
  const e = look.env;
  const cam = look.cam;
  const camDX = e.lastCamX === null ? 0 : (cam.x - e.lastCamX) * cam.zoom;
  e.lastCamX = cam.x;
  const want = Math.round(260 * env.rain);
  if (want === 0 && !e.drops.length) return;

  // тучи: мягкие серые пятна вдоль верха экрана
  if (env.rain > 0.02) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, env.rain * 1.2) * 0.55;
    ctx.fillStyle = mix("#7b8096", "#2a2f52", env.night);
    for (let i = 0; i < 7; i++) {
      const cx = (((i * 173 - (cam.x * 0.05) % 1200) % 1200) + 1200) % 1200 - 120;
      ctx.beginPath();
      ctx.ellipse(cx, -10 + (i % 3) * 14, 150 + (i % 2) * 60, 55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // струйки: падают наискосок; когда герой едет, их «сносит» назад
  while (e.drops.length < want) e.drops.push({ x: Math.random() * (VIEW_W + 300), y: Math.random() * VIEW_H, len: 10 + Math.random() * 14, spd: 700 + Math.random() * 400 });
  if (e.drops.length > want) e.drops.length = Math.max(want, e.drops.length - 4);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = env.night > 0.5 ? "rgba(190, 200, 240, .45)" : "rgba(235, 240, 255, .6)";
  // струйки наклонены по ветру: ветер вправо — капли летят вправо
  const slant = env.wind * 0.55;
  ctx.beginPath();
  for (const d of e.drops) {
    d.y += d.spd * dt;
    d.x += d.spd * slant * dt - camDX * 0.6;
    if (d.y > VIEW_H + 20 || d.x < -300 || d.x > VIEW_W + 300) {
      d.y = -20 - Math.random() * 60;
      d.x = Math.random() * (VIEW_W + 600) - 300;
    }
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - d.len * slant, d.y - d.len);
  }
  ctx.stroke();

  // брызги на склоне: маленькие дужки там, где капли падают на землю
  const n = env.rain * dt * 45;
  for (let i = 0; i < Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); i++) {
    const sx = Math.random() * VIEW_W;
    const wx = cam.x + sx / cam.zoom;
    if (s.terrain.chasmAt(wx)) continue;
    const sy = (s.terrain.y(wx) - cam.y) * cam.zoom;
    if (sy > 0 && sy < VIEW_H) e.splashes.push({ x: sx, y: sy, t: 0 });
  }
  ctx.lineWidth = 1.4;
  for (const sp of e.splashes) {
    sp.t += dt;
    sp.x -= camDX;
    const k = sp.t / 0.28;
    ctx.globalAlpha = (1 - k) * 0.8;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y - 1, 2 + k * 7, 1 + k * 2.5, 0, Math.PI, 0);
    ctx.stroke();
  }
  e.splashes = e.splashes.filter((sp) => sp.t < 0.28);
  ctx.restore();
}

/** слой для гор и мира: тот же размер, что и основной холст */
const layers = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
function layerFor(ctx: CanvasRenderingContext2D) {
  const main = ctx.canvas as HTMLCanvasElement;
  let L = layers.get(main);
  if (!L) {
    const c = document.createElement("canvas");
    L = c.getContext("2d")!;
    layers.set(main, L);
  }
  if (L.canvas.width !== main.width || L.canvas.height !== main.height) {
    L.canvas.width = main.width;
    L.canvas.height = main.height;
  }
  return L;
}

/** сколько сейчас дождя (0…1) — для звука */
export const rainLevel = (look: Look) => look.env.rain;

/** новый забег продолжает то же время суток и ту же погоду, что были в конце прошлого:
    у нового забега своё время с нуля, поэтому всё пересчитываем относительно него */
export function carryEnv(from: Look, fromTime: number, to: Look) {
  const a = from.env;
  const b = to.env;
  b.phase0 = (((a.phase0 + fromTime / DAY_LENGTH) % 1) + 1) % 1;
  b.rain = a.rain;
  b.rainTarget = a.rainTarget;
  b.rainEnd = Math.max(0, a.rainEnd - fromTime);
  b.nextCheck = Math.max(5, a.nextCheck - fromTime);
  b.drops = a.drops;
  b.wind = a.wind;
  b.windTarget = a.windTarget;
  b.nextWind = Math.max(5, a.nextWind - fromTime);
}

/* ---------- ветер: завивающиеся линии ----------
   Тонкие белые штрихи летят по ветру, слегка покачиваясь, и посередине пути закручиваются петлёй —
   как завитки ветра в «Террарии». Чем сильнее ветер, тем их больше и тем они быстрее; в штиль их нет. */
function drawWind(ctx: CanvasRenderingContext2D, look: Look, env: Env, dt: number) {
  const e = look.env;
  const wa = Math.abs(env.wind);
  const dir = Math.sign(env.wind) || 1;
  // новые завитки появляются у наветренного края экрана и по всей высоте неба и склона
  const rate = WIND.gustsPerSec * Math.max(0, wa - 0.12) * dt;
  if (Math.random() < rate && dt > 0) {
    const sp = 260 + 320 * wa;
    e.gusts.push({
      x: -60 + Math.random() * (VIEW_W + 120),
      y: 40 + Math.random() * (VIEW_H - 140),
      vx: dir * sp,
      vy: (Math.random() - 0.5) * 40,
      age: 0,
      life: 1.4 + Math.random() * 1.2,
      curlAt: 0.35 + Math.random() * 0.3,
      turn: (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 5),
      trail: [],
    });
  }
  if (!e.gusts.length) return;
  // камера едет — завитки, как и капли, «сносит» назад (lastCamX обновит дождь, он рисуется после)
  const camDX = e.lastCamX === null ? 0 : (look.cam.x - e.lastCamX) * look.cam.zoom;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const g of e.gusts) {
    if (dt > 0) {
      g.age += dt;
      const u = g.age / g.life;
      // посередине пути — петля: скорость поворачивается на полный круг
      const curl = u > g.curlAt && u < g.curlAt + 0.22 ? g.turn : 0;
      const wobble = Math.sin(g.age * 7) * 0.6;
      const ang = (curl + wobble) * dt;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const vx = g.vx * c - g.vy * sn;
      const vy = g.vx * sn + g.vy * c;
      g.vx = vx;
      g.vy = vy;
      // после петли снова выравниваемся по ветру
      if (!curl) {
        g.vx += (dir * Math.hypot(vx, vy) - g.vx) * Math.min(1, dt * 2);
        g.vy *= 1 - Math.min(1, dt * 2);
      }
      g.x += g.vx * dt - camDX * 0.7;
      g.y += g.vy * dt;
      for (const pt of g.trail) pt[0] -= camDX * 0.7;
      g.trail.push([g.x, g.y]);
      if (g.trail.length > 28) g.trail.shift();
    }
    // хвост: тонкий, тает к концу и в начале и в конце жизни
    const u = g.age / g.life;
    const a = Math.min(1, u * 5, (1 - u) * 4) * (0.6 + 0.35 * wa);
    const tr = g.trail;
    for (let i = 1; i < tr.length; i++) {
      ctx.globalAlpha = a * (i / tr.length);
      ctx.lineWidth = 1.5 + 2 * (i / tr.length);
      ctx.strokeStyle = env.night > 0.5 ? "#c9d2f5" : "#ffffff";
      ctx.beginPath();
      ctx.moveTo(tr[i - 1][0], tr[i - 1][1]);
      ctx.lineTo(tr[i][0], tr[i][1]);
      ctx.stroke();
    }
  }
  e.gusts = e.gusts.filter((g) => g.age < g.life);
  ctx.restore();
}

/* ---------- нарисованные предметы: монетка, магнитик, пёрышко, тотем возврата ----------
   public/game/safari/items/<имя>.png. Монетка 96×96 рисуется размером COIN_SIZE и «крутится» сжатием
   по ширине; бонусы 144×144 — в масштабе ×3 (48 px в мире), свечение вокруг — кодом.
   Пока картинки не загрузились — рисуем кодом. */

const COIN_SIZE = 24;
const ITEMS = ["coin", "magnet", "feather", "totem"] as const;
const items: Partial<Record<(typeof ITEMS)[number], HTMLImageElement>> = {};
let itemsLoading = false;
function itemArt(name: (typeof ITEMS)[number]) {
  if (!itemsLoading && typeof window !== "undefined") {
    itemsLoading = true;
    for (const n of ITEMS) {
      const img = new Image();
      img.onload = () => (items[n] = img);
      img.src = `/game/safari/items/${n}.png`;
    }
  }
  return items[name];
}

function drawItem(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, k: number, rot: number) {
  const w = (img.width / ART_SCALE) * k;
  const h = (img.height / ART_SCALE) * k;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** тотем, пока картинка не загрузилась: фиолетовый столбик с лицом */
function drawTotemFallback(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.roundRect(-9, -20, 18, 40, 7);
  ctx.fillStyle = "#8f5fc2";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

/** монетки и бонусы — источники света: рисуются после подкраски вечера и ночи, поэтому всегда яркие,
    и вокруг каждого — мягкий ореол, который ложится на траву и растения. Днём ореол едва заметен
    (просто чтобы лучше было видно), ночью — как фонарики */
let glowCanvas: HTMLCanvasElement | null = null;
/** кадр доски без той части, которую закрывает герой (в пикселях картинки, ×3) */
function glowBoardLayer(s: RunState, art: NonNullable<ReturnType<typeof boardArt>>) {
  if (s.falling) return null;
  const p = s.rider;
  const anim = p.grounded ? "ride" : p.angVel < -2 ? "spin" : "jump";
  const sprite = heroFrame(s.char.id, s.time, anim);
  if (!sprite) return null; // герой нарисован кодом — без внутреннего свечения доски, только ореол
  const W = art.img.width;
  const H = art.img.height;
  if (!glowCanvas) glowCanvas = document.createElement("canvas");
  if (glowCanvas.width !== W || glowCanvas.height !== H) {
    glowCanvas.width = W;
    glowCanvas.height = H;
  }
  const g = glowCanvas.getContext("2d");
  if (!g) return null;
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, W, H);
  g.drawImage(art.img, 0, 0);
  // где стоит кадр героя относительно доски: подошвы на линии feet, середина по x
  g.globalCompositeOperation = "destination-out";
  g.drawImage(sprite.img, W / 2 - sprite.img.width / 2, art.feet - sprite.feet);
  return glowCanvas;
}

/** светящаяся доска: ореол вокруг, сама доска и её осколки ярче в темноте */
function drawBoardGlow(ctx: CanvasRenderingContext2D, s: RunState, look: Look, k: number) {
  if (s.knocked) return;
  const b = getBoard(s.board);
  const art = boardArt(b, s.time);
  if (!art?.glow) return;
  const p = s.rider;
  const [r, g, bl] = art.glow[art.frame] ?? art.glow[0];
  const pulse = 0.9 + 0.1 * Math.sin(s.time * 3);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // ореол: подсвечивает героя снизу и траву вокруг
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const cy = 1 + (art.sink ?? 0) - (art.bottom - 36) / ART_SCALE;
  const R = 120 * pulse;
  const halo = ctx.createRadialGradient(0, cy, 6, 0, cy, R);
  halo.addColorStop(0, `rgba(${r}, ${g}, ${bl}, ${0.55 * k})`);
  halo.addColorStop(0.35, `rgba(${r}, ${g}, ${bl}, ${0.2 * k})`);
  halo.addColorStop(1, `rgba(${r}, ${g}, ${bl}, 0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(-R, cy - R, R * 2, R * 2);
  // сама доска «горит» изнутри — но за героем: там, где его кадр перекрывает доску, свечение вырезано
  const lit = glowBoardLayer(s, art);
  if (lit) {
    ctx.globalAlpha = (art.selfGlow ?? 0.45) * k;
    const kk = 1 / ART_SCALE;
    ctx.drawImage(lit, -art.img.width * kk * 0.5, 1 + (art.sink ?? 0) - art.bottom * kk, art.img.width * kk, art.img.height * kk);
  }
  ctx.restore();
  // осколки шлейфа тоже светятся
  for (const t of look.trail) {
    const fade = Math.max(0, Math.min(1, (t.life - t.t) / 0.35));
    const R2 = 26 * t.k;
    const gg = ctx.createRadialGradient(t.x, t.y, 1, t.x, t.y, R2);
    gg.addColorStop(0, `rgba(${r}, ${g}, ${bl}, ${0.6 * k * fade})`);
    gg.addColorStop(1, `rgba(${r}, ${g}, ${bl}, 0)`);
    ctx.fillStyle = gg;
    ctx.fillRect(t.x - R2, t.y - R2, R2 * 2, R2 * 2);
  }
  ctx.restore();
}

function drawLitItems(ctx: CanvasRenderingContext2D, s: RunState, look: Look, env: Env) {
  const z = look.cam.zoom;
  const x0 = look.cam.x - 40;
  const x1 = look.cam.x + VIEW_W / z + 40;
  const k = 0.35 + 0.65 * Math.min(1, env.night + env.rain * 0.4);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const c of s.coins) {
    if (c.taken || c.x < x0 || c.x > x1) continue;
    const g = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, 30);
    g.addColorStop(0, `rgba(255, 214, 110, ${0.42 * k})`);
    g.addColorStop(1, "rgba(255, 200, 90, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(c.x - 30, c.y - 30, 60, 60);
  }
  for (const b of s.pickups) {
    if (b.taken || b.x < x0 || b.x > x1) continue;
    const col = b.kind === "magnet" ? "255, 150, 150" : b.kind === "totem" ? "255, 205, 120" : "170, 215, 255";
    const R = 90;
    const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, R);
    g.addColorStop(0, `rgba(${col}, ${0.5 * k})`);
    g.addColorStop(0.4, `rgba(${col}, ${0.18 * k})`);
    g.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(b.x - R, b.y - R, R * 2, R * 2);
  }
  ctx.restore();
  drawBoardGlow(ctx, s, look, k);
  drawRibbon(ctx, s, look, k, true);
  // монетки (сплющиваются — будто крутятся)
  const spinK = Math.abs(Math.sin(s.time * 4));
  const coinImg = itemArt("coin");
  for (const c of s.coins) {
    if (c.taken || c.x < x0 || c.x > x1) continue;
    if (coinImg) {
      // нарисованная монетка: «крутится» — сжимается по ширине
      const w = COIN_SIZE * (0.2 + 0.8 * spinK);
      ctx.drawImage(coinImg, c.x - w / 2, c.y - COIN_SIZE / 2, w, COIN_SIZE);
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 3 + 8 * spinK, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f6d55c";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // бонусы: магнитик и пёрышко покачиваются в мягком свечении
  for (const b of s.pickups) {
    if (b.taken || b.x < x0 || b.x > x1) continue;
    const by = b.y + Math.sin(s.time * 3 + b.x) * 4;
    const R = 36;
    const glow = ctx.createRadialGradient(b.x, by, 4, b.x, by, R);
    glow.addColorStop(0, b.kind === "magnet" ? "rgba(255, 170, 170, .75)" : b.kind === "totem" ? "rgba(255, 214, 140, .85)" : "rgba(200, 225, 255, .8)");
    glow.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(b.x, by, R, 0, Math.PI * 2);
    ctx.fill();
    const rot = Math.sin(s.time * (b.kind === "feather" ? 2 : 2.5) + b.x) * (b.kind === "feather" ? 0.35 : 0.2);
    const img = itemArt(b.kind);
    if (img) drawItem(ctx, img, b.x, by, 1, rot);
    else if (b.kind === "magnet") drawMagnet(ctx, b.x, by, 1, rot);
    else if (b.kind === "feather") drawFeather(ctx, b.x, by, 1, rot);
    else drawTotemFallback(ctx, b.x, by, rot);
  }

}
