// Ersetzen / Begleiten (newfeatures.md, Feature C):
//   replace    = Keeper herauslösen (Demucs, was es kennt, sonst ACE-Step `extract`), dann Ersatzspuren mit `lego` auf
//                deren Summe
//   accompany  = `lego` nacheinander auf der (schon isolierten) Aufnahme
import { DEMUCS_TRACKS, OTHER_TRACK, type DemucsModel, type SongParams, type SongResultMeta, type StemKind, type StemTrack } from "../../../shared/api.ts";
import type { AudioDecoder } from "../infrastructure/audio-decoder.ts";
import type { DemucsSeparator } from "../infrastructure/demucs-separator.ts";
import type { MusicEngine, ProgressReporter } from "../domain/music-engine.ts";
import { newId } from "../domain/ids.ts";
import { INSTRUMENTAL, nowIso } from "../domain/song.ts";
import { formatElapsed, legoCaption, orderTracks, sourceFileName, stemFileName, VOCAL_TRACKS } from "../domain/stem.ts";
import type { SongStorage } from "../infrastructure/song-storage.ts";
import type { StemRepository } from "../infrastructure/stem-repository.ts";
import { conform, encodeWav, limitPeak, mix, parseWav, type Pcm, type WavDepth } from "../infrastructure/wav.ts";

export interface ReplaceAccompanyDeps {
  stems: StemRepository;
  storage: SongStorage;
  removeStems: (songId: string) => Promise<void>;
  /** Behaltene Spuren mit Demucs herauslösen (schneller und sauberer als ACE-Step extract) */
  demucs?: Pick<DemucsSeparator, "available" | "separate">;
  /** Liest die Aufnahme als PCM für Demucs (WAV, MP3) */
  decoder?: Pick<AudioDecoder, "canDecode" | "decode">;
}

/** Format der Spuren von ACE-Step; die Spuren von Demucs haben die Rate der Aufnahme und werden darauf gebracht */
const ENGINE_RATE = 48000;
const ENGINE_CHANNELS = 2;

/**
 * Welches Demucs-Modell löst die Keeper heraus? Gitarre oder Keyboard gibt es nur bei htdemucs_6s, sonst htdemucs
 * (bessere Trennung). Nichts, wenn Demucs keinen der Keeper kennt oder nicht da ist.
 */
export function demucsFor(keepers: readonly StemTrack[], available: (m: DemucsModel) => boolean): DemucsModel | null {
  const six = keepers.some((t) => t !== OTHER_TRACK && DEMUCS_TRACKS.demucs_6s.includes(t) && !DEMUCS_TRACKS.demucs_ft.includes(t));
  const order: DemucsModel[] = six ? ["demucs_6s"] : ["demucs_ft", "demucs_6s"];
  const model = order.find((m) => available(m));
  return model && keepers.some((t) => t !== OTHER_TRACK && DEMUCS_TRACKS[model].includes(t)) ? model : null;
}

export interface ReplaceAccompanyResult {
  file: string;
  meta: SongResultMeta;
}

export function hasReplace(params: SongParams): params is SongParams & { mode: "replace"; tracks: StemTrack[]; keepers: StemTrack[] } {
  return params.mode === "replace" && !!params.tracks?.length && !!params.keepers?.length;
}

export function hasAccompany(params: SongParams): params is SongParams & { mode: "accompany"; tracks: StemTrack[] } {
  return params.mode === "accompany" && !!params.tracks?.length;
}

export class ReplaceAccompany {
  private readonly deps: ReplaceAccompanyDeps;

  constructor(deps: ReplaceAccompanyDeps) {
    this.deps = deps;
  }

