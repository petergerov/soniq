// MuScriptor (Kyutai und Mirelo) schreibt aus Audio die Noten mehrerer Instrumente. SONIQ gibt ihm jede Spur des Mixers
// einzeln und sagt, welche Instrumente darin zu suchen sind; hier stehen diese Zuordnung, das Lesen seiner
// Ereignisliste (JSON von audiocpp_cli) und das Aufteilen in MIDI-Spuren.
import type { StemTrack } from "../../../shared/api.ts";
import type { MidiNote, MidiTrack } from "./midi-file.ts";

const GUITARS = ["acoustic_guitar", "clean_electric_guitar", "distorted_electric_guitar"];
const KEYS = ["acoustic_piano", "electric_piano", "organ", "chromatic_percussion"];
const SYNTHS = ["synth_lead", "synth_pad", "synth_strings"];
const STRINGS = ["violin", "viola", "cello", "contrabass", "string_ensemble", "orchestral_harp"];
const BRASS = ["trumpet", "trombone", "tuba", "french_horn", "brass_section"];
const WOODWINDS = ["soprano_and_alto_sax", "tenor_sax", "baritone_sax", "oboe", "english_horn", "bassoon", "clarinet", "flutes"];

/**
 * Welche Instrumente MuScriptor in einer Spur suchen soll; null = die Spur kommt nicht ins MIDI (Effekte).
 * „other“ (Rest von Demucs) bekommt alles außer Schlagzeug, Bass und Stimme: die liegen in eigenen Spuren.
 */
export const STEM_INSTRUMENTS: Record<StemTrack, string[] | null> = {
  drums: ["drums"],
  percussion: ["drums"],
  bass: ["electric_bass", "acoustic_bass"],
  guitar: GUITARS,
  keyboard: KEYS,
  synth: SYNTHS,
  strings: STRINGS,
  brass: BRASS,
  woodwinds: WOODWINDS,
  fx: null,
  vocals: ["voice"],
  backing_vocals: ["voice"],
  other: [...GUITARS, ...KEYS, ...SYNTHS, ...STRINGS, ...BRASS, ...WOODWINDS, "orchestra_hit", "timpani"],
};

/** Instrumente, die MuScriptor in dieser Spur sucht; null = nicht ins MIDI (Effekte, unbekannte Spuren) */
export function instrumentsFor(track: string): string[] | null {
  return (STEM_INSTRUMENTS as Record<string, string[] | null>)[track] ?? null;
}

/** General-MIDI-Programm (0-basiert) je MuScriptor-Instrument */
const GM_PROGRAM: Record<string, number> = {
  acoustic_piano: 0, electric_piano: 4, chromatic_percussion: 11, organ: 16,
  acoustic_guitar: 25, clean_electric_guitar: 27, distorted_electric_guitar: 30,
  acoustic_bass: 32, electric_bass: 33,
  violin: 40, viola: 41, cello: 42, contrabass: 43, orchestral_harp: 46, timpani: 47,
  string_ensemble: 48, synth_strings: 50, voice: 53, orchestra_hit: 55,
  trumpet: 56, trombone: 57, tuba: 58, french_horn: 60, brass_section: 61,
  soprano_and_alto_sax: 65, tenor_sax: 66, baritone_sax: 67, oboe: 68, english_horn: 69, bassoon: 70, clarinet: 71,
  flutes: 73, synth_lead: 80, synth_pad: 88,
};

/** Lesbare Namen der Instrumente für Spurnamen, wenn eine Spur mehrere enthält */
const INSTRUMENT_LABEL: Record<string, string> = {
  acoustic_piano: "piano", chromatic_percussion: "mallets", clean_electric_guitar: "clean guitar",
  distorted_electric_guitar: "distorted guitar", soprano_and_alto_sax: "alto sax", flutes: "flute",
};

export interface TranscribedNote extends MidiNote {
  instrument: string;
}

/**
 * Tonumfang, außerhalb dessen eine Note nicht vom Instrument stammen kann (MIDI-Tonhöhen). Weil MuScriptor in der
 * Bass-Spur nur Bass suchen darf, schreibt es auch Übersprechen anderer Instrumente als (sehr hohen) Bass.
 */
const PLAYABLE: Record<string, [number, number]> = {
  electric_bass: [23, 67], acoustic_bass: [23, 67], contrabass: [23, 67], voice: [36, 86],
};

/**
 * Ereignisliste von MuScriptor: {type:"start", index, pitch, start_time, instrument} und
 * {type:"end", start_event_index, end_time}. Noten ohne Ende bekommen eine Viertelsekunde. Noten der Länge 0 sind
 * Reste einer Schleife (gierig dekodiert wiederholt es dann dieselbe Note hundertfach) und fallen weg.
 */
