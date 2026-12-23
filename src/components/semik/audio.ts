/* =====================================================================
   СЕМИК И ЖИВОЙ САД — ЗВУК
   Без файлов: тихая музыка и звуки синтезируются в браузере (Web Audio).
   Захочется записанных звуков — достаточно заменить тело play().
   ===================================================================== */

import type { Biome } from "@/semik/config/biomes";

export type Sound = "sprout" | "bloom" | "tame" | "wilt" | "wet" | "gust" | "rain" | "win" | "play";

export class AudioManager {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private air: GainNode | null = null;
  private bed: { stop: () => void } | null = null;
  private biome: Biome | null = null;
  private timer = 0;
  private on = true;
  private volume = 0.6;

  /** браузер разрешает звук только после нажатия — зовём из обработчика клика */
  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ac = (this.ac = new AC());
      this.master = ac.createGain();
      this.master.gain.value = 0;
      this.master.connect(ac.destination);
      // лёгкое эхо, чтобы звуки «висели в воздухе»
      const echo = ac.createDelay(1);
      echo.delayTime.value = 0.34;
      const fb = ac.createGain();
      fb.gain.value = 0.32;
      const soft = ac.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.value = 1800;
      this.air = ac.createGain();
      this.air.connect(this.master);
      this.air.connect(echo);
      echo.connect(soft).connect(fb).connect(echo);
      fb.connect(this.master);
    }
    void this.ac.resume();
    this.apply();
  }

  set(on: boolean, volume: number) {
    this.on = on;
    this.volume = volume;
    this.apply();
  }

  private apply() {
    if (this.ac && this.master) this.master.gain.setTargetAtTime(this.on ? this.volume : 0, this.ac.currentTime, 0.08);
  }

  /** пауза и свёрнутая вкладка */
  sleep() {
    void this.ac?.suspend();
  }

  private note(freq: number, at: number, len: number, gain: number, type: OscillatorType = "sine", slide = 1) {
    const ac = this.ac!;
    const o = ac.createOscillator();
    const v = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, at + len);
    v.gain.setValueAtTime(0.0001, at);
    v.gain.exponentialRampToValueAtTime(gain, at + 0.015);
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(v).connect(this.air!);
    o.start(at);
    o.stop(at + len + 0.05);
  }

  private noise(at: number, len: number, freq: number, gain: number) {
    const ac = this.ac!;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = 0.7;
    const v = ac.createGain();
    v.gain.setValueAtTime(0.0001, at);
    v.gain.exponentialRampToValueAtTime(gain, at + len * 0.35);
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(f).connect(v).connect(this.master!);
    src.start(at);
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

  /** ступень лада биома → частота */
  private tone(step: number) {
    const { root, scale } = this.biome!.tone;
    const n = scale.length;
    return root * 2 ** (Math.floor(step / n) + scale[((step % n) + n) % n] / 12);
  }

  play(sound: Sound, n = 0) {
    if (!this.ac || !this.on || !this.biome || this.ac.state !== "running") return;
    const t = this.ac.currentTime;
    if (sound === "sprout") this.note(this.tone(5 + (n % 8)), t, 0.22, 0.07, "triangle");
    else if (sound === "bloom") for (let i = 0; i < Math.min(8, 3 + n / 14); i++) this.note(this.tone(4 + i), t + i * 0.085, 0.7, 0.11);
    else if (sound === "tame") [7, 9, 11, 14].forEach((k, i) => this.note(this.tone(k), t + 0.25 + i * 0.1, 0.6, 0.1, "triangle"));
    else if (sound === "wilt") this.note(this.tone(4), t, 0.5, 0.1, "sine", 0.55);
    else if (sound === "wet") this.note(900, t, 0.12, 0.05, "sine", 0.5);
    else if (sound === "gust") this.noise(t, 2.6, 520, 0.16);
    else if (sound === "rain") this.noise(t, 4.2, 2600, 0.05);
    else if (sound === "play") this.note(this.tone(10 + ((Math.random() * 4) | 0)), t, 0.35, 0.03, "triangle");
    else if (sound === "win") [0, 2, 4, 5, 7, 9, 10, 12, 15].forEach((k, i) => this.note(this.tone(k + 3), t + 0.4 + i * 0.13, 1.5, 0.11));
  }

  /** фоновая атмосфера биома: тихий аккорд, шум ветра или дождя и редкие колокольчики */
  ambience(b: Biome | null) {
    if (this.biome === b && this.bed) return;
    this.bed?.stop();
    this.bed = null;
    window.clearTimeout(this.timer);
    this.biome = b;
    const ac = this.ac;
    if (!b || !ac) return;
    const v = ac.createGain();
    v.gain.value = 0;
    v.gain.setTargetAtTime(1, ac.currentTime, 1.5);
    v.connect(this.master!);
    const nodes: AudioScheduledSourceNode[] = [];
    for (const [k, det] of [[0, -4], [0, 5], [3, 0]]) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      const lfo = ac.createOscillator();
      const depth = ac.createGain();
      o.frequency.value = this.tone(k) / 2;
      o.detune.value = det;
      g.gain.value = 0.03;
      lfo.frequency.value = 0.07 + k * 0.02;
      depth.gain.value = 0.014;
      lfo.connect(depth).connect(g.gain);
      o.connect(g).connect(v);
      nodes.push(o, lfo);
    }
    if (b.tone.noise) {
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuffer();
      src.loop = true;
      const f = ac.createBiquadFilter();
      f.type = b.tone.noise === "rain" ? "highpass" : "lowpass";
      f.frequency.value = { wind: 420, rain: 3200, night: 260 }[b.tone.noise];
      const g = ac.createGain();
      g.gain.value = { wind: 0.05, rain: 0.012, night: 0.035 }[b.tone.noise];
      src.connect(f).connect(g).connect(v);
      nodes.push(src);
    }
    nodes.forEach((x) => x.start());
    let step = 5;
    const chime = () => {
      if (ac.state === "running" && this.on) {
        step = Math.max(3, Math.min(12, step + Math.round((Math.random() - 0.5) * 5)));
        this.note(this.tone(step), ac.currentTime + 0.05, 2.2, 0.035);
        if (Math.random() < 0.4) this.note(this.tone(step + 2), ac.currentTime + 0.42, 2, 0.025);
      }
      this.timer = window.setTimeout(chime, 1500 + Math.random() * 2600);
    };
    this.timer = window.setTimeout(chime, 1200);
    this.bed = {
      stop: () => {
        v.gain.setTargetAtTime(0, ac.currentTime, 0.4);
        nodes.forEach((x) => x.stop(ac.currentTime + 2));
      },
    };
  }

  destroy() {
    window.clearTimeout(this.timer);
    void this.ac?.close();
    this.ac = null;
  }
}
