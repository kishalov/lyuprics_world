/* =====================================================================
   СЕМИК И ЖИВОЙ САД — УПРАВЛЕНИЕ
   Клавиатура: WASD и стрелки. Мышь: держать кнопку — Семик идёт к курсору.
   Палец: джойстик появляется там, где коснулись, или свайпы (настройка).
   Всё сводится к Input ядра: { dir, tap }.
   ===================================================================== */

import type { Dir, Input } from "@/semik/engine";
import type { ControlMode } from "@/semik/save";

const KEYS: Record<string, Dir> = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
};
const DEAD = 12;
const SWIPE = 18;

export interface Stick {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

interface Options {
  el: HTMLElement;
  mode: () => ControlMode;
  active: () => boolean;
  /** точка экрана → клетка поля */
  toCell: (x: number, y: number) => { x: number; y: number };
  /** где сейчас Семик */
  hero: () => { x: number; y: number };
  /** показать, подвинуть или спрятать джойстик (координаты — внутри el) */
  onStick: (s: Stick | null) => void;
}

const main = (dx: number, dy: number, prev: Dir | null): Dir => {
  // небольшой перевес в пользу прежней оси, чтобы направление не дрожало
  const h = prev === "left" || prev === "right" ? 1.25 : prev ? 0.8 : 1;
  return Math.abs(dx) * h > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
};

export class InputManager {
  readonly input: Input = { dir: null, tap: null };
  private held: Dir[] = [];
  private pointer: { id: number; mouse: boolean; x0: number; y0: number; x: number; y: number; moved: boolean } | null = null;
  private off: (() => void)[] = [];

  constructor(private o: Options) {
    const on = <E extends Event>(t: EventTarget, type: string, f: (e: E) => void, opt?: AddEventListenerOptions) => {
      t.addEventListener(type, f as EventListener, opt);
      this.off.push(() => t.removeEventListener(type, f as EventListener, opt));
    };
    on<KeyboardEvent>(window, "keydown", (e) => {
      const d = KEYS[e.code];
      if (!d || !o.active() || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (e.repeat) return;
      this.held = [...this.held.filter((x) => x !== d), d];
      this.input.dir = d;
      this.input.tap = d;
    });
    on<KeyboardEvent>(window, "keyup", (e) => {
      const d = KEYS[e.code];
      if (!d) return;
      this.held = this.held.filter((x) => x !== d);
      if (!this.pointer) this.input.dir = this.held[this.held.length - 1] || null;
    });
    on<PointerEvent>(o.el, "pointerdown", (e) => {
      if (!o.active() || this.pointer || e.button > 0) return;
      e.preventDefault();
      try {
        o.el.setPointerCapture(e.pointerId);
      } catch {}
      this.pointer = { id: e.pointerId, mouse: e.pointerType === "mouse", x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false };
      if (!this.pointer.mouse && o.mode() === "stick") this.showStick();
    });
    on<PointerEvent>(o.el, "pointermove", (e) => {
      const p = this.pointer;
      if (!p || e.pointerId !== p.id) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.mouse) return;
      const dx = p.x - p.x0;
      const dy = p.y - p.y0;
      const far = Math.hypot(dx, dy);
      if (o.mode() === "stick") {
        this.input.dir = far > DEAD ? main(dx, dy, this.input.dir) : null;
        // палец ушёл далеко — основание тянется за ним
        const max = 46;
        if (far > max) {
          p.x0 = p.x - (dx / far) * max;
          p.y0 = p.y - (dy / far) * max;
        }
        this.showStick();
      } else if (far > SWIPE) {
        // свайп: идёт в эту сторону, пока не свайпнут снова или не коснутся
        this.input.dir = main(dx, dy, null);
        p.x0 = p.x;
        p.y0 = p.y;
        p.moved = true;
      }
    });
    const end = (e: PointerEvent) => {
      const p = this.pointer;
      if (!p || e.pointerId !== p.id) return;
      this.pointer = null;
      o.onStick(null);
      if (p.mouse || o.mode() === "stick" || !p.moved) this.input.dir = this.held[this.held.length - 1] || null;
    };
    on<PointerEvent>(o.el, "pointerup", end);
    on<PointerEvent>(o.el, "pointercancel", end);
    on<Event>(o.el, "contextmenu", (e) => e.preventDefault());
    on<Event>(window, "blur", () => this.reset());
  }

  private showStick() {
    const p = this.pointer!;
    const r = this.o.el.getBoundingClientRect();
    this.o.onStick({ x: p.x0 - r.left, y: p.y0 - r.top, dx: p.x - p.x0, dy: p.y - p.y0 });
  }

  /** каждый кадр: мышь зажата — направление к курсору */
  update() {
    const p = this.pointer;
    if (!p?.mouse) return;
    const c = this.o.toCell(p.x, p.y);
    const h = this.o.hero();
    const dx = c.x - h.x;
    const dy = c.y - h.y;
    const prev = this.input.dir;
    const along = prev === "left" || prev === "right" ? dx : dy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.6) this.input.dir = null;
    // идём по выбранной оси, пока не поравняемся с курсором, потом сворачиваем
    else if (!prev || Math.abs(along) < 0.5 || ((prev === "right" || prev === "down") ? along < 0 : along > 0)) this.input.dir = main(dx, dy, null);
  }

  /** отпустить всё: пауза, возвращение в сад */
  reset() {
    this.held = [];
    this.pointer = null;
    this.input.dir = this.input.tap = null;
    this.o.onStick(null);
  }

  destroy() {
    this.reset();
    this.off.forEach((f) => f());
  }
}
