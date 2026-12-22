// Anbindung an LeVo 2 (LeVo2.cpp), die dritte Engine. Es gibt keinen Server: Für jeden Song laufen nacheinander
//   levo-cli     Sprachmodell (Large): Lyrics und Stil -> Tokens (tokens.npy), der lange Teil
//   levo-render  Flow (50 Euler-Schritte) und VAE: Tokens -> WAV (48 kHz Stereo, Float)
// beide mit --progress json auf stderr. Abbrechen: SIGTERM, beide Programme beenden sich dann selbst.
// LeVo 2 erzeugt nur ganze Songs; Repaint, Cover, Spuren und Analyse bleiben bei ACE-Step.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HealthInfo, Settings } from "../../../shared/api.ts";
import { EngineError, type AnalysisResult, type GeneratedAudio, type MusicEngine, type ProgressReporter } from "../domain/music-engine.ts";
import { DEFAULT_OUTPUT_FORMAT, OUTPUT_FORMATS } from "../domain/output-format.ts";
import { LEVO2_CFG, LEVO2_STEPS, levo2Duration, levo2Lyrics, levo2Meta, levo2Seed, levo2Style, type Levo2Params } from "../domain/levo2-request.ts";
import { isFileSync } from "./files.ts";
import type { Levo2Install } from "./levo2-install.ts";
import { encodeWav, limitPeak, parseWav, wavDepthFor } from "./wav.ts";

/** LeVo 2 rechnet auf einem M2 Pro etwa 17-mal so lange, wie der Song dauert (docs/levo2.md): 3 min Song ≈ 50 min */
const MIN_TIMEOUT_MINUTES = 240;
/** Nach SIGTERM so lange auf das Ende warten, dann SIGKILL */
const KILL_GRACE_MS = 15_000;
/** Der Rohmix von LeVo 2 ist sehr laut (Slow River Road: -5,4 LUFS, Spitzen +7,7 dBFS): auf -1 dBFS Spitze bringen */
const PEAK_CEILING = 0.891;

export interface Levo2EngineDeps {
  install: Levo2Install;
  /** Ordner für die Zwischendateien (Lyrics, Tokens, Roh-WAV); jeder Song bekommt einen eigenen Unterordner */
  tmpDir: string;
  /** mp3-codec von acestep.cpp, für MP3 als Ausgabeformat */
  codecBin: string;
  platform: NodeJS.Platform;
}

type Json = Record<string, unknown>;

