// Arbeitet die Warteschlange strikt nacheinander ab (eine GPU, ein Job).
import type { SongParams } from "../../../shared/api.ts";
import { EngineError, type MusicEngine, type MusicEngineFactory, type ProgressReporter } from "../domain/music-engine.ts";
import { isInstrumental } from "../domain/yue2-request.ts";
import { nowIso } from "../domain/song.ts";
import type { KeepAwake } from "../infrastructure/keep-awake.ts";
import type { SettingsRepository } from "../infrastructure/settings-repository.ts";
import type { SongRepository } from "../infrastructure/song-repository.ts";
import type { SongStorage } from "../infrastructure/song-storage.ts";
import { wavDepthFor } from "../infrastructure/wav.ts";
import type { ExtractTracks } from "./extract.ts";
import type { StemVersions } from "./stem-versions.ts";
import { hasCover, runCover } from "./cover.ts";
import { hasAccompany, hasReplace, type ReplaceAccompany } from "./replace-accompany.ts";
import { hasRepaint, runRepaint } from "./repaint.ts";
import type { SourceAudio } from "./source-audio.ts";
import { hasStableVocals, type StableVocals } from "./stable-vocals.ts";
import { hasTracks, type TrackByTrack } from "./track-by-track.ts";
import { runYue2Cover } from "./yue2-cover.ts";

/** Was andere Services vom Worker brauchen: anstoßen und einen laufenden Auftrag abbrechen. */
export interface JobRunner {
  wake(): void;
  cancel(songId: string): void;
}

export interface GenerationWorkerDeps {
  songs: SongRepository;
  settings: SettingsRepository;
  storage: SongStorage;
  engineFactory: MusicEngineFactory;
  /** Zweite Engine YuE2 (nur ganze Songs mit params.engine "yue2") */
  yue2Factory: MusicEngineFactory;
  /** Dritte Engine LeVo 2 (nur ganze Songs mit params.engine "levo2") */
  levo2Factory: MusicEngineFactory;
  /** Vierte Engine Stable Audio 3 (params.engine "stable"): Instrumentals und die Band für Songs mit Gesang */
  stableAudioFactory: MusicEngineFactory;
  /** Fünfte Engine MiniMax-Music3 (nur ganze Songs mit params.engine "minimax") */
  minimaxFactory: MusicEngineFactory;
  /** Songs mit Stable Audio und Gesang von ACE-Step */
  stableVocals: StableVocals;
  keepAwake: KeepAwake;
  /** "Spur für Spur" (Songs mit params.mode "tracks") */
  trackByTrack: TrackByTrack;
  extract: ExtractTracks;
  replaceAccompany: ReplaceAccompany;
  versions: StemVersions;
  /** Originale der Cover */
  sources: SourceAudio;
  nextStemJobSongId: () => string | undefined;
  log?: (message: string) => void;
}

export class GenerationWorker implements JobRunner {
  private readonly deps: GenerationWorkerDeps;
  private wakeUp: (() => void) | undefined;
  private pendingWake = false;
  private running: { songId: string; abort: AbortController } | undefined;
  private stopped = false;

  constructor(deps: GenerationWorkerDeps) {
    this.deps = deps;
  }

  wake(): void {
    this.pendingWake = true;
    this.wakeUp?.();
  }

  cancel(songId: string): void {
    if (this.running?.songId === songId) this.running.abort.abort();
  }

  stop(): void {
    this.stopped = true;
    this.running?.abort.abort();
    this.wake();
  }

  /** Läuft, bis stop() aufgerufen wird. */
  async run(): Promise<void> {
    while (!this.stopped) {
      const job = this.deps.songs.nextQueued();
      const stemJobId = job ? undefined : this.deps.nextStemJobSongId();
      if (!job && !stemJobId) {
        this.deps.keepAwake.disable();
        await this.sleepUntilWoken();
        continue;
      }
      this.deps.keepAwake.enable();
      if (job) await this.process(job.id, JSON.parse(job.params) as SongParams);
      else await this.processStemJobs(stemJobId!);
    }
    this.deps.keepAwake.disable();
  }

