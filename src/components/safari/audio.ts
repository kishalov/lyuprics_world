/* =====================================================================
   ЗЕМЛИ ЫШ САФАРИ — МУЗЫКА И ЗВУКИ
   Без файлов: всё синтезируется в браузере (Web Audio).
   Музыка — спокойный эмбиент: мягкие аккорды, низкий бас и редкая
   «калимба» по пентатонике, всё с эхом. Звуки — короткие и тихие,
   в той же тональности, чтобы ложились на музыку.
   Захочется записанной музыки или звуков — достаточно заменить
   тела music() и play().
   ===================================================================== */

import type { SafariEvent } from "@/safari/engine";

/** ноты: номер полутона от до первой октавы → частота */
const hz = (semi: number) => 261.63 * 2 ** (semi / 12);

/** аккорды по кругу (полутона от до): Fmaj7 — Cmaj7/E — Am7 — G6sus. Каждый — 2 такта */
const CHORDS = [
  { bass: -7, notes: [5, 9, 12, 16] },
  { bass: -8, notes: [4, 7, 11, 14] },
  { bass: -3, notes: [0, 4, 7, 9] },
  { bass: -5, notes: [2, 7, 9, 14] },
];
/** пентатоника до мажор для мелодии и звуков (две октавы вверх) */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
const BPM = 68;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;

export class SafariAudio {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfx: GainNode | null = null;
  private wet: GainNode | null = null;
  private ride: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private rainGain: GainNode | null = null;
  private on = true;
  private timer = 0;
  private nextBar = 0;
  private bar = 0;
  private melodyStep = 5;
  private coinStreak = 0;
  private lastCoin = 0;

