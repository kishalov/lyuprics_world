/* =====================================================================
   1000 ЖИЗНЕЙ КАРЛОСА — НОТЫ
   Музыка записана как данные, играет её src/components/karlos/audio.ts.
   Такт — строка нот восьмыми: «-» тянет предыдущую, «.» — пауза.
   Аккорд — бас и четыре ноты для перебора. Часть (parts) — её такты;
   form — порядок частей по кругу, «*» после имени — без мелодии,
   чтобы музыка успевала отдохнуть от себя.
   ===================================================================== */

export type Mode = "road" | "fight" | "anomaly" | "end";
export type Voice = "flute" | "reed" | "glass" | "box";

export interface Bar {
  bass: string;
  chord: string[];
  tune: string;
}
export interface Track {
  /** четвертей в минуту */
  bpm: number;
  /** восьмых в такте */
  beats: number;
  /** насколько слабая восьмая опаздывает: 0 — ровно */
  swing: number;
  lead: Voice;
  gain: number;
  parts: Record<string, Bar[]>;
  form: string[];
}

const CH: Record<string, [string, string[]]> = {
  G: ["G2", ["G3", "B3", "D4", "G4"]],
  Em: ["E2", ["E3", "B3", "E4", "G4"]],
  C: ["C3", ["C3", "G3", "C4", "E4"]],
  D: ["D3", ["D3", "A3", "D4", "F#4"]],
  Am: ["A2", ["A3", "C4", "E4", "A4"]],
  AmD: ["D3", ["A3", "C4", "D4", "F#4"]],
  B: ["B2", ["B3", "D#4", "F#4", "A4"]],
  Clyd: ["C3", ["G4", "B4", "D5", "F#5"]],
  Ablyd: ["Ab2", ["G4", "C5", "D5", "Eb5"]],
  Bblyd: ["Bb2", ["F4", "A4", "D5", "E5"]],
  Flyd: ["F2", ["G4", "B4", "C5", "E5"]],
};
const part = (...bars: [string, string][]): Bar[] => bars.map(([c, tune]) => ({ bass: CH[c][0], chord: CH[c][1], tune }));

export const TRACKS: Record<Mode, Track> = {
  /** дорога и карточки: неспешная походная песенка */
  road: {
    bpm: 100, beats: 8, swing: 0.16, lead: "flute", gain: 1,
    parts: {
      A: part(
        ["G", "D5 - B4 D5 G5 - D5 -"], ["Em", "E5 - D5 B4 G4 - B4 -"], ["C", "C5 - E5 D5 C5 - G4 -"], ["D", "A4 - F#4 A4 D5 - - ."],
        ["G", "D5 - B4 D5 G5 - A5 -"], ["Em", "B5 - G5 E5 D5 - B4 -"], ["AmD", "C5 - E5 C5 A4 - F#4 -"], ["G", "G4 - - - . . . ."],
      ),
      B: part(
        ["C", "E5 - - D5 E5 - G5 -"], ["G", "D5 - - B4 D5 - - -"], ["Am", "C5 - - B4 C5 - E5 -"], ["Em", "B4 - - - G4 - - ."],
        ["C", "E5 - D5 E5 G5 - E5 -"], ["G", "D5 - B4 D5 G5 - D5 -"], ["Am", "C5 - B4 A4 C5 - E5 -"], ["D", "D5 - - - F#4 - A4 -"],
      ),
    },
    form: ["A*", "A", "B", "A", "B*"],
  },
  /** бой: быстрая потасовка */
  fight: {
    bpm: 146, beats: 8, swing: 0, lead: "reed", gain: 1.45,
    parts: {
      A: part(
        ["Em", "E5 . E5 G5 . F#5 E5 ."], ["Em", "B4 . E5 B4 . G4 B4 ."], ["C", "C5 . C5 E5 . D5 C5 ."], ["D", "A4 . D5 F#5 - - . ."],
        ["Em", "E5 . E5 G5 . A5 B5 ."], ["Em", "B5 . A5 G5 . F#5 E5 ."], ["C", "G5 . E5 C5 . E5 G5 ."], ["B", "F#5 . D#5 B4 - - . ."],
      ),
      B: part(
        ["Am", "A4 . C5 E5 . C5 A4 ."], ["Am", "A5 . G5 E5 . C5 E5 ."], ["Em", "G4 . B4 E5 . B4 G4 ."], ["Em", "E5 - - - . . . ."],
        ["C", "E5 . D5 C5 . D5 E5 ."], ["D", "F#5 . E5 D5 . E5 F#5 ."], ["B", "B5 . A5 F#5 . D#5 F#5 ."], ["B", "B4 - B4 B4 D#5 - F#5 -"],
      ),
    },
    form: ["A", "A", "B", "A*"],
  },
  /** аномалия: зыбкие стеклянные переборы; ноты D и G есть почти в каждом аккорде — на них пищит детектор */
  anomaly: {
    bpm: 84, beats: 8, swing: 0, lead: "glass", gain: 0.8,
    parts: {
      A: part(
        ["Clyd", "G5 - - - F#5 - - -"], ["Clyd", "D5 - - - . . . ."], ["Ablyd", "G5 - - - Eb5 - - -"], ["Ablyd", "D5 - - - . . . ."],
        ["Bblyd", "A5 - - - E5 - - -"], ["Bblyd", "D5 - - - . . . ."], ["Flyd", "G5 - - - E5 - - -"], ["Flyd", "B4 - - - D5 - - -"],
      ),
    },
    form: ["A", "A*"],
  },
  /** конец жизни: дорожная песенка, но на музыкальной шкатулке и в ритме колыбельной */
  end: {
    bpm: 72, beats: 6, swing: 0, lead: "box", gain: 1.35,
    parts: {
      A: part(
        ["Em", "B4 - G4 B4 E5 -"], ["C", "D5 - C5 E5 - -"], ["G", "D5 - B4 D5 G5 -"], ["D", "F#5 - E5 D5 - -"],
        ["Em", "E5 - D5 B4 G4 -"], ["Am", "C5 - B4 A4 - -"], ["D", "F#4 - A4 C5 B4 A4"], ["G", "B4 - - G4 - -"],
      ),
    },
    form: ["A", "A*"],
  },
};

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** «F#4» → частота */
export function hz(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`Не нота: ${name}`);
  const semi = STEP[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 4) * 12;
  return 261.626 * 2 ** (semi / 12);
}

/** мелодия такта: нота, с какой восьмой и сколько тянется */
export function notes(tune: string): { note: string; at: number; len: number }[] {
  const out: { note: string; at: number; len: number }[] = [];
  tune.split(" ").forEach((x, at) => {
    if (x === "-") out[out.length - 1].len++;
    else if (x !== ".") out.push({ note: x, at, len: 1 });
  });
  return out;
}