  async run(songId: string, params: SongParams, engine: MusicEngine, depth: WavDepth, progress: ProgressReporter, signal: AbortSignal): Promise<ReplaceAccompanyResult> {
    const sourceName = params.source || sourceFileName(songId);
    const source = await this.deps.storage.read(sourceName);
    const meta: SongResultMeta = {
      bpm: params.bpm || null, keyscale: params.keyscale || null, timesignature: params.timesignature || null,
      duration: params.duration || null, vocal_language: params.vocal_language || null,
      lyrics: params.lyrics || INSTRUMENTAL, caption: params.caption,
    };
    if (hasReplace(params)) return this.replace(songId, params, source, sourceName, meta, engine, depth, progress, signal);
    if (hasAccompany(params)) return this.accompany(songId, params, source, meta, engine, depth, progress, signal);
    throw new Error("replace/accompany: tracks missing");
  }

  private async replace(
    songId: string, params: SongParams & { tracks: StemTrack[]; keepers: StemTrack[] },
    source: Uint8Array, sourceName: string, meta: SongResultMeta,
    engine: MusicEngine, depth: WavDepth, progress: ProgressReporter, signal: AbortSignal,
  ): Promise<ReplaceAccompanyResult> {
    const keepers = orderTracks(params.keepers);
    const replacements = orderTracks(params.tracks);
    const start = performance.now();
    const elapsed = () => formatElapsed(Math.floor((performance.now() - start) / 1000));
    const total = keepers.length + replacements.length;
    await this.deps.removeStems(songId);

    // Demucs für die Keeper, die es kennt (ein Lauf für alle), ACE-Step extract für den Rest
    const { demucs, decoder } = this.deps;
    const model = demucs && decoder?.canDecode(sourceName) ? demucsFor(keepers, (m) => demucs.available(m)) : null;
    const byDemucs = new Set(model ? keepers.filter((t) => t !== OTHER_TRACK && DEMUCS_TRACKS[model].includes(t)) : []);
    const kept: Pcm[] = [];
    if (model && byDemucs.size) {
      progress(`Demucs ${byDemucs.size} Stems · ${elapsed()}`);
      const tick = setInterval(() => progress(`Demucs ${byDemucs.size} Stems · ${elapsed()}`), 2000);
      try {
        const separated = await demucs!.separate(model, await decoder!.decode(sourceName, source, signal), signal);
        for (const [i, track] of keepers.entries()) {
          const pcm = byDemucs.has(track) ? separated.get(track) : undefined;
          if (!pcm) continue;
          kept.push(await this.save(songId, track, "extracted", i, conform(pcm, ENGINE_RATE, ENGINE_CHANNELS), depth));
        }
      } finally {
        clearInterval(tick);
      }
    }
    for (const [i, track] of keepers.entries()) {
      if (byDemucs.has(track)) continue;
      const pcm = await this.one(songId, {
        task: "extract", track, kind: "extracted", position: i, source, sourceName,
        caption: params.caption, lyrics: VOCAL_TRACKS.includes(track) ? meta.lyrics ?? INSTRUMENTAL : INSTRUMENTAL,
        meta, seed: params.seed >= 0 ? params.seed + i : undefined,
        label: `${i + 1}/${total} ${track}`, elapsed, depth, engine, progress, signal,
      });
      kept.push(pcm);
    }

    let backing = kept.length ? limitPeak(mix(kept)) : parseWav(source);
    const added: Pcm[] = [];
    for (const [i, track] of replacements.entries()) {
      const pcm = await this.one(songId, {
        task: "lego", track, kind: "replacement", position: keepers.length + i,
        source: encodeWav(backing, 32), sourceName: "backing.wav",
        caption: legoCaption(track, params.caption),
        lyrics: VOCAL_TRACKS.includes(track) ? meta.lyrics ?? INSTRUMENTAL : INSTRUMENTAL,
        meta, seed: params.seed >= 0 ? params.seed + keepers.length + i : undefined,
        label: `${keepers.length + i + 1}/${total} ${track}`, elapsed, depth, engine, progress, signal,
      });
      added.push(pcm);
      backing = limitPeak(mix([backing, pcm]));
    }

    const file = `${songId}.wav`;
    await this.deps.storage.save(file, encodeWav(limitPeak(mix([...kept, ...added])), depth));
    return { file, meta };
  }

