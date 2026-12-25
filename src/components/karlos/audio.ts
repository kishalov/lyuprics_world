/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — МУЗЫКА И ЗВУКИ
   Без файлов: всё синтезируется в браузере (Web Audio). Ноты —
   src/karlos/music.ts, что когда звучит — src/karlos/sounds.ts.
   Захочется записанной музыки или звуков — достаточно заменить тела
   music() и play().
   ===================================================================== */

import { hz, notes, TRACKS, type Mode, type Track, type Voice } from "@/karlos/music";
import type { Sound } from "@/karlos/sounds";

type Out = AudioNode;

/** Инструменты: рисуют ноты в любом AudioContext (и в офлайн-проверке тоже) */
export class Band {
  readonly music: GainNode;
  readonly sfx: GainNode;
  private tone: BiquadFilterNode;
  private hiss: AudioBuffer | null = null;
  private strings = new Map<number, AudioBuffer>();

  constructor(readonly ac: BaseAudioContext, master: AudioNode) {
    // ограничитель: сколько бы звуков ни совпало, хрипеть не будет
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -10;
    limit.ratio.value = 8;
    limit.attack.value = 0.004;
    limit.release.value = 0.18;
    const out = ac.createGain();
    out.gain.value = 1.7;
    limit.connect(out).connect(master);
    const echo = ac.createDelay(1);
    echo.delayTime.value = 0.29;
    const back = ac.createGain();
    back.gain.value = 0.3;
    const soft = ac.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 2000;
    const wet = ac.createGain();
    wet.gain.value = 0.28;
    wet.connect(echo).connect(soft).connect(back).connect(echo);
    soft.connect(limit);
    this.tone = ac.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 12000;
    this.music = ac.createGain();
    this.music.connect(this.tone).connect(limit);
    this.tone.connect(wet);
    this.sfx = ac.createGain();
    // звуки короткие, поэтому громче музыки
    const lift = ac.createGain();
    lift.gain.value = 1.5;
    this.sfx.connect(lift);
    lift.connect(limit);
    lift.connect(wet);
  }

  /** открыт инвентарь — музыка звучит как из-за двери */
  muffle(on: boolean) {
    this.tone.frequency.setTargetAtTime(on ? 650 : 12000, this.ac.currentTime, 0.12);
  }

