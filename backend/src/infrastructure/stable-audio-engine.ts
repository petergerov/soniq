// Anbindung an Stable Audio 3 Medium (audio.cpp), die vierte Engine. Kein Server: je Song ein Aufruf
//   audiocpp_cli --task gen --family stable_audio --model … --text "…" --duration-seconds N --seed S --out song.wav
// Das Ergebnis ist WAV (44,1 kHz Stereo). Auf einem M2 Pro etwa 12 s je Minute Musik, darum zeigt der Fortschritt nur
// die Zeit. Nur ganze Instrumentals; Repaint, Cover, Spuren und Analyse bleiben bei ACE-Step.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HealthInfo, Settings } from "../../../shared/api.ts";
import { EngineError, type AnalysisResult, type GeneratedAudio, type MusicEngine, type ProgressReporter } from "../domain/music-engine.ts";
import { DEFAULT_OUTPUT_FORMAT, OUTPUT_FORMATS } from "../domain/output-format.ts";
import { stableAudioDuration, stableAudioMeta, stableAudioPrompt, stableAudioSeed, type StableAudioParams } from "../domain/stable-audio-request.ts";
import { isFileSync } from "./files.ts";
import { runTool } from "./run-tool.ts";
import type { StableAudioInstall } from "./stable-audio-install.ts";
import { encodeWav, parseWav, wavDepthFor } from "./wav.ts";

export interface StableAudioEngineDeps {
  install: StableAudioInstall;
  /** Ordner für die Zwischendateien; jeder Song bekommt einen eigenen Unterordner */
  tmpDir: string;
  /** mp3-codec von acestep.cpp, für MP3 als Ausgabeformat */
  codecBin: string;
  platform: NodeJS.Platform;
}

export class StableAudioEngine implements MusicEngine {
  readonly name = "stable_audio_3";
  private readonly deps: StableAudioEngineDeps;
  private readonly settings: Settings;

  constructor(settings: Settings, deps: StableAudioEngineDeps) {
    this.settings = settings;
    this.deps = deps;
  }

  health(): Promise<HealthInfo> {
    return this.deps.install.available()
      ? Promise.resolve({ ok: true, health: { engine: "stable" } })
      : Promise.reject(new EngineError("Stable Audio ist nicht eingerichtet (install.command --stable-audio)"));
  }

  async generate(params: Record<string, unknown>, progress: ProgressReporter, signal: AbortSignal): Promise<GeneratedAudio> {
    const p = params as unknown as StableAudioParams;
    const { install, tmpDir, codecBin, platform } = this.deps;
    if (!install.available()) throw new EngineError("Stable Audio ist nicht eingerichtet: install.command --stable-audio ausführen");
    const prompt = stableAudioPrompt(p);
    const start = performance.now();
    const report = () => {
      const s = Math.floor((performance.now() - start) / 1000);
      progress(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
    };
    const minutes = this.settings.timeout_minutes;
    const timeout = AbortSignal.timeout(minutes * 60_000);
    await mkdir(tmpDir, { recursive: true });
    const dir = await mkdtemp(join(tmpDir, "stable-audio-"));
    const ticker = setInterval(report, 1000);
    report();
    try {
      const raw = join(dir, "song.wav");
      await runTool(install.bin, [
        "--task", "gen", "--family", "stable_audio", "--model", install.model, "--backend", platform === "darwin" ? "metal" : "best",
        "--text", prompt, "--duration-seconds", String(stableAudioDuration(p.duration)), "--seed", String(stableAudioSeed(p.seed)), "--out", raw,
      ], AbortSignal.any([signal, timeout]));
      const pcm = parseWav(await readFile(raw));
      const meta = stableAudioMeta(p, pcm.samples.length / pcm.channels / pcm.sampleRate, prompt);
      const format = OUTPUT_FORMATS[this.settings.output_format] ?? OUTPUT_FORMATS[DEFAULT_OUTPUT_FORMAT];
      if (format.output_format === "mp3" && isFileSync(codecBin)) {
        const wav = join(dir, "song-32.wav"), mp3 = join(dir, "song.mp3");
        await writeFile(wav, encodeWav(pcm, 32));
        await runTool(codecBin, ["-i", wav, "-o", mp3, "-b", String(format.mp3_bitrate ?? 320)], signal);
        return { audio: new Uint8Array(await readFile(mp3)), extension: "mp3", meta };
      }
      return { audio: encodeWav(pcm, wavDepthFor(this.settings.output_format)), extension: "wav", meta };
    } catch (e) {
      if (timeout.aborted && !signal.aborted) throw new EngineError(`Stable Audio: Zeitüberschreitung nach ${minutes} min`);
      throw e;
    } finally {
      clearInterval(ticker);
      await rm(dir, { recursive: true, force: true });
    }
  }

  plan(): Promise<never> {
    return Promise.reject(unsupported("plan"));
  }

  stem(): Promise<never> {
    return Promise.reject(unsupported("stem"));
  }

  repaint(): Promise<never> {
    return Promise.reject(unsupported("repaint"));
  }

  cover(): Promise<never> {
    return Promise.reject(unsupported("cover"));
  }

  analyze(): Promise<AnalysisResult> {
    return Promise.reject(unsupported("analyze"));
  }
}

function unsupported(what: string): EngineError {
  return new EngineError(`Stable Audio unterstützt ${what} nicht (das macht ACE-Step)`);
}