  private async accompany(
    songId: string, params: SongParams & { tracks: StemTrack[] },
    source: Uint8Array, meta: SongResultMeta,
    engine: MusicEngine, depth: WavDepth, progress: ProgressReporter, signal: AbortSignal,
  ): Promise<ReplaceAccompanyResult> {
    const tracks = orderTracks(params.tracks);
    const start = performance.now();
    const elapsed = () => formatElapsed(Math.floor((performance.now() - start) / 1000));
    await this.deps.removeStems(songId);

    let backing: Pcm;
    try {
      backing = parseWav(source);
    } catch {
      throw new Error("Begleitung braucht WAV (die Oberfläche wandelt vor dem Upload um)");
    }
    // Die Aufnahme hat oft 44,1 kHz (der Browser behält die Rate) oder ist mono, die Spuren der Engine 48 kHz stereo:
    // gemischt wird erst, wenn alles gleich ist (mix verlangt das)
    let format: { rate: number; channels: number } | undefined;

    const added: Pcm[] = [backing];
    for (const [i, track] of tracks.entries()) {
      const pcm = await this.one(songId, {
        task: "lego", track, kind: "accompaniment", position: i,
        source: encodeWav(limitPeak(i === 0 ? backing : mix(added)), 32), sourceName: "backing.wav",
        caption: legoCaption(track, params.caption),
        lyrics: VOCAL_TRACKS.includes(track) ? meta.lyrics ?? INSTRUMENTAL : INSTRUMENTAL,
        meta, seed: params.seed >= 0 ? params.seed + i : undefined,
        label: `${i + 1}/${tracks.length} ${track}`, elapsed, depth, engine, progress, signal,
      });
      format ??= { rate: pcm.sampleRate, channels: pcm.channels };
      if (i === 0) added[0] = conform(backing, format.rate, format.channels);
      added.push(conform(pcm, format.rate, format.channels));
    }

    const file = `${songId}.wav`;
    await this.deps.storage.save(file, encodeWav(limitPeak(mix(added)), depth));
    return { file, meta };
  }

  /** Fertige Spur (z. B. von Demucs) speichern und eintragen */
  private async save(songId: string, track: StemTrack, kind: StemKind, position: number, pcm: Pcm, depth: WavDepth): Promise<Pcm> {
    const { stems, storage } = this.deps;
    const id = newId();
    stems.insert({ id, songId, track, kind, position, createdAt: nowIso() });
    const file = stemFileName(songId, track, kind);
    await storage.save(file, encodeWav(pcm, depth));
    stems.markDone(id, file, nowIso());
    return pcm;
  }

  private async one(songId: string, o: {
    task: "lego" | "extract"; track: StemTrack; kind: StemKind; position: number;
    source: Uint8Array; sourceName: string; caption: string; lyrics: string; meta: SongResultMeta;
    seed?: number; label: string; elapsed: () => string; depth: WavDepth;
    engine: MusicEngine; progress: ProgressReporter; signal: AbortSignal;
  }): Promise<Pcm> {
    const { stems, storage } = this.deps;
    const id = newId();
    stems.insert({ id, songId, track: o.track, kind: o.kind, position: o.position, createdAt: nowIso() });
    stems.markRunning(id);
    try {
      o.progress(`${o.label} · ${o.elapsed()}`);
      const wav = await o.engine.stem({
        task: o.task, track: o.track, source: o.source, sourceName: o.sourceName, caption: o.caption, lyrics: o.lyrics,
        bpm: o.meta.bpm, keyscale: o.meta.keyscale, timesignature: o.meta.timesignature, duration: o.meta.duration, seed: o.seed,
      }, () => o.progress(`${o.label} · ${o.elapsed()}`), o.signal);
      const pcm = parseWav(wav);
      const file = stemFileName(songId, o.track, o.kind);
      await storage.save(file, encodeWav(pcm, o.depth));
      stems.markDone(id, file, nowIso());
      return pcm;
    } catch (e) {
      stems.markError(id, o.signal.aborted ? "cancelled" : e instanceof Error ? e.message || e.name : String(e), nowIso());
      throw e;
    }
  }
}

export { sourceFileName };