  private sleepUntilWoken(): Promise<void> {
    if (this.pendingWake) {
      this.pendingWake = false;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.wakeUp = () => {
        this.wakeUp = undefined;
        this.pendingWake = false;
        resolve();
      };
    });
  }

  private async process(songId: string, params: SongParams): Promise<void> {
    const { songs, storage } = this.deps;
    songs.markRunning(songId, nowIso());
    const settings = this.deps.settings.get();
    const engine = this.deps.engineFactory(settings);
    const abort = new AbortController();
    this.running = { songId, abort };
    try {
      const report = (msg: string) => songs.setProgress(songId, msg);
      const depth = wavDepthFor(settings.output_format);
      if (hasTracks(params)) {
        const result = await this.deps.trackByTrack.run(songId, params, engine, depth, report, abort.signal);
        if (songs.status(songId) !== "running") return;
        songs.markDone(songId, { file: result.file, engine: `${engine.name}+tracks`, resultMeta: JSON.stringify(result.meta), finishedAt: nowIso() });
        return;
      }
      if (hasReplace(params) || hasAccompany(params)) {
        const result = await this.deps.replaceAccompany.run(songId, params, engine, depth, report, abort.signal);
        if (songs.status(songId) !== "running") return;
        songs.markDone(songId, { file: result.file, engine: `${engine.name}+${params.mode}`, resultMeta: JSON.stringify(result.meta), finishedAt: nowIso() });
        return;
      }
      if (hasStableVocals(params)) {
        const band = this.deps.stableAudioFactory({ ...settings, output_format: "wav16" });
        const result = await this.deps.stableVocals.run(songId, params, engine, band, depth, report, abort.signal);
        if (songs.status(songId) !== "running") return;
        songs.markDone(songId, { file: result.file, engine: `${band.name}+${engine.name}`, resultMeta: JSON.stringify(result.meta), finishedAt: nowIso() });
        return;
      }
      if (params.engine && params.engine !== "ace") {
        const factories = { yue2: this.deps.yue2Factory, levo2: this.deps.levo2Factory, stable: this.deps.stableAudioFactory, minimax: this.deps.minimaxFactory };
        const other = factories[params.engine](settings);
        // Cover mit YuE2: Partitur der Vorlage statt einer eigenen
        const cover = params.engine === "yue2" && hasCover(params);
        const result = cover
          ? await runYue2Cover(this.deps.sources, params, engine, other, report, abort.signal)
          : await this.generateWithLyrics(params, engine, other, report, abort.signal);
        if (songs.status(songId) !== "running") return;
        const file = `${songId}.${result.extension}`;
        await storage.save(file, result.audio);
        songs.markDone(songId, { file, engine: other.name + (cover ? "+cover" : ""), resultMeta: JSON.stringify(result.meta), finishedAt: nowIso() });
        return;
      }
      const { sources } = this.deps;
      const result = hasRepaint(params)
        ? await runRepaint(this.deps, params, engine, report, abort.signal)
        : hasCover(params)
          ? await runCover(sources, params, engine, report, abort.signal)
          : await engine.generate({ ...params }, report, abort.signal);
      const file = `${songId}.${result.extension}`;
      if (songs.status(songId) !== "running") return;   // inzwischen abgebrochen
      await storage.save(file, result.audio);
      const variant = hasRepaint(params) || hasCover(params) ? `+${params.mode}` : "";
      songs.markDone(songId, { file, engine: engine.name + variant, resultMeta: JSON.stringify(result.meta), finishedAt: nowIso() });
    } catch (e) {
      if (abort.signal.aborted) return;                   // vom Nutzer abgebrochen: Status steht schon auf "cancelled"
      songs.markError(songId, e instanceof Error ? e.message || e.name : String(e), nowIso());
      if (!(e instanceof EngineError)) this.deps.log?.(`Song ${songId}: ${(e as Error).stack ?? String(e)}`);
    } finally {
      this.running = undefined;
    }
  }

  /**
   * Song mit YuE2 oder LeVo 2. Beide schreiben keine Lyrics: Soll das Modell sie schreiben (Song mit Gesang, Lyrics
   * leer), schreibt sie vorher das Sprachmodell von ACE-Step (wie bei einem Song mit ACE-Step, nur ohne Audio-Codes).
   */
  private async generateWithLyrics(
    params: SongParams, ace: MusicEngine, other: MusicEngine, report: ProgressReporter, signal: AbortSignal,
  ): Promise<Awaited<ReturnType<MusicEngine["generate"]>>> {
    let lyrics = params.lyrics;
    if (!lyrics.trim()) {
      const plan = await ace.plan({ ...params }, true, report, signal);
      lyrics = plan.lyrics?.trim() ?? "";
      if (isInstrumental(lyrics)) throw new EngineError("Das Sprachmodell hat keine Lyrics geschrieben. Bitte nochmal versuchen oder eigene Lyrics eintragen.");
    }
    return other.generate({ ...params, lyrics }, report, signal);
  }

  /** Herauslösen und neue Versionen auf einem fertigen Song: Status bleibt "done", nur die Spuren laufen. */
  private async processStemJobs(songId: string): Promise<void> {
    const settings = this.deps.settings.get();
    const engine = this.deps.engineFactory(settings);
    const abort = new AbortController();
    this.running = { songId, abort };
    try {
      const report = (msg: string) => this.deps.songs.setProgress(songId, msg);
      const depth = wavDepthFor(settings.output_format);
      await this.deps.extract.run(songId, engine, depth, report, abort.signal);
      await this.deps.versions.run(songId, engine, depth, report, abort.signal);
    } catch (e) {
      if (abort.signal.aborted) return;
      if (!(e instanceof EngineError)) this.deps.log?.(`Spuren ${songId}: ${(e as Error).stack ?? String(e)}`);
    } finally {
      this.running = undefined;
    }
  }
}