  osc(out: Out, type: OscillatorType, f: number, at: number, len: number, gain: number, o: { to?: number; attack?: number; hold?: boolean; cut?: number; vibrato?: number } = {}) {
    const ac = this.ac;
    const osc = ac.createOscillator();
    const v = ac.createGain();
    const attack = Math.min(o.attack ?? 0.006, len * 0.5);
    osc.type = type;
    osc.frequency.setValueAtTime(f, at);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + len);
    v.gain.value = 0; // иначе один отсчёт до начала прозвучит в полную силу — щелчок
    v.gain.setValueAtTime(0.0001, at);
    v.gain.exponentialRampToValueAtTime(gain, at + attack);
    if (o.hold) v.gain.setValueAtTime(gain, at + Math.max(attack, len - 0.07));
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    if (o.vibrato) {
      const lfo = ac.createOscillator();
      const d = ac.createGain();
      lfo.frequency.value = 5.2;
      d.gain.setValueAtTime(0, at);
      d.gain.linearRampToValueAtTime(o.vibrato * f, at + Math.min(0.35, len));
      lfo.connect(d).connect(osc.frequency);
      lfo.start(at);
      lfo.stop(at + len + 0.02);
    }
    let last: AudioNode = osc;
    if (o.cut) {
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = o.cut;
      last = osc.connect(lp);
    }
    last.connect(v).connect(out);
    osc.start(at);
    osc.stop(at + len + 0.02);
  }

  noise(out: Out, at: number, len: number, f: number, gain: number, o: { q?: number; to?: number; type?: BiquadFilterType; attack?: number } = {}) {
    const ac = this.ac;
    if (!this.hiss) {
      this.hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = this.hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ac.createBufferSource();
    src.buffer = this.hiss;
    src.loop = true;
    const flt = ac.createBiquadFilter();
    flt.type = o.type || "bandpass";
    flt.Q.value = o.q ?? 0.8;
    flt.frequency.setValueAtTime(f, at);
    if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, at + len);
    const v = ac.createGain();
    v.gain.value = 0;
    v.gain.setValueAtTime(0.0001, at);
    v.gain.exponentialRampToValueAtTime(gain, at + (o.attack ?? 0.004));
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(flt).connect(v).connect(out);
    src.start(at, Math.random() * 0.9);
    src.stop(at + len + 0.02);
  }

  /** щипок струны (Карплус — Стронг): шум, который сам себя сглаживает */
  pluck(out: Out, f: number, at: number, gain: number) {
    const ac = this.ac;
    const n = Math.round(ac.sampleRate / f - 0.5);
    let buf = this.strings.get(n);
    if (!buf) {
      const len = Math.round(ac.sampleRate * 1.3);
      buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < n; i++) d[i] = prev = prev * 0.74 + (Math.random() * 2 - 1) * 0.26;
      // края периода сводим к нулю, иначе струна щёлкает
      const mean = d.slice(0, n).reduce((a, x) => a + x, 0) / n;
      for (let i = 0; i < n; i++) d[i] = (d[i] - mean) * Math.min(1, i / 6, (n - i) / 6);
      for (let i = n; i < len; i++) d[i] = 0.4975 * (d[i - n] + (i > n ? d[i - n - 1] : 0));
      let peak = 0;
      for (const x of d) peak = Math.max(peak, Math.abs(x));
      for (let i = 0; i < len; i++) d[i] = (d[i] / peak) * Math.min(1, (len - i) / 4000);
      this.strings.set(n, buf);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (f * (n + 0.5)) / ac.sampleRate;
    const v = ac.createGain();
    v.gain.value = 0;
    v.gain.setValueAtTime(0, at);
    v.gain.linearRampToValueAtTime(gain, at + 0.004);
    src.connect(v).connect(out);
    src.start(at);
  }

  /** колокольчик: основной тон и негармоничный призвук */
  bell(out: Out, f: number, at: number, len: number, gain: number, ratio = 2.76) {
    this.osc(out, "sine", f, at, len, gain, { attack: 0.003 });
    this.osc(out, "sine", f * ratio, at, len * 0.4, gain * 0.3, { attack: 0.003 });
  }

  private lead(v: Voice, out: Out, f: number, at: number, len: number) {
    if (v === "flute") {
      this.osc(out, "triangle", f, at, len, 0.115, { attack: 0.04, hold: true, vibrato: 0.006 });
      this.osc(out, "sine", f * 2, at, len, 0.02, { attack: 0.05, hold: true });
      this.noise(out, at, Math.min(0.09, len), f * 2, 0.025, { attack: 0.02 });
    } else if (v === "reed") {
      this.osc(out, "square", f, at, len * 0.92, 0.05, { attack: 0.01, hold: true, cut: 2300 });
      this.osc(out, "sawtooth", f * 1.004, at, len * 0.92, 0.04, { attack: 0.01, hold: true, cut: 2600 });
    } else if (v === "glass") this.bell(out, f, at, Math.max(1.6, len), 0.075, 3.01);
    else {
      this.bell(out, f, at, 1.5, 0.12, 4.2);
      this.bell(out, f * 2, at, 0.8, 0.03, 3);
    }
  }

  /** один такт; возвращает его длину */
  bar(out: Out, mode: Mode, index: number, at: number): number {
    const t: Track = TRACKS[mode];
    const e = 30 / t.bpm;
    // какая часть формы звучит
    const total = t.form.reduce((n, x) => n + t.parts[x[0]].length, 0);
    let i = index % total;
    let name = t.form[0];
    for (const x of t.form) {
      name = x;
      if (i < t.parts[x[0]].length) break;
      i -= t.parts[x[0]].length;
    }
    const b = t.parts[name[0]][i];
    const when = (k: number) => at + (k + (k % 2 ? t.swing : 0)) * e;
    const ch = b.chord.map(hz);
    const bass = hz(b.bass);
    if (!name.endsWith("*")) for (const x of notes(b.tune)) this.lead(t.lead, out, hz(x.note), when(x.at), x.len * e);

    if (mode === "road") {
      [0, 2, 1, 3, 2, 1, 3, 2].forEach((k, j) => this.pluck(out, ch[k], when(j), j % 4 ? 0.085 : 0.12));
      this.osc(out, "triangle", bass, at, e * 3.4, 0.17, { cut: 700 });
      this.osc(out, "triangle", bass * 1.5, when(4), e * 3, 0.12, { cut: 700 });
      for (let j = 0; j < 8; j++) this.noise(out, when(j), 0.05, 7000, j % 2 ? 0.022 : 0.012, { type: "highpass" });
      for (const j of [2, 6]) this.osc(out, "sine", 880, when(j), 0.06, 0.05, { to: 640 });
    } else if (mode === "fight") {
      [1, 0, 1, 2, 0, 1, 1.5, 2].forEach((m, j) => m && this.osc(out, "sawtooth", bass * m, when(j), e * 0.8, 0.13, { cut: 520 }));
      for (const j of [2, 5]) for (const f of ch.slice(1)) this.osc(out, "square", f, when(j), 0.12, 0.018, { cut: 1700 });
      for (const j of i % 4 === 3 ? [0, 3, 4, 6, 7] : [0, 3, 4]) this.osc(out, "sine", 135, when(j), 0.17, 0.34, { to: 45, attack: 0.002 });
      for (const j of i % 8 === 7 ? [2, 5, 6, 7] : [2, 6]) this.noise(out, when(j), 0.13, 1900, 0.17, { q: 0.5 });
      for (let j = 0; j < 8; j++) this.noise(out, when(j), 0.035, 8500, j % 2 ? 0.02 : 0.034, { type: "highpass" });
    } else if (mode === "anomaly") {
      [0, 1, 2, 3, 2, 1, 3, 2].forEach((k, j) => this.bell(out, ch[k], when(j), 0.9, j % 4 ? 0.022 : 0.034, 3.01));
      this.osc(out, "sine", bass, at, e * 8.4, 0.12, { attack: 0.5, hold: true });
      this.osc(out, "triangle", bass * 2.01, at, e * 8.4, 0.03, { attack: 0.9, hold: true, cut: 500 });
      this.noise(out, at, e * 8, 400, 0.012, { to: 1500, attack: e * 4 });
      for (const j of [0, 4]) this.osc(out, "sine", 70, when(j), 0.25, 0.13, { to: 45 });
    } else {
      [0, 2, 3, 1, 2, 3].forEach((k, j) => this.pluck(out, ch[k], when(j), j ? 0.05 : 0.08));
      this.osc(out, "sine", bass, at, e * 5.8, 0.12, { attack: 0.08 });
      for (const f of ch.slice(1)) this.osc(out, "triangle", f / 2, at, e * 6.2, 0.018, { attack: 0.4, hold: true, cut: 600 });
    }
    return t.beats * e;
  }

  /* ---------- звуки ---------- */
  play(s: Sound, t: number) {
    const o = this.sfx;
    const n = (name: string, at: number, len: number, g: number, type: OscillatorType = "triangle") => this.osc(o, type, hz(name), t + at, len, g);
    const run = (names: string, gap: number, len: number, g: number) => names.split(" ").forEach((x, i) => this.bell(o, hz(x), t + i * gap, len, g));
    switch (s) {
      case "swipe": return this.noise(o, t, 0.2, 700, 0.16, { to: 2800, attack: 0.05 });
      case "deal": this.noise(o, t, 0.07, 3200, 0.13, { q: 1.2 }); return this.osc(o, "sine", 210, t + 0.015, 0.06, 0.1, { to: 130 });
      case "nope": n("E3", 0, 0.12, 0.17); return n("Eb3", 0.13, 0.2, 0.17);
      case "steps": for (let i = 0; i < 4; i++) { this.noise(o, t + i * 0.19, 0.09, i % 2 ? 620 : 480, 0.2, { q: 0.9 }); this.osc(o, "sine", 100, t + i * 0.19, 0.07, 0.11, { to: 60 }); } return;
      case "hello": n("D5", 0.1, 0.09, 0.075); return n("G5", 0.19, 0.16, 0.075);
      case "enemy": this.osc(o, "sawtooth", 98, t + 0.08, 0.65, 0.16, { to: 62, cut: 420, attack: 0.07, vibrato: 0.06 }); return this.osc(o, "sawtooth", 104, t + 0.08, 0.6, 0.1, { to: 58, cut: 380, attack: 0.07 });
      case "anomaly": ["D5", "F#5", "G5", "B5", "D6"].forEach((x, i) => this.bell(o, hz(x), t + 0.06 + i * 0.07, 0.9, 0.05, 3.01)); return;
      case "coins": for (const [x, at] of [["B5", 0], ["E6", 0.08]] as const) this.osc(o, "square", hz(x), t + at, at ? 0.34 : 0.1, 0.05, { cut: 5200 }); return;
      case "pay": for (const [x, at] of [["E6", 0], ["B5", 0.08]] as const) this.osc(o, "square", hz(x), t + at, at ? 0.22 : 0.09, 0.034, { cut: 4200 }); return;
      case "heal": return run("G4 B4 D5 G5", 0.075, 0.6, 0.095);
      case "rest": n("G4", 0, 0.3, 0.1, "sine"); return n("D5", 0.13, 0.5, 0.1, "sine");
      case "tired": return this.osc(o, "sine", 330, t, 0.35, 0.09, { to: 190 });
      case "hurt": this.osc(o, "triangle", 260, t, 0.26, 0.26, { to: 85 }); return this.noise(o, t, 0.1, 900, 0.16);
      case "item": return run("G5 B5 D6 G6", 0.085, 0.9, 0.095);
      case "twin": run("G5 B5 D6 G6", 0.075, 0.9, 0.09); return ["C6", "E6", "G6", "B5", "D6", "G6"].forEach((x, i) => this.bell(o, hz(x), t + 0.42 + i * 0.075, 1, 0.075));
      case "weapon": this.noise(o, t, 0.4, 3400, 0.13, { to: 7600, q: 3, attack: 0.02 }); return [1, 2.76, 5.4].forEach((k) => this.osc(o, "sine", 620 * k, t + 0.12, 0.9 / k + 0.2, 0.075 / k));
      case "detector": ["D5", "D5", "G5"].forEach((x, i) => this.osc(o, "square", hz(x), t + i * 0.13, i === 2 ? 0.3 : 0.08, 0.06, { cut: 2600 })); return;
      case "quest": this.noise(o, t, 0.16, 2200, 0.07); n("B4", 0.08, 0.16, 0.1); return n("E5", 0.22, 0.35, 0.1);
      case "burst": this.osc(o, "sine", 190, t, 0.6, 0.42, { to: 34, attack: 0.002 }); this.noise(o, t, 0.6, 2400, 0.36, { to: 180, q: 0.4 }); return this.bell(o, 1200, t + 0.02, 0.7, 0.05, 1.41);
      case "hit-cut": this.noise(o, t, 0.13, 2600, 0.3, { to: 6200, q: 1.4 }); return this.osc(o, "triangle", 210, t + 0.05, 0.12, 0.24, { to: 90 });
      case "hit-pierce": this.noise(o, t, 0.06, 5200, 0.26, { q: 1.6 }); return this.osc(o, "triangle", 420, t + 0.02, 0.1, 0.26, { to: 120 });
      case "hit-heavy": this.osc(o, "sine", 150, t, 0.3, 0.5, { to: 42, attack: 0.002 }); return this.noise(o, t, 0.12, 700, 0.3, { q: 0.5 });
      case "crit": return run("E5 B5 E6", 0.05, 0.5, 0.1);
      case "miss": return this.noise(o, t, 0.22, 900, 0.15, { to: 420, attack: 0.05 });
      case "struck": this.osc(o, "square", 170, t, 0.2, 0.16, { to: 60, cut: 900 }); return this.noise(o, t, 0.13, 1100, 0.27, { q: 0.5 });
      case "win": [["G4", 0], ["B4", 0.1], ["D5", 0.2], ["G5", 0.32], ["D5", 0.32], ["B4", 0.32]].forEach(([x, at]) => this.osc(o, "sawtooth", hz(x as string), t + (at as number), (at as number) > 0.3 ? 0.65 : 0.1, 0.055, { cut: 2400, hold: true })); return;
      case "death": ["E5", "D5", "B4", "G4", "E4"].forEach((x, i) => this.osc(o, "triangle", hz(x), t + i * 0.17, i === 4 ? 1.1 : 0.22, 0.14, { vibrato: i === 4 ? 0.012 : 0 })); return;
      case "newlife": return run("D5 G5 B5 D6 G6", 0.09, 0.9, 0.085);
      case "open": this.noise(o, t, 0.14, 1300, 0.12, { to: 2600, q: 2 }); return this.osc(o, "sine", 300, t + 0.07, 0.08, 0.08, { to: 420 });
      case "close": this.noise(o, t, 0.12, 2400, 0.1, { to: 1100, q: 2 }); return this.osc(o, "sine", 400, t + 0.05, 0.08, 0.08, { to: 260 });
      case "equip": this.osc(o, "triangle", 520, t, 0.05, 0.16, { to: 400 }); return this.osc(o, "triangle", 780, t + 0.06, 0.1, 0.13);
    }
  }

  /** голос детектора; near 0…1 — насколько точка близко к перекрестию */
  ping(detector: string, near: number, t: number) {
    const o = this.sfx;
    const f = hz(near > 0.86 ? "D6" : near > 0.5 ? "G5" : "D5");
    if (detector === "zvonar") this.bell(o, f, t, 0.4, 0.085);
    else if (detector === "chuyka") this.osc(o, "sine", f * 0.75, t, 0.11, 0.12, { to: f * 1.05, attack: 0.02 });
    else if (detector === "veshichkometr") { this.bell(o, f, t, 0.5, 0.06, 3.01); this.bell(o, f * 1.5, t + 0.03, 0.4, 0.028, 3.01); }
    else { this.osc(o, "sine", f, t, 0.08, 0.1, { to: f * 1.06, attack: 0.01 }); this.noise(o, t, 0.06, f * 2, 0.035); }
  }
}

