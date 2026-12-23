// Anbindung an Stable Audio 3 Medium (audio.cpp), die vierte Engine. Kein Server: je Song ein Aufruf
//   audiocpp_cli --task gen --family stable_audio --model … --text "…" --duration-seconds N --seed S --out song.wav
// Das Ergebnis ist WAV (44,1 kHz Stereo). Auf einem M2 Pro etwa 12 s je Minute Musik, darum zeigt der Fortschritt nur
// die Zeit. Nur ganze Instrumentals; Repaint, Cover, Spuren und Analyse bleiben bei ACE-Step.
import type { HealthInfo, Settings } from "../../../shared/api.ts";
import { EngineError, type AnalysisResult, type GeneratedAudio, type MusicEngine, type ProgressReporter } from "../domain/music-engine.ts";
import { stableAudioDuration, stableAudioMeta, stableAudioPrompt, stableAudioSeed, type StableAudioParams } from "../domain/stable-audio-request.ts";
import { runAudiocpp, type AudiocppDeps } from "./audiocpp-run.ts";
import type { StableAudioInstall } from "./stable-audio-install.ts";

export interface StableAudioEngineDeps extends AudiocppDeps {
  install: StableAudioInstall;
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
    const { install } = this.deps;
    if (!install.available()) throw new EngineError("Stable Audio ist nicht eingerichtet: install.command --stable-audio ausführen");
    const prompt = stableAudioPrompt(p);
    return runAudiocpp(this.deps, this.settings, {
      label: "Stable Audio", bin: install.bin, family: "stable_audio", model: install.model,
      args: ["--text", prompt, "--duration-seconds", String(stableAudioDuration(p.duration)), "--seed", String(stableAudioSeed(p.seed))],
      timeoutMinutes: this.settings.timeout_minutes,
      meta: (seconds) => stableAudioMeta(p, seconds, prompt),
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
  return new EngineError(`Stable Audio unterstützt ${what} nicht (das macht ACE-Step)`);
}
