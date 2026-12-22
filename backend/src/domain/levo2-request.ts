// Übersetzt die Parameter eines Songs in die Eingaben von LeVo 2 (LeVo2.cpp: levo-cli und levo-render). Reine
// Funktionen.
//
// LeVo 2 (Tencent SongGeneration 2) kennt 13 Abschnittsmarken (src/levo-conditioner.cpp): [verse], [chorus] und
// [bridge] mit Text, dazu [intro-*], [outro-*], [inst-*] (short, medium, long) und [silence] ohne Text. Abschnitte
// stehen in einer Zeile, getrennt durch " ; ", die Zeilen eines Abschnitts durch ".":
//   [intro-short] ; [verse] Zeile eins. Zeile zwei ; [chorus] … ; [outro-short]
// Der Stil ist eine kurze Beschreibung (höchstens 100 Tokens, der Rest wird abgeschnitten).
import type { SongResultMeta } from "../../../shared/api.ts";
import { isInstrumental } from "./yue2-request.ts";

/** Ohne Vorgabe der Länge: so lange darf der Song höchstens werden; meist endet LeVo 2 früher (Slow River Road: 138 s) */
export const LEVO2_DEFAULT_DURATION = 180;
/** Grenze von levo-cli (src/levo-generator.cpp) */
export const LEVO2_MAX_DURATION = 270;
export const LEVO2_MIN_DURATION = 10;
/** Euler-Schritte des Flow und CFG wie in der Referenz (Vorgabe von levo-render) */
export const LEVO2_STEPS = 50;
export const LEVO2_CFG = 1.5;

export interface Levo2Params {
  style?: string;
  caption: string;
  lyrics: string;
  vocal_language: string;
  duration: number;
  seed: number;
}

type Kind = "verse" | "chorus" | "bridge" | "intro" | "outro" | "inst" | "silence";

interface Section {
  kind: Kind;
  lines: string[];
}

/** Marke in den Lyrics (ohne Klammern, klein) -> Art des Abschnitts bei LeVo 2 */
function kindOf(tag: string): Kind {
  const t = tag.toLowerCase().replace(/\s*\d+$/, "").trim();
  if (/^(chorus|hook|refrain|post-chorus|final chorus|outro chorus)/.test(t)) return "chorus";
  if (/^bridge|^middle ?8/.test(t)) return "bridge";
  if (/^intro/.test(t)) return "intro";
  if (/^(outro|ending|end|fade)/.test(t)) return "outro";
  if (/^silence|^pause/.test(t)) return "silence";
  if (/solo|instrumental|inst\b|break|interlude|drop|riff|groove|jam/.test(t)) return "inst";
  return "verse";   // verse, pre-chorus, rap, spoken … und alles Unbekannte mit Text
}

/** Lyrics in Abschnitte zerlegen; Zeilen ohne Marke davor beginnen eine Strophe, Leerzeilen trennen sie. */
function sections(lyrics: string): Section[] {
  const out: Section[] = [];
  let current: Section | undefined;
  let tagged = false;
  for (const raw of lyrics.split(/\r?\n/)) {
    const line = raw.trim();
    const tag = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
    if (tag) {
      current = { kind: kindOf(tag[1]!), lines: [] };
      out.push(current);
      tagged = true;
      if (tag[2]) current.lines.push(tag[2]);
      continue;
    }
    if (!line) {
      if (!tagged) current = undefined;   // ohne Marken: Leerzeile = neue Strophe
      continue;
    }
    if (!current) {
      current = { kind: "verse", lines: [] };
      out.push(current);
    }
    current.lines.push(line);
  }
  return out;
}

/** Eine Zeile für LeVo 2: ohne Regieanweisungen in Klammern, ohne Satzzeichen am Ende ("." trennt die Zeilen). */
function cleanLine(line: string): string {
  return line.replace(/\([^)]*\)/g, " ").replace(/[.;]/g, ",").replace(/\s+/g, " ").replace(/[\s,!?:-]+$/, "").trim();
}

/** Länge der Abschnitte ohne Text: Intro und Outro kurz, Instrumentalteile (Soli, Breaks) mittel */
function length(kind: Kind): string {
  return kind === "inst" ? "medium" : "short";
}

/** Lyrics im Format von LeVo 2; instrumental: nur Abschnitte ohne Text. */
export function levo2Lyrics(lyrics: string): string {
  if (isInstrumental(lyrics)) return "[intro-medium] ; [inst-long] ; [inst-medium] ; [outro-medium]";
  const parts = sections(lyrics)
    .map((s) => ({ ...s, lines: s.lines.map(cleanLine).filter(Boolean) }))
    // Intro und Outro mit Text werden zu Strophen, Abschnitte ohne Text zu Instrumentalteilen
    .map((s): Section => (s.lines.length && ["intro", "outro", "inst", "silence"].includes(s.kind) ? { ...s, kind: "verse" } : s))
    .map((s): Section => (!s.lines.length && ["verse", "chorus", "bridge"].includes(s.kind) ? { ...s, kind: "inst" } : s));
  if (parts[0]?.kind !== "intro") parts.unshift({ kind: "intro", lines: [] });
  if (parts[parts.length - 1]?.kind !== "outro") parts.push({ kind: "outro", lines: [] });
  return parts.map((s) => {
    if (s.lines.length) return `[${s.kind}] ${s.lines.join(". ")}`;
    return s.kind === "silence" ? "[silence]" : `[${s.kind}-${length(s.kind)}]`;
  }).join(" ; ");
}

/** Stil: der Stil (sonst die ganze Beschreibung); instrumental ohne Gesang. */
export function levo2Style(p: Levo2Params): string {
  const base = (p.style?.trim() || p.caption).trim().replace(/[,\s]+$/, "");
  return isInstrumental(p.lyrics) && !/instrumental/i.test(base) ? `${base}, instrumental` : base;
}

/** Länge für levo-cli: die eingestellte (in den Grenzen des Modells) bzw. ohne Vorgabe die Standardlänge. */
export function levo2Duration(seconds: number): number {
  const d = seconds > 0 ? seconds : LEVO2_DEFAULT_DURATION;
  return Math.min(LEVO2_MAX_DURATION, Math.max(LEVO2_MIN_DURATION, Math.round(d)));
}

/** Seed für levo-cli und levo-render (beide erwarten eine nicht negative Ganzzahl) */
export function levo2Seed(seed: number): number {
  return Number.isSafeInteger(seed) && seed >= 0 ? seed : 42;
}

/** Metadaten des fertigen Songs; Tempo, Tonart und Takt verrät LeVo 2 nicht. */
export function levo2Meta(p: Levo2Params, seconds: number, style: string): SongResultMeta {
  return {
    bpm: null,
    keyscale: null,
    timesignature: null,
    duration: seconds > 0 ? Math.round(seconds * 10) / 10 : p.duration || null,
    vocal_language: isInstrumental(p.lyrics) ? null : p.vocal_language || null,
    lyrics: isInstrumental(p.lyrics) ? null : p.lyrics,
    caption: style,
  };
}
