// Standard-MIDI-Datei (Typ 1) aus Noten in Sekunden: eine Dirigentenspur mit Tempo und Takt, dann je Instrument eine
// Spur mit Name, Programm (General MIDI) und Noten. Das Tempo ist das des Songs, damit die Noten in einer DAW auf dem
// Raster liegen; die Zeiten bleiben trotzdem sekundengenau (Ticks = Sekunden × BPM / 60 × PPQ).

export interface MidiNote {
  pitch: number;
  /** Sekunden ab Songbeginn */
  start: number;
  end: number;
  velocity?: number;
}

export interface MidiTrack {
  name: string;
  /** General-MIDI-Programm 0…127 (bei Schlagzeug ohne Bedeutung) */
  program: number;
  /** Schlagzeug: Kanal 10, Tonhöhen sind GM-Drum-Noten */
  drums: boolean;
  notes: MidiNote[];
}

export interface MidiSong {
  title: string;
  /** Viertel je Minute; ohne Angabe 120 */
  bpm?: number;
  /** Schläge je Takt (z. B. 3 oder 4); ohne Angabe 4 */
  beatsPerBar?: number;
  tracks: MidiTrack[];
}

const PPQ = 480;
const DEFAULT_VELOCITY = 96;
const DRUM_CHANNEL = 9;

export function encodeMidi(song: MidiSong): Uint8Array {
  const bpm = song.bpm && song.bpm >= 20 && song.bpm <= 400 ? song.bpm : 120;
  const beats = song.beatsPerBar && song.beatsPerBar >= 1 && song.beatsPerBar <= 16 ? Math.round(song.beatsPerBar) : 4;
  const ticks = (seconds: number) => Math.max(0, Math.round(seconds * (bpm / 60) * PPQ));
  const usPerQuarter = Math.round(60_000_000 / bpm);

  const conductor = new TrackWriter();
  conductor.meta(0, 0x03, utf8(song.title));
  conductor.meta(0, 0x51, [(usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff]);
  conductor.meta(0, 0x58, [beats, 2, 24, 8]);   // beats/4, 24 MIDI-Clocks je Klick, 8 Zweiunddreißigstel je Viertel

  const chunks = [conductor.finish()];
  let nextChannel = 0;
  for (const track of song.tracks) {
    let channel = DRUM_CHANNEL;
    if (!track.drums) {
      if (nextChannel % 16 === DRUM_CHANNEL) nextChannel++;
      channel = nextChannel % 16;
      nextChannel++;
    }
    const w = new TrackWriter();
    w.meta(0, 0x03, utf8(track.name));
    if (!track.drums) w.event(0, [0xc0 | channel, clamp(track.program, 0, 127)]);
    // Ende vor Anfang bei gleichem Tick, damit eine wiederholte Note nicht von ihrem eigenen Ende abgeschnitten wird
    const events: { tick: number; on: boolean; pitch: number; velocity: number }[] = [];
    for (const n of track.notes) {
      const pitch = clamp(Math.round(n.pitch), 0, 127);
      const on = ticks(n.start);
      const off = Math.max(on + 1, ticks(n.end));
      const velocity = clamp(Math.round(n.velocity ?? DEFAULT_VELOCITY), 1, 127);
      events.push({ tick: on, on: true, pitch, velocity }, { tick: off, on: false, pitch, velocity: 0 });
    }
    events.sort((a, b) => a.tick - b.tick || Number(a.on) - Number(b.on));
    for (const e of events) w.event(e.tick, [(e.on ? 0x90 : 0x80) | channel, e.pitch, e.velocity]);
    chunks.push(w.finish());
  }

  const header = [...ascii("MThd"), ...u32(6), ...u16(1), ...u16(chunks.length), ...u16(PPQ)];
  const size = header.length + chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(size);
  out.set(header, 0);
  let offset = header.length;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/** Schreibt die Ereignisse einer Spur mit Delta-Zeiten (absolute Ticks hinein, aufsteigend). */
class TrackWriter {
  private readonly bytes: number[] = [];
  private last = 0;

  event(tick: number, data: number[]): void {
    this.bytes.push(...varLen(Math.max(0, tick - this.last)), ...data);
    this.last = Math.max(this.last, tick);
  }

  meta(tick: number, type: number, data: number[]): void {
    this.event(tick, [0xff, type, ...varLen(data.length), ...data]);
  }

  finish(): Uint8Array {
    this.meta(this.last, 0x2f, []);
    return Uint8Array.from([...ascii("MTrk"), ...u32(this.bytes.length), ...this.bytes]);
  }
}

function varLen(value: number): number[] {
  let v = Math.floor(value);
  const out = [v & 0x7f];
  while ((v >>= 7) > 0) out.unshift((v & 0x7f) | 0x80);
  return out;
}

const u32 = (v: number) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const u16 = (v: number) => [(v >> 8) & 0xff, v & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const utf8 = (s: string) => [...new TextEncoder().encode(s)];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
