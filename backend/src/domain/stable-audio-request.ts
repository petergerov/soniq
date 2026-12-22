// Übersetzt die Parameter eines Songs in die Eingaben von Stable Audio 3 (audiocpp_cli). Reine Funktionen.
//
// Stable Audio 3 Medium erzeugt nur Instrumentals. Eigene Felder für Tempo und Tonart kennt es nicht, es liest sie aus
// dem Prompt: „…, 100 BPM, G major“ traf in drei Versuchen das Tempo (docs/stable-audio.md). Prompts auf Englisch.
import type { SongResultMeta } from "../../../shared/api.ts";

export const STABLE_AUDIO_DEFAULT_DURATION = 90;
export const STABLE_AUDIO_MIN_DURATION = 5;
/** Grenze des Modells: 6:20 */
export const STABLE_AUDIO_MAX_DURATION = 380;

export interface StableAudioParams {
  caption: string;
  duration: number;
  bpm: number;
  keyscale: string;
  seed: number;
}

/** Prompt: die ganze Beschreibung (Stil und Idee), ohne Gesang, dazu Tempo und Tonart, falls gewählt. */
export function stableAudioPrompt(p: StableAudioParams): string {
  const base = p.caption.replace(/\s+/g, " ").trim().replace(/[,\s]+$/, "");
  return [
    base,
    !/\binstrumental\b/i.test(base) && "instrumental",
    p.bpm > 0 && !/\b\d{2,3}\s*bpm\b/i.test(base) && `${p.bpm} BPM`,
    p.keyscale.trim(),
  ].filter(Boolean).join(", ");
}

export function stableAudioDuration(seconds: number): number {
  const d = seconds > 0 ? seconds : STABLE_AUDIO_DEFAULT_DURATION;
  return Math.min(STABLE_AUDIO_MAX_DURATION, Math.max(STABLE_AUDIO_MIN_DURATION, Math.round(d)));
}

export function stableAudioSeed(seed: number): number {
  return Number.isSafeInteger(seed) && seed >= 0 ? seed : 42;
}

/** Metadaten des fertigen Songs: Tempo und Tonart sind die gewünschten, das Modell meldet keine. */
export function stableAudioMeta(p: StableAudioParams, seconds: number, prompt: string): SongResultMeta {
  return {
    bpm: p.bpm > 0 ? p.bpm : null,
    keyscale: p.keyscale.trim() || null,
    timesignature: null,
    duration: Math.round(seconds * 10) / 10,
    vocal_language: null,
    lyrics: null,
    caption: prompt,
  };
}
