// Plan des Sprachmodells: Tempo, Tonart, Takt, Länge und (wenn gewünscht) Lyrics, bevor Audio entsteht.
// Für Cover mit Gesang ohne eigene Lyrics und für den Gesang zu Stable Audio.
import type { SongParams, SongResultMeta } from "../../../shared/api.ts";
import { EngineError, type MusicEngine, type ProgressReporter } from "../domain/music-engine.ts";
import { INSTRUMENTAL } from "../domain/song.ts";
import { pieceStyle } from "../../../shared/piece-style.ts";
import { isProseCaption } from "../domain/stem.ts";

/** Ohne Längenangabe und Plan: so lang wird der Song */
const DEFAULT_DURATION = 90;
/**
 * Weniger gesungene Zeilen gelten als "keine Lyrics": Das Sprachmodell liefert bei Gesangsspuren manchmal
 * "[Instrumental]" oder nur Abschnitts-Marken ("[Instrumental Section 1]" …), die Gesangsspuren werden dann wortlos.
 */
const MIN_SUNG_LINES = 4;
/** So oft fragt der Plan das Sprachmodell (je mit anderem Seed), bevor der Song mit einer Meldung abbricht */
const PLAN_ATTEMPTS = 3;   // je Versuch etwa 30 s

/** Zeilen, die gesungen werden: nicht leer und keine reine [Marke] */
export function sungLineCount(lyrics: string | null | undefined): number {
  return (lyrics ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !/^\[[^\]]*\]$/.test(l)).length;
}

/**
 * Caption für den Plan, wenn Gesang gewünscht ist und keine Lyrics vorgegeben sind: nur der Stil (Stichworte),
 * nicht die lange Beschreibung; ohne Stil bei Fließtext nur Stimmung und Genre daraus. "instrumental" fällt weg,
 * Gesang samt Text wird ausdrücklich verlangt.
 *
 * Gemessen an "Crimson Echoes" (Stil "indie folk, singer-songwriter, harmonica, heartfelt, male vocals" plus eine
 * Analyse-Beschreibung "an energetic and virtuosic instrumental piece … guitar solos", 150 s, je 4 Versuche):
 * ganze Caption 0 von 2 mit Lyrics, ohne das Wort "instrumental" 1 von 4, nur der Stil 4 von 4 (12–27 Zeilen).
 */
export function lyricsPlanCaption(params: Pick<SongParams, "caption" | "style">): string {
  const caption = params.style?.trim() || (isProseCaption(params.caption) ? pieceStyle(params.caption) : "") || params.caption;
  return vocalPlanCaption(caption);
}

/** "instrumental" streichen, Gesang und gesungenen Text verlangen. */
export function vocalPlanCaption(caption: string): string {
  const cleaned = caption.replace(/\binstrumental\b\s*/gi, "").replace(/\s*,\s*(?=,|$)/g, "").replace(/\s{2,}/g, " ").trim().replace(/[.\s]+$/, "");
  return [cleaned, /vocal/i.test(cleaned) ? "" : "vocals", "sung lyrics"].filter(Boolean).join(", ");
}

/** Eigene Angaben haben Vorrang, der Rest kommt aus dem Plan des Sprachmodells */
export function songMeta(params: SongParams, plan: SongResultMeta, wantsVocals: boolean): SongResultMeta {
  return {
    bpm: params.bpm || plan.bpm || null,
    keyscale: params.keyscale || plan.keyscale || null,
    timesignature: params.timesignature || plan.timesignature || null,
    duration: params.duration || plan.duration || DEFAULT_DURATION,
    vocal_language: params.vocal_language || plan.vocal_language || null,
    lyrics: params.lyrics || (wantsVocals ? plan.lyrics : INSTRUMENTAL) || INSTRUMENTAL,
    caption: params.caption,
  };
}

/**
 * Tempo, Tonart, Takt, Länge und, wenn writeLyrics, die Lyrics. Liefert das Sprachmodell dabei keinen singbaren
 * Text, fragt es mit anderem Seed erneut; nach PLAN_ATTEMPTS Versuchen bricht der Song ab, bevor Audio entsteht.
 * Auch für Cover mit Gesang ohne eigene Lyrics (das Klangmodell singt dort, was es bekommt).
 */
export async function planSong(
  params: SongParams, writeLyrics: boolean, engine: MusicEngine, progress: ProgressReporter, signal: AbortSignal,
): Promise<SongResultMeta> {
  const caption = writeLyrics ? lyricsPlanCaption(params) : params.caption;
  for (let attempt = 1; ; attempt++) {
    const seed = params.seed >= 0 ? params.seed + (attempt - 1) * 7919 : params.seed;
    const label = attempt > 1 ? `Plan ${attempt}/${PLAN_ATTEMPTS}` : "Plan";
    const plan = await engine.plan({ ...params, caption, seed }, writeLyrics, (m) => progress(`${label} · ${m}`), signal);
    if (!writeLyrics || sungLineCount(plan.lyrics) >= MIN_SUNG_LINES) return plan;
    if (attempt >= PLAN_ATTEMPTS) {
      throw new EngineError("Sprachmodell hat keine Lyrics geschrieben: bitte Lyrics eingeben oder den Prompt um Gesang ergänzen");
    }
  }
}