function elapsed(start: number): string {
  const s = Math.floor((performance.now() - start) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function percent(done: unknown, total: unknown): string {
  const d = Number(done), t = Number(total);
  return t > 0 ? `${Math.min(100, Math.floor((100 * d) / t))} %` : "";
}

/** Fortschritt aus einer JSON-Zeile von levo-cli bzw. levo-render, z. B. "LM 42 %", "Flow 2/5", "VAE 3/5" */
export function levo2Progress(event: Json): string | null {
  if (event.type === "generation_progress") {
    return event.stage === "generating" ? `LM ${percent(event.completed_steps, event.total_steps)}` : "LM";
  }
  if (event.type === "render_progress") {
    if (event.stage === "generating_latents") return `Flow ${String(event.current_window)}/${String(event.total_windows)}`;
    if (event.stage === "decoding_window" || event.stage === "assembling_audio") {
      return `VAE ${String(event.completed_windows)}/${String(event.total_windows)}`;
    }
    return "Flow";
  }
  return null;
}

export class Levo2Engine implements MusicEngine {
  readonly name = "levo2_cpp";
  private readonly deps: Levo2EngineDeps;
  private readonly settings: Settings;

  constructor(settings: Settings, deps: Levo2EngineDeps) {
    this.settings = settings;
    this.deps = deps;
  }

  health(): Promise<HealthInfo> {
    return this.deps.install.available()
      ? Promise.resolve({ ok: true, health: { engine: "levo2" } })
      : Promise.reject(new EngineError("LeVo 2 ist nicht eingerichtet (install.command)"));
  }

  async generate(params: Record<string, unknown>, progress: ProgressReporter, signal: AbortSignal): Promise<GeneratedAudio> {
    const p = params as unknown as Levo2Params;
    const { install, tmpDir } = this.deps;
    if (!install.available()) throw new EngineError("LeVo 2 ist nicht eingerichtet: install.command erneut ausführen");
    const style = levo2Style(p);
    const seed = String(levo2Seed(p.seed));
    const backend = this.deps.platform === "darwin" ? "gpu" : "auto";
    const models = install.models;
    const start = performance.now();
    const deadline = start + Math.max(this.settings.timeout_minutes, MIN_TIMEOUT_MINUTES) * 60_000;
    await mkdir(tmpDir, { recursive: true });
    const dir = await mkdtemp(join(tmpDir, "levo2-"));
    try {
      const lyrics = join(dir, "lyrics.txt"), tokens = join(dir, "tokens.npy"), raw = join(dir, "song.wav");
      await writeFile(lyrics, levo2Lyrics(p.lyrics));
      await this.run(install.cli, [
        "--model", models.lm, "--lyrics", lyrics, "--prompt", style, "--duration", String(levo2Duration(p.duration)),
        "--output", tokens, "--backend", backend, "--seed", seed, "--progress", "json", "--progress-interval", "5",
      ], start, deadline, progress, signal);
      await this.run(install.render, [
        tokens, "--flow-model", models.flow, "--vae-model", models.vae, "--output", raw, "--backend", backend,
        "--steps", String(LEVO2_STEPS), "--cfg", String(LEVO2_CFG), "--seed", seed, "--progress", "json", "--progress-interval", "5",
      ], start, deadline, progress, signal);
      const pcm = limitPeak(parseWav(await readFile(raw)), PEAK_CEILING);
      const seconds = pcm.samples.length / pcm.channels / pcm.sampleRate;
      const meta = levo2Meta(p, seconds, style);
      const format = OUTPUT_FORMATS[this.settings.output_format] ?? OUTPUT_FORMATS[DEFAULT_OUTPUT_FORMAT];
      if (format.output_format === "mp3" && isFileSync(this.deps.codecBin)) {
        const wav = join(dir, "song-norm.wav"), mp3 = join(dir, "song.mp3");
        await writeFile(wav, encodeWav(pcm, 32));
        await this.run(this.deps.codecBin, ["-i", wav, "-o", mp3, "-b", String(format.mp3_bitrate ?? 320)], start, deadline, () => {}, signal);
        return { audio: new Uint8Array(await readFile(mp3)), extension: "mp3", meta };
      }
      // WAV in der gewählten Bittiefe (ohne mp3-codec auch bei MP3 als Ausgabeformat: 16 Bit)
      return { audio: encodeWav(pcm, wavDepthFor(this.settings.output_format)), extension: "wav", meta };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** Ein Programm ausführen; Fortschritt aus den JSON-Zeilen auf stderr, die letzten Zeilen für die Fehlermeldung. */
  private run(bin: string, args: string[], start: number, deadline: number, progress: ProgressReporter, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    const label = bin.split("/").pop() ?? bin;
    return new Promise((resolve, reject) => {
      const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
      let pending = "", tail: string[] = [], phase = "", timedOut = false;
      const report = () => progress(phase ? `${phase} · ${elapsed(start)}` : elapsed(start));
      child.stderr.on("data", (chunk: Buffer) => {
        pending += chunk.toString();
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines.map((l) => l.trim()).filter(Boolean)) {
          if (line.startsWith("{")) {
            try {
              phase = levo2Progress(JSON.parse(line) as Json) ?? phase;
              continue;
            } catch { /* keine JSON-Zeile */ }
          }
          tail = [...tail, line].slice(-5);
        }
      });
      let killer: NodeJS.Timeout | undefined;
      const stop = () => {
        child.kill("SIGTERM");
        killer ??= setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS);
      };
      const ticker = setInterval(() => {
        report();
        if (performance.now() > deadline) {
          timedOut = true;
          stop();
        }
      }, 1000);
      signal.addEventListener("abort", stop, { once: true });
      const done = () => {
        clearInterval(ticker);
        clearTimeout(killer);
        signal.removeEventListener("abort", stop);
      };
      child.on("error", (e) => {
        done();
        reject(new EngineError(`${label} konnte nicht starten: ${e.message}`));
      });
      child.on("close", (code) => {
        done();
        if (signal.aborted) return reject(signal.reason);
        if (timedOut) return reject(new EngineError(`LeVo 2: Zeitüberschreitung nach ${elapsed(start)}`));
        if (code === 0) return resolve();
        reject(new EngineError(`${label}: ${tail.pop() ?? `exit ${code}`}`));
      });
    });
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
  return new EngineError(`LeVo 2 unterstützt ${what} nicht (das macht ACE-Step)`);
}