export interface Volume {
  music: number;
  sfx: number;
}
const KEY = "lyupriki:karlos-sound";
export const LOUD: Volume = { music: 0.6, sfx: 0.8 };
export function loadVolume(): Volume {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && typeof v.music === "number" && typeof v.sfx === "number" ? { music: v.music, sfx: v.sfx } : LOUD;
  } catch {
    return LOUD;
  }
}
export function writeVolume(v: Volume) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* приватный режим */
  }
}

export class KarlosAudio {
  private ac: AudioContext | null = null;
  private band: Band | null = null;
  private mode: Mode | null = null;
  private bus: GainNode | null = null;
  private timer = 0;
  private nextBar = 0;
  /** на каком такте остановилась каждая мелодия: после боя дорога продолжается, а не начинается */
  private place: Partial<Record<Mode, number>> = {};
  private vol: Volume = LOUD;
  private nextPing = 0;

  /** браузер разрешает звук только после нажатия — зовём из обработчиков */
  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ac = new AC();
      this.band = new Band(this.ac, this.ac.destination);
      this.set(this.vol);
      const m = this.mode;
      this.mode = null;
      this.music(m);
    }
    if (this.ac.state !== "running" && !document.hidden) void this.ac.resume();
  }

  set(v: Volume) {
    this.vol = v;
    if (!this.ac || !this.band) return;
    this.band.music.gain.setTargetAtTime(v.music * 1.15, this.ac.currentTime, 0.05);
    this.band.sfx.gain.setTargetAtTime(v.sfx, this.ac.currentTime, 0.05);
  }

  sleep() {
    void this.ac?.suspend();
  }
  wake() {
    if (this.ac) void this.ac.resume();
  }
  muffle(on: boolean) {
    this.band?.muffle(on);
  }

  /** сменить мелодию (null — тишина): старая гаснет, новая входит */
  music(mode: Mode | null) {
    if (mode === this.mode) return;
    this.mode = mode;
    const { ac, band } = this;
    if (!ac || !band) return;
    window.clearTimeout(this.timer);
    const old = this.bus;
    this.bus = null;
    if (old) {
      old.gain.setTargetAtTime(0, ac.currentTime, 0.12);
      window.setTimeout(() => old.disconnect(), 1500);
    }
    if (!mode) return;
    const bus = (this.bus = ac.createGain());
    bus.gain.value = TRACKS[mode].gain;
    bus.connect(band.music);
    // бой врывается сразу, конец жизни ждёт, пока отзвучит грустный звук
    this.nextBar = ac.currentTime + { fight: 0.1, anomaly: 0.2, road: 0.55, end: 1.7 }[mode];
    if (mode !== "road") this.place[mode] = 0;
    const tick = () => {
      // после сна вкладки не догоняем пропущенное
      if (this.nextBar < ac.currentTime) this.nextBar = ac.currentTime + 0.1;
      while (this.nextBar < ac.currentTime + 0.9) {
        const n = this.place[mode] || 0;
        this.nextBar += band.bar(bus, mode, n, this.nextBar);
        this.place[mode] = n + 1;
      }
      this.timer = window.setTimeout(tick, 200);
    };
    tick();
  }

  play(list: Sound[]) {
    if (!this.ac || !this.band || document.hidden || !this.vol.sfx) return;
    // звуки одного хода идут друг за другом, а не кашей
    list.forEach((s, i) => this.band!.play(s, this.ac!.currentTime + 0.01 + i * 0.13));
  }

  /** детектор пищит тем чаще, чем ближе точка; зовётся каждый кадр мини-игры */
  signal(detector: string, near: number) {
    if (!this.ac || !this.band || this.ac.state !== "running" || !this.vol.sfx) return;
    const t = this.ac.currentTime;
    if (t < this.nextPing) return;
    this.band.ping(detector, near, t + 0.005);
    this.nextPing = t + 0.72 - 0.56 * near;
  }

  destroy() {
    window.clearTimeout(this.timer);
    void this.ac?.close();
    this.ac = null;
    this.band = null;
    this.bus = null;
  }
}
