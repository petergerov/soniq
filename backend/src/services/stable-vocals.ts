// Stable Audio mit Gesang (docs/stable-audio.md): Stable Audio spielt die Band, das Spuren-Modell von ACE-Step singt
// darüber (lego hört die Band). Ein Auftrag, drei Schritte:
//   1. Sprachmodell plant, was fehlt (Lyrics, Tempo, Tonart), damit Band und Stimme dieselben Angaben bekommen
//   2. Band von Stable Audio, der Prompt ohne die Wörter zum Gesang
//   3. Stimme von ACE-Step auf dieser Band; der Mix ist die Summe
// Band ("other") und Stimme ("vocals") liegen danach als Spuren im Mixer, wie nach dem Trennen mit Demucs. Damit gehen
// Neu singen und Neue Band (sie schaltet die Restspur stumm) ohne Sonderfall. Eingetragen werden sie erst, wenn alles
// fertig ist: Ein Abbruch hinterlässt nichts, und wartende Spuren hielte der Worker für Aufträge.
import { OTHER_TRACK, type SongParams, type SongResultMeta, type StemTrack } from "../../../shared/api.ts";
import type { MusicEngine, ProgressReporter } from "../domain/music-engine.ts";
import { newId } from "../domain/ids.ts";
import { INSTRUMENTAL, nowIso } from "../domain/song.ts";
import { bandCaption, formatElapsed, legoCaption, stemFileName } from "../domain/stem.ts";
import { stableAudioDuration } from "../domain/stable-audio-request.ts";
import type { SongStorage } from "../infrastructure/song-storage.ts";
import type { StemRepository } from "../infrastructure/stem-repository.ts";
import { conform, encodeWav, limitPeak, mix, parseWav, type Pcm, type WavDepth } from "../infrastructure/wav.ts";
import { planSong, songMeta } from "./track-by-track.ts";

export interface StableVocalsDeps {
  stems: StemRepository;
  storage: SongStorage;
  removeStems: (songId: string) => Promise<void>;
}

/** Song mit Stable Audio, in dem gesungen wird (leere Lyrics = das Sprachmodell schreibt sie) */
export function hasStableVocals(params: SongParams): boolean {
  return params.engine === "stable" && params.lyrics !== INSTRUMENTAL;
}

const PEAK = 0.95;

function peakOf(pcm: Pcm): number {
  let peak = 0;
  for (const v of pcm.samples) peak = Math.max(peak, Math.abs(v));
  return peak;
}

function scale(pcm: Pcm, gain: number): Pcm {
  return gain === 1 ? pcm : { ...pcm, samples: pcm.samples.map((v) => v * gain) };
}

export class StableVocals {
  private readonly deps: StableVocalsDeps;

  constructor(deps: StableVocalsDeps) {
    this.deps = deps;
  }

  /** @param band Stable Audio, muss WAV liefern */
  async run(
    songId: string, params: SongParams, ace: MusicEngine, band: MusicEngine, depth: WavDepth,
    progress: ProgressReporter, signal: AbortSignal,
  ): Promise<{ file: string; meta: SongResultMeta }> {
    await this.deps.removeStems(songId);
    const start = performance.now();
    const step = (label: string) => progress(`${label} · ${formatElapsed(Math.floor((performance.now() - start) / 1000))}`);

    const complete = !!params.lyrics && params.bpm > 0 && !!params.keyscale;
    const plan = complete ? {} : await planSong(params, !params.lyrics, ace, progress, signal);
    const meta = songMeta(params, plan, true);
    const duration = stableAudioDuration(meta.duration ?? 0);

    const played = parseWav((await band.generate({
      ...params, caption: bandCaption(params.caption), lyrics: INSTRUMENTAL,
      duration, bpm: meta.bpm ?? 0, keyscale: meta.keyscale ?? "",
    }, () => step("1/2 Band"), signal)).audio);
    meta.duration = Math.round(played.samples.length / played.channels / played.sampleRate * 10) / 10;

    const sung = parseWav(await ace.stem({
      task: "lego", track: "vocals", source: encodeWav(limitPeak(played), 32), sourceName: "band.wav",
      caption: legoCaption("vocals", params.caption), lyrics: meta.lyrics ?? INSTRUMENTAL,
      bpm: meta.bpm, keyscale: meta.keyscale, timesignature: meta.timesignature, duration: meta.duration,
      seed: params.seed >= 0 ? params.seed : undefined,
    }, () => step("2/2 vocals"), signal));
    signal.throwIfAborted();

    // Stable Audio liefert 44,1 kHz, ACE-Step 48 kHz: gemischt wird im Format von ACE-Step
    const backing = conform(played, sung.sampleRate, sung.channels);
    const file = `${songId}.wav`;
    // Alle drei Dateien mit demselben Faktor leiser: Der Mix bleibt genau die Summe der Spuren, und keine übersteuert
    const sum = mix([backing, sung]);
    const gain = Math.min(1, ...[sum, backing, sung].map((pcm) => PEAK / Math.max(peakOf(pcm), 1e-9)));
    await this.deps.storage.save(file, encodeWav(scale(sum, gain), depth));
    await this.save(songId, OTHER_TRACK, 0, scale(backing, gain), depth);
    await this.save(songId, "vocals", 1, scale(sung, gain), depth);
    return { file, meta };
  }

  private async save(songId: string, track: StemTrack, position: number, pcm: Pcm, depth: WavDepth): Promise<void> {
    const file = stemFileName(songId, track, "extracted");
    await this.deps.storage.save(file, encodeWav(pcm, depth));
    const id = newId();
    this.deps.stems.insert({ id, songId, track, kind: "extracted", position, createdAt: nowIso() });
    this.deps.stems.markDone(id, file, nowIso());
  }
}
