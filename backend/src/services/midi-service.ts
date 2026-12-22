// MIDI-Export eines Songs mit Spuren (⋮ › Download › MIDI): MuScriptor schreibt jede hörbare Spur des Mixers einzeln in
// Noten, gesucht werden nur die Instrumente, die zur Spur passen (STEM_INSTRUMENTS). Daraus wird eine MIDI-Datei mit
// einer Spur je Instrument, im Tempo und Takt des Songs. Die Noten jeder Spur werden zwischengespeichert (je Spur-ID
// und Modell), ein zweiter Download und das Wechseln einer Version rechnen nur, was neu ist.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { activeTakes, type SongResultMeta } from "../../../shared/api.ts";
import { AppError } from "../domain/errors.ts";
import { encodeMidi, type MidiTrack } from "../domain/midi-file.ts";
import { instrumentsFor, midiTracksOf, type TranscribedNote } from "../domain/muscriptor.ts";
import { cleanFileName } from "../domain/song.ts";
import type { StemRecord } from "../domain/stem.ts";
import type { Muscriptor } from "../infrastructure/muscriptor.ts";
import type { SongRepository } from "../infrastructure/song-repository.ts";
import type { SongStorage } from "../infrastructure/song-storage.ts";
import type { StemRepository } from "../infrastructure/stem-repository.ts";

export interface MidiServiceDeps {
  songs: SongRepository;
  stems: StemRepository;
  storage: SongStorage;
  muscriptor: Muscriptor;
  /** Ordner für die zwischengespeicherten Noten je Spur */
  cacheDir: string;
}

const TRACK_LABEL: Record<string, string> = { backing_vocals: "Backing vocals", fx: "FX" };

export class MidiService {
  private readonly deps: MidiServiceDeps;
  /** Laufende Exporte je Song: ein zweiter Klick wartet auf denselben */
  private readonly running = new Map<string, Promise<{ data: Uint8Array; downloadName: string }>>();

  constructor(deps: MidiServiceDeps) {
    this.deps = deps;
  }

  available(): boolean {
    return this.deps.muscriptor.available();
  }

  export(songId: string): Promise<{ data: Uint8Array; downloadName: string }> {
    const pending = this.running.get(songId);
    if (pending) return pending;
    const job = this.build(songId).finally(() => this.running.delete(songId));
    this.running.set(songId, job);
    return job;
  }

  private async build(songId: string): Promise<{ data: Uint8Array; downloadName: string }> {
    const song = this.deps.songs.find(songId);
    if (!song) throw new AppError("not_found");
    if (!this.available()) throw new AppError("invalid", "midi_missing");
    const stems = activeTakes<StemRecord>(this.deps.stems.forSong(songId))
      .filter((s) => s.file && instrumentsFor(s.track))
      .sort((a, b) => a.position - b.position);
    if (!stems.length) throw new AppError("invalid", "midi_no_tracks");

    const tracks: MidiTrack[] = [];
    for (const stem of stems) {
      const label = TRACK_LABEL[stem.track] ?? capitalize(stem.track.replaceAll("_", " "));
      tracks.push(...midiTracksOf(label, await this.notesOf(stem)));
    }
    const meta = parseJson<SongResultMeta>(song.result_meta) ?? {};
    const params = parseJson<{ bpm?: number; timesignature?: string }>(song.params) ?? {};
    const title = cleanFileName(song.title || song.caption.slice(0, 40)) || "Song";
    const data = encodeMidi({
      title,
      bpm: Number(meta.bpm || params.bpm) || undefined,
      beatsPerBar: Number.parseInt(String(meta.timesignature || params.timesignature || ""), 10) || undefined,
      tracks: tracks.filter((t) => t.notes.length > 0),
    });
    return { data, downloadName: `${title}.mid` };
  }

  /** Noten einer Spur: aus dem Zwischenspeicher, sonst von MuScriptor (und dann gespeichert). */
  private async notesOf(stem: StemRecord): Promise<TranscribedNote[]> {
    const cache = join(this.deps.cacheDir, `${stem.id}-${this.deps.muscriptor.modelName.replace(/\.gguf$/, "")}.json`);
    try {
      return JSON.parse(await readFile(cache, "utf8")) as TranscribedNote[];
    } catch { /* noch nicht da */ }
    const audio = await this.deps.storage.pathOf(stem.file!);
    const notes = await this.deps.muscriptor.transcribe(audio, instrumentsFor(stem.track) ?? [], new AbortController().signal);
    await mkdir(this.deps.cacheDir, { recursive: true });
    await writeFile(cache, JSON.stringify(notes));
    return notes;
  }
}

function parseJson<T>(text: string | null): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
