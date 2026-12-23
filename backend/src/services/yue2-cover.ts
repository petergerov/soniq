// Cover mit YuE2: yue-server schreibt die Partitur der Vorlage (Transkriptor SheetSage2, Melodie von Gesang und
// Instrument, mit oder ohne Akkorde), SONIQ setzt das Tempo aus Analyse bzw. Bibliothek hinein, und YuE2 singt und
// spielt die Partitur im neuen Stil mit den Lyrics. Anders als bei ACE-Step hört YuE2 die Vorlage nicht selbst: Aufbau,
// Melodie und Harmonien kommen nur über die Partitur, Klang, Stimme und Instrumente sind neu.
import type { CoverSettings, SongParams } from "../../../shared/api.ts";
import { EngineError, type AudioFile, type GeneratedAudio, type MusicEngine, type ProgressReporter } from "../domain/music-engine.ts";
import { abcWithTempo, isInstrumental } from "../domain/yue2-request.ts";
import { instrumentalAbc } from "../domain/abc-instrumental.ts";
import { bandCaption } from "../domain/stem.ts";
import type { SourceAudio } from "./source-audio.ts";

/** Bis zu dieser Nähe zum Original (Stufe 1 … 5) nur die Melodie: YuE2 harmonisiert neu. Darüber mit Akkorden. */
const MELODY_ONLY_UP_TO = 1;

/** Engine, die Partituren schreibt (YuE2 mit Transkriptor) */
export interface ScoreTranscriber {
  transcribe(audio: AudioFile, melodyOnly: boolean, progress: ProgressReporter, signal: AbortSignal): Promise<string>;
}

export function isScoreTranscriber(engine: MusicEngine): engine is MusicEngine & ScoreTranscriber {
  return typeof (engine as Partial<ScoreTranscriber>).transcribe === "function";
}

/** Nur die Melodie bei geringer Nähe zum Original, sonst die Partitur mit Akkorden */
export function yue2CoverMelodyOnly(closeness: number): boolean {
  return closeness <= MELODY_ONLY_UP_TO;
}

export async function runYue2Cover(
  sources: SourceAudio, params: SongParams & { cover: CoverSettings }, ace: MusicEngine, yue: MusicEngine,
  progress: ProgressReporter, signal: AbortSignal,
): Promise<GeneratedAudio> {
  if (!isScoreTranscriber(yue)) throw new EngineError("Diese Engine schreibt keine Partituren");
  const { cover } = params;
  const duration = cover.source.duration || params.duration;
  const melodyOnly = yue2CoverMelodyOnly(cover.closeness);
  const source = await sources.read(cover.source);
  const score = abcWithTempo(await yue.transcribe(source, melodyOnly, progress, signal), params.bpm);
  // Instrumental: Die Gesangsmelodie spielt ein Instrument, und der Stil nennt keinen Gesang; sonst singt YuE2 Silben
  if (params.lyrics.trim() && isInstrumental(params.lyrics)) {
    const style = bandCaption(params.style ?? ""), caption = bandCaption(params.caption);
    return yue.generate({ ...params, style, caption, duration, abc: instrumentalAbc(score), cot: melodyOnly ? "melody" : "full" }, progress, signal);
  }
  // Song mit Gesang ohne Lyrics: das Sprachmodell von ACE-Step schreibt sie passend zur Länge der Vorlage
  let lyrics = params.lyrics;
  if (!lyrics.trim()) {
    const plan = await ace.plan({ ...params, duration }, true, progress, signal);
    lyrics = plan.lyrics?.trim() ?? "";
    if (isInstrumental(lyrics)) throw new EngineError("Das Sprachmodell hat keine Lyrics geschrieben. Bitte nochmal versuchen oder eigene Lyrics eintragen.");
  }
  return yue.generate({ ...params, lyrics, duration, abc: score, cot: melodyOnly ? "melody" : "full" }, progress, signal);
}