  /** браузер разрешает звук только после нажатия — зовём из обработчиков клика и клавиш */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ac) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ac = (this.ac = new AC());
      this.master = ac.createGain();
      this.master.gain.value = 0;
      this.master.connect(ac.destination);
      // общее эхо — звуки «висят в воздухе»
      const delay = ac.createDelay(1.5);
      delay.delayTime.value = BEAT * 0.75;
      const fb = ac.createGain();
      fb.gain.value = 0.38;
      const soft = ac.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.value = 1600;
      this.wet = ac.createGain();
      this.wet.gain.value = 0.5;
      this.wet.connect(delay);
      delay.connect(soft).connect(fb).connect(delay);
      fb.connect(this.master);
      // музыка — через фильтр: в замедлении над пропастью звучит глуше
      this.musicFilter = ac.createBiquadFilter();
      this.musicFilter.type = "lowpass";
      this.musicFilter.frequency.value = 9000;
      this.musicBus = ac.createGain();
      this.musicBus.gain.value = 0.55;
      this.musicBus.connect(this.musicFilter).connect(this.master);
      this.musicFilter.connect(this.wet);
      this.sfx = ac.createGain();
      this.sfx.gain.value = 0.9;
      this.sfx.connect(this.master);
      this.sfx.connect(this.wet);
      this.startRide();
      this.startRain();
    }
    void this.ac.resume();
    this.apply();
    this.music();
  }

  set(on: boolean) {
    this.on = on;
    this.apply();
  }

  private apply() {
    if (this.ac && this.master) this.master.gain.setTargetAtTime(this.on ? 1.5 : 0, this.ac.currentTime, 0.1);
  }

  /** пауза и свёрнутая вкладка */
  sleep() {
    void this.ac?.suspend();
  }
  wake() {
    if (this.ac && this.on) void this.ac.resume();
  }

  /** замедление над пропастью: 0 — обычно, 1 — полностью. Музыка глохнет и становится тише */
  slow(k: number) {
    if (!this.ac || !this.musicFilter || !this.musicBus) return;
    const t = this.ac.currentTime;
    this.musicFilter.frequency.setTargetAtTime(9000 - 8400 * k, t, 0.05);
    this.musicBus.gain.setTargetAtTime(0.55 - 0.25 * k, t, 0.05);
  }

  /* ---------- музыка ---------- */

  private music() {
    if (!this.ac || this.timer) return;
    this.nextBar = this.ac.currentTime + 0.3;
    const tick = () => {
      const ac = this.ac;
      if (!ac) return;
      // планируем на секунду вперёд: таймеры в браузере неточные, а звук — точный
      while (this.nextBar < ac.currentTime + 1.2) {
        this.scheduleBar(this.nextBar, this.bar);
        this.nextBar += BAR;
        this.bar++;
      }
      this.timer = window.setTimeout(tick, 250);
    };
    tick();
  }

  private scheduleBar(at: number, bar: number) {
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length];
    const first = bar % 2 === 0;
    // аккорд — раз в два такта, мягко нарастает и тянется
    if (first) {
      for (const [i, n] of chord.notes.entries()) this.pad(hz(n - 12), at + i * 0.04, BAR * 2 + 1.2, 0.022);
      this.pad(hz(chord.bass - 12), at, BAR * 2, 0.05, "sine");
    }
    // калимба: редкие ноты по сетке восьмых, плавно бродят по пентатонике
    for (let k = 0; k < 8; k++) {
      const chance = k === 0 ? 0.55 : k % 2 ? 0.16 : 0.3;
      if (Math.random() > chance) continue;
      this.melodyStep = Math.max(2, Math.min(PENTA.length - 2, this.melodyStep + Math.round((Math.random() - 0.5) * 3.2)));
      this.pluck(hz(PENTA[this.melodyStep]), at + (k * BEAT) / 2 + Math.random() * 0.02, 0.045, this.musicBus!);
    }
    // изредка — тихий колокольчик повыше
    if (Math.random() < 0.25) this.pluck(hz(PENTA[8 + Math.floor(Math.random() * 4)] + 12), at + BEAT * 2, 0.018, this.musicBus!);
  }

  /** тянущийся тон аккорда: медленная атака и плавное затухание, чуть «дышит» */
  private pad(freq: number, at: number, len: number, gain: number, type: OscillatorType = "triangle") {
    const ac = this.ac!;
    for (const det of type === "sine" ? [0] : [-6, 6]) {
      const o = ac.createOscillator();
      const v = ac.createGain();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = det;
      v.gain.setValueAtTime(0, at);
      v.gain.linearRampToValueAtTime(gain, at + 1.6);
      v.gain.setTargetAtTime(0, at + len - 1.2, 0.5);
      o.connect(v).connect(this.musicBus!);
      o.start(at);
      o.stop(at + len + 2);
    }
  }

  /** щипок, как у калимбы: основной тон и тихий обертон, быстро гаснет */
  private pluck(freq: number, at: number, gain: number, out: AudioNode, len = 1.4) {
    const ac = this.ac!;
    for (const [mul, g, l] of [
      [1, gain, len],
      [3.01, gain * 0.18, len * 0.25],
    ]) {
      const o = ac.createOscillator();
      const v = ac.createGain();
      o.type = "sine";
      o.frequency.value = freq * mul;
      v.gain.setValueAtTime(0.0001, at);
      v.gain.exponentialRampToValueAtTime(g, at + 0.008);
      v.gain.exponentialRampToValueAtTime(0.0001, at + l);
      o.connect(v).connect(out);
      o.start(at);
      o.stop(at + l + 0.05);
    }
  }

  /* ---------- звуки ---------- */

  private tone(freq: number, at: number, len: number, gain: number, type: OscillatorType = "sine", slide = 1) {
    const ac = this.ac!;
    const o = ac.createOscillator();
    const v = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, at + len);
    v.gain.setValueAtTime(0.0001, at);
    v.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(v).connect(this.sfx!);
    o.start(at);
    o.stop(at + len + 0.05);
  }

  /** шорох: шум через полосовой фильтр, частота может скользить */
  private hiss(at: number, len: number, from: number, to: number, gain: number, q = 0.8) {
    const ac = this.ac!;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + len);
    const v = ac.createGain();
    v.gain.setValueAtTime(0.0001, at);
    v.gain.exponentialRampToValueAtTime(gain, at + len * 0.3);
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(f).connect(v).connect(this.sfx!);
    src.start(at, Math.random());
    src.stop(at + len + 0.05);
  }

  private buf: AudioBuffer | null = null;
  private noiseBuffer() {
    if (this.buf) return this.buf;
    const ac = this.ac!;
    const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return (this.buf = b);
  }

  /** шелест доски по траве: громче на скорости, в воздухе стихает; на мёде — глуше, на сиропе — звонче */
  private startRide() {
    const ac = this.ac!;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.6;
    filter.frequency.value = 900;
    const gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master!);
    src.start();
    this.ride = { gain, filter };
  }

  /** шум дождя: мягкий «шшш» — тихо и глухо, чтобы не мешал музыке */
  private startRain() {
    const ac = this.ac!;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const lo = ac.createBiquadFilter();
    lo.type = "lowpass";
    lo.frequency.value = 2400;
    const hi = ac.createBiquadFilter();
    hi.type = "highpass";
    hi.frequency.value = 350;
    this.rainGain = ac.createGain();
    this.rainGain.gain.value = 0;
    src.connect(lo).connect(hi).connect(this.rainGain).connect(this.master!);
    src.start();
  }

  /** каждый кадр: сколько сейчас дождя (0…1) */
  rain(level: number) {
    if (!this.ac || !this.rainGain) return;
    this.rainGain.gain.setTargetAtTime(0.07 * level, this.ac.currentTime, 0.3);
  }

  /** каждый кадр: как сейчас шуршит доска */
  rideUpdate(speed: number, grounded: boolean, surface: "grass" | "honey" | "syrup", playing: boolean) {
    if (!this.ac || !this.ride) return;
    const t = this.ac.currentTime;
    const k = playing && grounded ? Math.min(1, speed / 900) : 0;
    this.ride.gain.gain.setTargetAtTime(0.035 * k * (surface === "honey" ? 1.6 : 1), t, 0.06);
    this.ride.filter.frequency.setTargetAtTime(surface === "honey" ? 260 : surface === "syrup" ? 2400 : 700 + 600 * k, t, 0.08);
  }

  /** звук на событие игры */
  event(e: SafariEvent) {
    if (!this.ac || !this.on || this.ac.state !== "running") return;
    const t = this.ac.currentTime;
    const P = (i: number) => hz(PENTA[Math.max(0, Math.min(PENTA.length - 1, i))]);
    switch (e.t) {
      case "jump":
        this.hiss(t, 0.22, 500, 1700, 0.06);
        this.tone(hz(7), t, 0.16, 0.035, "sine", 1.5);
        break;
      case "ramp":
        this.hiss(t, 0.45, 400, 2200, 0.08);
        break;
      case "land":
        this.tone(110, t, 0.14, 0.09, "sine", 0.5);
        this.hiss(t, 0.12, 900, 400, 0.04);
        if (e.flips) for (let i = 0; i < Math.min(5, e.flips + 2); i++) this.pluck(P(5 + i * 2), t + 0.04 + i * 0.07, 0.07, this.sfx!, 0.9);
        if (e.perfect) {
          this.pluck(hz(28), t + 0.05, 0.04, this.sfx!, 0.7);
          this.pluck(hz(31), t + 0.12, 0.035, this.sfx!, 0.7);
        }
        break;
      case "coin": {
        // монетки подряд звенят всё выше по пентатонике
        this.coinStreak = t - this.lastCoin < 0.6 ? this.coinStreak + 1 : 0;
        this.lastCoin = t;
        this.pluck(P(6 + (this.coinStreak % 7)), t, 0.05, this.sfx!, 0.5);
        break;
      }
      case "bounce":
        this.tone(220, t, 0.28, 0.06, "sine", 2);
        this.pluck(P(7 + Math.min(4, e.combo)), t + 0.03, 0.05, this.sfx!, 0.6);
        break;
      case "rock":
        this.pluck(P(4), t, 0.03, this.sfx!, 0.4);
        break;
      case "smash":
        this.hiss(t, 0.3, 1400, 300, 0.12, 0.5);
        this.tone(160, t, 0.18, 0.06, "triangle", 0.6);
        break;
      case "knock":
        this.tone(140, t, 0.25, 0.12, "sine", 0.45);
        this.tone(hz(4), t + 0.05, 0.45, 0.04, "triangle", 0.7);
        break;
      case "tap":
        this.tone(hz(12 + Math.max(0, 8 - e.left)), t, 0.06, 0.03, "triangle");
        break;
      case "getup":
        this.pluck(P(5), t, 0.06, this.sfx!, 0.5);
        this.pluck(P(8), t + 0.09, 0.06, this.sfx!, 0.7);
        break;
      case "tumble":
        this.tone(160, t, 0.2, 0.06, "sine", 0.6);
        break;
      case "sticky":
        this.tone(150, t, 0.3, 0.08, "sine", 0.6);
        break;
      case "honey":
        // упругий «бульк» вверх
        this.tone(170, t, 0.35, 0.1, "sine", 3.2);
        this.pluck(P(7 + Math.min(4, e.combo)), t + 0.08, 0.05, this.sfx!, 0.7);
        break;
      case "syrup":
        this.tone(hz(7), t, 0.5, 0.04, "triangle", 2.5);
        this.hiss(t, 0.5, 2000, 5000, 0.03);
        break;
      case "pickup":
        (e.kind === "magnet" ? [0, 4, 7, 12] : e.kind === "feather" ? [12, 9, 14, 19] : [-5, 0, 4, 7]).forEach((n, i) =>
          this.pluck(hz(n + 7), t + i * (e.kind === "totem" ? 0.1 : 0.06), 0.06, this.sfx!, e.kind === "totem" ? 1.4 : 0.8),
        );
        if (e.kind === "feather") this.hiss(t, 0.7, 3000, 1200, 0.03);
        break;
      case "power":
        [0, 4, 7, 11, 14].forEach((n, i) => this.pluck(hz(n + 12), t + i * 0.05, 0.05, this.sfx!, 1.1));
        break;
      case "totem":
        // тотем вернул: глубокий колокол и подъём
        this.tone(hz(-5), t, 1.2, 0.07, "sine", 1);
        [0, 7, 12, 16].forEach((n, i) => this.pluck(hz(n + 7), t + 0.08 + i * 0.08, 0.05, this.sfx!, 1));
        break;
      case "shield":
        this.tone(hz(12), t, 0.5, 0.05, "sine", 0.8);
        this.pluck(hz(19), t + 0.1, 0.05, this.sfx!, 0.8);
        break;
      case "plunge":
        // долгий свист вниз — герой улетает в пропасть
        this.tone(900, t, 1.1, 0.05, "sine", 0.2);
        this.hiss(t, 1.1, 1400, 300, 0.05);
        break;
      case "chasm":
        if (e.saved) {
          this.pluck(P(5), t, 0.05, this.sfx!, 0.6);
          this.pluck(P(9), t + 0.1, 0.05, this.sfx!, 0.8);
        }
        break;
      case "caught":
        this.hiss(t, 1.4, 600, 200, 0.14, 0.4);
        this.tone(hz(-3), t, 1.4, 0.05, "triangle", 0.8);
        break;
    }
  }

  destroy() {
    window.clearTimeout(this.timer);
    this.timer = 0;
    void this.ac?.close();
    this.ac = null;
  }
}
