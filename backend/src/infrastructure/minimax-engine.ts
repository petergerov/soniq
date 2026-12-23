// Anbindung an MiniMax-Music3 (audio.cpp), die fünfte Engine: ganze Songs mit Gesang nach Beschreibung und Lyrics. Kein
// Server, je Song ein Aufruf (audiocpp-run.ts). Sehr langsam: auf einem M2 Pro etwa 15-mal die Songlänge (docs/minimax.md).
// Repaint, Cover, Spuren und Analyse bleiben bei ACE-Step.
import type { HealthInfo, Settings } from "../../../shared/api.ts";
import { minimaxDuration, minimaxLyrics, minimaxMeta, minimaxPrompt, minimaxSeed, type MinimaxParams } from "../domain/minimax-request.ts";
import { EngineError, type AnalysisResult, type GeneratedAudio, type MusicEngine, type ProgressReporter } from "../domain/music-engine.ts";
import { runAudiocpp, type AudiocppDeps } from "./audiocpp-run.ts";
import type { MinimaxInstall } from "./minimax-install.ts";

/** 5 Minuten Musik brauchen auf einem M2 Pro rund 75 Minuten, langsamere Macs mehr */
const MIN_TIMEOUT_MINUTES = 300;
const STEPS = 30;
/** Den Anteil ohne Prompt nur in jedem dritten Schritt neu rechnen: ein Viertel schneller, fast dasselbe Ergebnis (docs/minimax.md) */
const UNCOND_INTERVAL = 3;

export interface MinimaxEngineDeps extends AudiocppDeps {
  install: MinimaxInstall;
}

export class MinimaxEngine implements MusicEngine {
  readonly name = "minimax_music3";
  private readonly deps: MinimaxEngineDeps;
  private readonly settings: Settings;

  constructor(settings: Settings, deps: MinimaxEngineDeps) {
    this.settings = settings;
    this.deps = deps;
  }

  health(): Promise<HealthInfo> {
    return this.deps.install.available()
      ? Promise.resolve({ ok: true, health: { engine: "minimax" } })
      : Promise.reject(new EngineError("MiniMax-Music3 ist nicht eingerichtet (install.command --minimax)"));
  }

  async generate(params: Record<string, unknown>, progress: ProgressReporter, signal: AbortSignal): Promise<GeneratedAudio> {
    const p = params as unknown as MinimaxParams;
    const { install } = this.deps;
    if (!install.available()) throw new EngineError("MiniMax-Music3 ist nicht eingerichtet: install.command --minimax ausführen");
    const prompt = minimaxPrompt(p);
    const options = [
      `lyrics=${minimaxLyrics(p.lyrics)}`, `duration_sec=${minimaxDuration(p.duration)}`, `num_inference_steps=${STEPS}`,
      `flow_uncond_interval=${UNCOND_INTERVAL}`, `seed=${minimaxSeed(p.seed)}`,
    ];
    return runAudiocpp(this.deps, this.settings, {
      label: "MiniMax-Music3", bin: install.bin, family: "minimax_music3", model: install.model,
      args: ["--text", prompt, ...options.flatMap((o) => ["--request-option", o])],
      timeoutMinutes: Math.max(this.settings.timeout_minutes, MIN_TIMEOUT_MINUTES),
      meta: (seconds) => minimaxMeta(p, seconds, prompt),
    }, progress, signal);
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
  return new EngineError(`MiniMax-Music3 unterstützt ${what} nicht (das macht ACE-Step)`);
}
