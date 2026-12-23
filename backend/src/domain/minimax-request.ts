// Übersetzt die Parameter eines Songs in die Eingaben von MiniMax Music 3 (audiocpp_cli). Reine Funktionen.
//
// MiniMax singt ganze Songs nach Beschreibung und Lyrics. Eigene Felder für Tempo und Tonart gibt es nicht, sie gehen
// wie bei Stable Audio in die Beschreibung.
import type { SongResultMeta } from "../../../shared/api.ts";
import { INSTRUMENTAL } from "./song.ts";
import { isInstrumental } from "./yue2-request.ts";

export const MINIMAX_DEFAULT_DURATION = 60;
const MIN_DURATION = 10;
/** Grenze des Modells: 5 Minuten */
const MAX_DURATION = 300;

export interface MinimaxParams {
  caption: string;
  lyrics: string;
  vocal_language: string;
  duration: number;
  bpm: number;
  keyscale: string;
  seed: number;
}

export function minimaxPrompt(p: MinimaxParams): string {
  const base = p.caption.replace(/\s+/g, " ").trim().replace(/[,\s]+$/, "");
  return [
    base,
    isInstrumental(p.lyrics) && !/\binstrumental\b/i.test(base) && "instrumental",
    p.bpm > 0 && !/\b\d{2,3}\s*bpm\b/i.test(base) && `${p.bpm} BPM`,
    p.keyscale.trim(),
  ].filter(Boolean).join(", ");
}

/** Jede Marke auf eine eigene Zeile: Steht Text hinter ihr, wirft audio.cpp ihn weg (normalize_lyrics in prompt.cpp). */
export function minimaxLyrics(lyrics: string): string {
  if (isInstrumental(lyrics)) return INSTRUMENTAL;
  return lyrics.trim().replace(/^[ \t]*((?:\[[^\]\n]+\][ \t]*)+)(?=\S)/gm, (_, tags: string) => `${tags.trim()}\n`);
}

export function minimaxDuration(seconds: number): number {
  const d = seconds > 0 ? seconds : MINIMAX_DEFAULT_DURATION;
  return Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.round(d)));
}

export function minimaxSeed(seed: number): number {
  return Number.isSafeInteger(seed) && seed >= 0 ? seed : 42;
}

/** Metadaten des fertigen Songs: Tempo und Tonart sind die gewünschten, das Modell meldet keine. */
export function minimaxMeta(p: MinimaxParams, seconds: number, prompt: string): SongResultMeta {
  const instrumental = isInstrumental(p.lyrics);
  return {
    bpm: p.bpm > 0 ? p.bpm : null,
    keyscale: p.keyscale.trim() || null,
    timesignature: null,
    duration: Math.round(seconds * 10) / 10,
    vocal_language: instrumental ? null : p.vocal_language || null,
    lyrics: instrumental ? null : p.lyrics,
    caption: prompt,
  };
}
