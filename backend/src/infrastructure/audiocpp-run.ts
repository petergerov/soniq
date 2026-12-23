// Ein Song mit audiocpp_cli (audio.cpp), gemeinsam für Stable Audio und MiniMax-Music3. Kein Server: je Song ein Aufruf,
// das Ergebnis ist WAV. Das Programm meldet keinen Fortschritt, darum zeigt SONIQ nur die Zeit.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Settings, SongResultMeta } from "../../../shared/api.ts";
import { EngineError, type GeneratedAudio, type ProgressReporter } from "../domain/music-engine.ts";
import { DEFAULT_OUTPUT_FORMAT, OUTPUT_FORMATS } from "../domain/output-format.ts";
import { isFileSync } from "./files.ts";
import { runTool } from "./run-tool.ts";
import { encodeWav, parseWav, wavDepthFor } from "./wav.ts";

export interface AudiocppDeps {
  /** Ordner für die Zwischendateien; jeder Song bekommt einen eigenen Unterordner */
  tmpDir: string;
  /** mp3-codec von acestep.cpp, für MP3 als Ausgabeformat */
  codecBin: string;
  platform: NodeJS.Platform;
}

export interface AudiocppJob {
  /** Name der Engine für Fehlermeldungen */
  label: string;
  bin: string;
  family: string;
  /** Datei oder Ordner des Modells */
  model: string;
  /** Weitere Argumente (Prompt, Länge, Seed …) */
  args: string[];
  timeoutMinutes: number;
  meta: (seconds: number) => SongResultMeta;
}

export async function runAudiocpp(
  deps: AudiocppDeps, settings: Settings, job: AudiocppJob, progress: ProgressReporter, signal: AbortSignal,
): Promise<GeneratedAudio> {
  const start = performance.now();
  const report = () => {
    const s = Math.floor((performance.now() - start) / 1000);
    progress(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
  };
  const timeout = AbortSignal.timeout(job.timeoutMinutes * 60_000);
  await mkdir(deps.tmpDir, { recursive: true });
  const dir = await mkdtemp(join(deps.tmpDir, "audiocpp-"));
  const ticker = setInterval(report, 1000);
  report();
  try {
    const raw = join(dir, "song.wav");
    await runTool(job.bin, [
      "--task", "gen", "--family", job.family, "--model", job.model, "--backend", deps.platform === "darwin" ? "metal" : "best",
      ...job.args, "--out", raw,
    ], AbortSignal.any([signal, timeout]));
    const pcm = parseWav(await readFile(raw));
    const meta = job.meta(pcm.samples.length / pcm.channels / pcm.sampleRate);
    const format = OUTPUT_FORMATS[settings.output_format] ?? OUTPUT_FORMATS[DEFAULT_OUTPUT_FORMAT];
    if (format.output_format === "mp3" && isFileSync(deps.codecBin)) {
      const wav = join(dir, "song-32.wav"), mp3 = join(dir, "song.mp3");
      await writeFile(wav, encodeWav(pcm, 32));
      await runTool(deps.codecBin, ["-i", wav, "-o", mp3, "-b", String(format.mp3_bitrate ?? 320)], signal);
      return { audio: new Uint8Array(await readFile(mp3)), extension: "mp3", meta };
    }
    return { audio: encodeWav(pcm, wavDepthFor(settings.output_format)), extension: "wav", meta };
  } catch (e) {
    if (timeout.aborted && !signal.aborted) throw new EngineError(`${job.label}: Zeitüberschreitung nach ${job.timeoutMinutes} min`);
    throw e;
  } finally {
    clearInterval(ticker);
    await rm(dir, { recursive: true, force: true });
  }
}
