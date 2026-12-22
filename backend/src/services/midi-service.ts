// MIDI-Export (⋮ › Download › MIDI), auf zwei Wegen. Aus dem Mix: MuScriptor hört den fertigen Song und ordnet die Noten
// selbst den Instrumenten zu, das geht mit jedem Song. Aus den Spuren: MuScriptor schreibt jede hörbare Spur des Mixers einzeln in
// Noten, gesucht werden nur die Instrumente, die zur Spur passen (STEM_INSTRUMENTS). Daraus wird eine MIDI-Datei mit
// einer Spur je Instrument, im Tempo und Takt des Songs. Die Noten jeder Spur werden zwischengespeichert (je Spur-ID
// und Modell), ein zweiter Download und das Wechseln einer Version rechnen nur, was neu ist.
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { activeTakes, type MidiSource, type SongResultMeta } from "../../../shared/api.ts";
import { AppError } from "../domain/errors.ts";
import { encodeMidi, type MidiTrack } from "../domain/midi-file.ts";
import { instrumentsFor, midiTracksOf, midiTracksOfMix, type TranscribedNote } from "../domain/muscriptor.ts";
import { cleanFileName } from "../domain/song.ts";
import type { StemRecord } from "../domain/stem.ts";
import type { AudioDecoder } from "../infrastructure/audio-decoder.ts";
import type { Muscriptor } from "../infrastructure/muscriptor.ts";
import type { SongRepository } from "../infrastructure/song-repository.ts";
import type { SongStorage } from "../infrastructure/song-storage.ts";
import type { StemRepository } from "../infrastructure/stem-repository.ts";
import { encodeWav } from "../infrastructure/wav.ts";

export interface MidiServiceDeps {
  songs: SongRepository;
  stems: StemRepository;
  storage: SongStorage;
  muscriptor: Muscriptor;
  /** Liest MP3-Songs für den Weg aus dem Mix (MuScriptor nimmt WAV) */
  decoder: AudioDecoder;
  tmpDir: string;
  /** Ordner für die zwischengespeicherten Noten je Spur und Mix */
  cacheDir: string;
}

const TRACK_LABEL: Record<string, string> = { backing_vocals: "Backing vocals", fx: "FX" };

export class MidiService {
  private readonly deps: MidiServiceDeps;
  /** Laufende Exporte je Song und Weg: ein zweiter Klick wartet auf denselben */
  private readonly running = new Map<string, Promise<{ data: Uint8Array; downloadName: string }>>();

  constructor(deps: MidiServiceDeps) {
    this.deps = deps;
  }

  available(): boolean {
    return this.deps.muscriptor.available();
  }

  export(songId: string, source: MidiSource): Promise<{ data: Uint8Array; downloadName: string }> {
    const key = `${songId}:${source}`;
    const pending = this.running.get(key);
    if (pending) return pending;
    const job = this.build(songId, source).finally(() => this.running.delete(key));
    this.running.set(key, job);
    return job;
  }

  private async build(songId: string, source: MidiSource): Promise<{ data: Uint8Array; downloadName: string }> {
    const song = this.deps.songs.find(songId);
    if (!song) throw new AppError("not_found");
    if (!this.available()) throw new AppError("invalid", "midi_missing");
    const tracks = source === "mix" ? await this.mixTracks(song) : await this.stemTracks(songId);
    const meta = parseJson<SongResultMeta>(song.result_meta) ?? {};
    const params = parseJson<{ bpm?: number; timesignature?: string }>(song.params) ?? {};
    const title = cleanFileName(song.title || song.caption.slice(0, 40)) || "Song";
    const data = encodeMidi({
      title,
      bpm: Number(meta.bpm || params.bpm) || undefined,
      beatsPerBar: Number.parseInt(String(meta.timesignature || params.timesignature || ""), 10) || undefined,
      tracks: tracks.filter((t) => t.notes.length > 0),
    });
    return { data, downloadName: source === "mix" ? `${title} (Mix).mid` : `${title}.mid` };
  }

  private async stemTracks(songId: string): Promise<MidiTrack[]> {
    const stems = activeTakes<StemRecord>(this.deps.stems.forSong(songId))
      .filter((s) => s.file && instrumentsFor(s.track))
      .sort((a, b) => a.position - b.position);
    if (!stems.length) throw new AppError("invalid", "midi_no_tracks");

    const tracks: MidiTrack[] = [];
    for (const stem of stems) {
      const label = TRACK_LABEL[stem.track] ?? capitalize(stem.track.replaceAll("_", " "));
      tracks.push(...midiTracksOf(label, await this.notesOf(stem)));
    }
    return tracks;
  }

  private async mixTracks(song: { id: string; file: string | null }): Promise<MidiTrack[]> {
    if (!song.file || !(await this.deps.storage.exists(song.file))) throw new AppError("not_found");
    const file = song.file;
    const path = await this.deps.storage.pathOf(file);
    // Größe und Änderungszeit gehören zum Schlüssel: eine ersetzte Datei wird neu gelesen
    const { size, mtimeMs } = await stat(path);
    const notes = await this.cached(`mix-${song.id}-${size}-${Math.round(mtimeMs)}`, () => this.transcribeSong(file, path));
    return midiTracksOfMix(notes);
  }

  /** Ganzer Song ohne Vorgabe der Instrumente; MP3 vorher als WAV in einen eigenen Ordner. */
  private async transcribeSong(file: string, path: string): Promise<TranscribedNote[]> {
    const { muscriptor, decoder, storage, tmpDir } = this.deps;
    const signal = new AbortController().signal;
    if (extname(file).toLowerCase() === ".wav") return muscriptor.transcribe(path, [], signal);
    await mkdir(tmpDir, { recursive: true });
    const dir = await mkdtemp(join(tmpDir, "midi-mix-"));
    try {
      const wav = join(dir, "song.wav");
      await writeFile(wav, encodeWav(await decoder.decode(file, await storage.read(file), signal)));
      return await muscriptor.transcribe(wav, [], signal);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private async notesOf(stem: StemRecord): Promise<TranscribedNote[]> {
    const audio = await this.deps.storage.pathOf(stem.file!);
    return this.cached(stem.id, () => this.deps.muscriptor.transcribe(audio, instrumentsFor(stem.track) ?? [], new AbortController().signal));
  }

  /** Noten aus dem Zwischenspeicher, sonst von MuScriptor (und dann gespeichert). */
  private async cached(key: string, transcribe: () => Promise<TranscribedNote[]>): Promise<TranscribedNote[]> {
    const cache = join(this.deps.cacheDir, `${key}-${this.deps.muscriptor.modelName.replace(/\.gguf$/, "")}.json`);
    try {
      return JSON.parse(await readFile(cache, "utf8")) as TranscribedNote[];
    } catch { /* noch nicht da */ }
    const notes = await transcribe();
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