export function parseMuscriptorEvents(json: unknown): TranscribedNote[] {
  if (!Array.isArray(json)) throw new Error("MuScriptor lieferte keine Ereignisliste");
  const ends = new Map<number, number>();
  for (const e of json as Record<string, unknown>[]) {
    if (e.type === "end" && typeof e.start_event_index === "number" && typeof e.end_time === "number") ends.set(e.start_event_index, e.end_time);
  }
  const notes: TranscribedNote[] = [];
  for (const e of json as Record<string, unknown>[]) {
    if (e.type !== "start" || typeof e.pitch !== "number" || typeof e.start_time !== "number") continue;
    const start = e.start_time;
    const end = ends.get(e.index as number);
    if (end !== undefined && end <= start) continue;
    notes.push({ pitch: e.pitch, start, end: end ?? start + 0.25, instrument: String(e.instrument ?? "") });
  }
  return notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/** Zwei Instrumente, die dieselbe Note zugleich spielen (näher als das), gelten als Doppelung. */
const SAME_ONSET_S = 0.04;

/**
 * MuScriptor ordnet dieselbe Note manchmal zwei verwandten Instrumenten zu (E- und Kontrabass). Von solchen Doppelungen
 * bleibt die des Instruments, das in der Spur häufiger vorkommt.
 */
export function dropDoubledNotes(notes: TranscribedNote[]): TranscribedNote[] {
  const count = new Map<string, number>();
  for (const n of notes) count.set(n.instrument, (count.get(n.instrument) ?? 0) + 1);
  const rank = (n: TranscribedNote) => count.get(n.instrument) ?? 0;
  const kept: TranscribedNote[] = [];
  const byPitch = new Map<number, TranscribedNote[]>();
  for (const n of [...notes].sort((a, b) => rank(b) - rank(a))) {
    const same = byPitch.get(n.pitch) ?? [];
    if (same.some((k) => k.instrument !== n.instrument && Math.abs(k.start - n.start) < SAME_ONSET_S)) continue;
    same.push(n);
    byPitch.set(n.pitch, same);
    kept.push(n);
  }
  return kept.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/** Gleiche Note desselben Instruments zum selben Zeitpunkt (näher als das) zählt nur einmal. */
const REPEAT_S = 0.01;

/** Noten, die das Instrument spielen kann, ohne Wiederholungen derselben Note zum selben Zeitpunkt. */
export function playableNotes(notes: readonly TranscribedNote[]): TranscribedNote[] {
  const last = new Map<string, number>();
  return notes.filter((n) => {
    const range = PLAYABLE[n.instrument];
    if (range && (n.pitch < range[0] || n.pitch > range[1])) return false;
    const key = `${n.instrument}:${n.pitch}`;
    const previous = last.get(key);
    last.set(key, n.start);
    return previous === undefined || n.start - previous >= REPEAT_S;
  });
}

/** Verwandte Instrumente, zwischen denen MuScriptor im Mix schwankt; alle übrigen stehen für sich. */
const FAMILIES: readonly string[][] = [STEM_INSTRUMENTS.bass!, GUITARS, KEYS, SYNTHS, STRINGS, BRASS, WOODWINDS];

/**
 * MIDI-Spuren aus dem gemischten Song: eine je erkanntem Instrument, Schlagzeug und Bass zuerst, dann nach Notenzahl.
 * Doppelungen fallen nur innerhalb einer Familie weg: Spielen Klavier und Geige dieselbe Note, ist das im Mix echt
 * (und Tonhöhen des Schlagzeugs sind gar keine Töne).
 */
export function midiTracksOfMix(notes: TranscribedNote[]): MidiTrack[] {
  const groups = new Map<string, TranscribedNote[]>();
  for (const n of playableNotes(notes)) {
    const family = FAMILIES.findIndex((f) => f.includes(n.instrument));
    const key = family < 0 ? n.instrument : `family ${family}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  const tracks = [...groups.values()].flatMap((group) => {
    const instrument = group[0]!.instrument;
    const label = INSTRUMENT_LABEL[instrument] ?? instrument.replace(/_/g, " ");
    const parts = midiTracksOf(label, group);
    // Mehrere Instrumente einer Familie heißen „<erstes> · <Instrument>“: im Mix genügt das Instrument
    return parts.map((p) => ({ ...p, name: p.name.split(" · ").pop()! }));
  });
  const rank = (t: MidiTrack) => (t.drums ? 0 : t.program === 32 || t.program === 33 ? 1 : 2);
  return tracks
    .sort((a, b) => rank(a) - rank(b) || b.notes.length - a.notes.length)
    .map((t) => ({ ...t, name: t.name.charAt(0).toUpperCase() + t.name.slice(1) }));
}

/** MIDI-Spuren einer Mixer-Spur: eine je erkanntem Instrument, benannt nach der Spur (und dem Instrument, wenn mehrere). */
export function midiTracksOf(label: string, notes: TranscribedNote[]): MidiTrack[] {
  const groups = new Map<string, TranscribedNote[]>();
  for (const n of dropDoubledNotes(playableNotes(notes))) groups.set(n.instrument, [...(groups.get(n.instrument) ?? []), n]);
  const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  return ordered.map(([instrument, group]) => ({
    name: ordered.length > 1 ? `${label} · ${INSTRUMENT_LABEL[instrument] ?? instrument.replace(/_/g, " ")}` : label,
    program: GM_PROGRAM[instrument] ?? 0,
    drums: instrument === "drums",
    notes: group.map(({ pitch, start, end }) => ({ pitch, start, end })),
  }));
}
