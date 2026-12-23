// Übersetzt die Parameter eines Songs in eine Anfrage an yue-server (YuE2) und liest Tempo, Tonart und Takt aus der
// Partitur, die YuE2 schreibt. Reine Funktionen.
//
// YuE2 wurde mit Komma-Listen von Stil-Tags trainiert, die Sprache steht als eigenes Tag darin (die Beispiele von
// yue2.cpp, tools/webui/example: "…, saxophone, English"). Tempo, Tonart und Takt lassen sich nicht vorgeben: sie
// stehen in der Partitur (Q:, K:, M:), die das Modell selbst schreibt.
import type { SongResultMeta } from "../../../shared/api.ts";
import { INSTRUMENTAL } from "./song.ts";

/** Tags für die Sprachen der Oberfläche (vocal_language) */
const LANGUAGES: Record<string, string> = {
  en: "English", de: "German", fr: "French", es: "Spanish", it: "Italian", pt: "Portuguese", nl: "Dutch", pl: "Polish",
  ru: "Russian", tr: "Turkish", ja: "Japanese", ko: "Korean", zh: "Chinese", sv: "Swedish", da: "Danish", no: "Norwegian",
  fi: "Finnish", cs: "Czech", el: "Greek", hu: "Hungarian", ro: "Romanian", uk: "Ukrainian", bg: "Bulgarian", ar: "Arabic", hi: "Hindi",
};

/** Ohne Vorgabe der Länge: so lange darf der Song höchstens werden (Vorgabe von yue2.cpp), meist endet er früher */
export const YUE2_MAX_DURATION = 360;
/** Semantische Codes je Sekunde Audio */
export const YUE2_FRAME_RATE = 25;

export interface Yue2Params {
  style?: string;
  caption: string;
  lyrics: string;
  vocal_language: string;
  duration: number;
  seed: number;
  /** Cover: Partitur der Vorlage, statt dass YuE2 selbst eine schreibt */
  abc?: string;
  /** Art der Partitur: "full" mit Akkorden (Vorgabe), "melody" nur die Melodie */
  cot?: "full" | "melody";
  /** Cover: Tempo der Vorlage (in der Partitur steht es oft doppelt oder halb, siehe abcWithTempo) */
  bpm?: number;
}

/** Ohne Gesang: keine Lyrics oder nur Marken wie [Instrumental] */
export function isInstrumental(lyrics: string): boolean {
  return !lyrics.trim() || lyrics.trim() === INSTRUMENTAL || !lyrics.replace(/\[[^\]]*\]/g, "").trim();
}

/** Stil-Tags: der Stil (sonst die ganze Beschreibung), dazu Sprache bzw. "instrumental". */
export function yue2Style(p: Yue2Params): string {
  const base = (p.style?.trim() || p.caption).trim().replace(/[,\s]+$/, "");
  const extra = isInstrumental(p.lyrics) ? "instrumental" : LANGUAGES[p.vocal_language] ?? "";
  if (!extra || new RegExp(`(^|,)\\s*${extra}\\s*(,|$)`, "i").test(base)) return base;
  return base ? `${base}, ${extra}` : extra;
}

/** Abschnittsmarken wie in den Beispielen von YuE2 groß: [verse] -> [Verse], [pre-chorus] -> [Pre-Chorus] */
export function yue2Lyrics(lyrics: string): string {
  if (isInstrumental(lyrics)) return "";
  return lyrics.trim().replace(/\[([a-z][a-z0-9 -]*)\]/g, (_, tag: string) => `[${tag.replace(/\b[a-z]/g, (c) => c.toUpperCase())}]`);
}

/** Anfrage an POST /synth von yue-server (Feldnamen siehe yue2.cpp docs/ARCHITECTURE.md) */
export function yue2Request(p: Yue2Params, output: { output_format: string; mp3_bitrate?: number }): Record<string, unknown> {
  return {
    style: yue2Style(p),
    lyrics: yue2Lyrics(p.lyrics),
    cot: p.cot ?? "full",   // Partitur mit Akkorden, Vorgabe des Modells
    ...(p.abc ? { abc: p.abc } : {}),
    duration: p.duration > 0 ? p.duration : YUE2_MAX_DURATION,
    // Ein Seed für beides: die Partitur und Melodie (lm_seed) und den Klang (seed)
    lm_seed: p.seed,
    seed: p.seed,
    peak_clip: 0,   // auf den echten Spitzenpegel normalisieren statt die lautesten Stellen abzuschneiden (yue2.cpp #23)
    ...output,
  };
}

/** Wert einer Kopfzeile der Partitur, z. B. "K:Bb" -> "Bb" (die erste, die Stimmen wiederholen sie nicht) */
function header(abc: string, field: string): string {
  return new RegExp(`^${field}:\\s*([^\\n%]*)`, "m").exec(abc)?.[1]?.trim() ?? "";
}

/** Tonart aus K: wie ACE-Step sie schreibt: "Bb" -> "Bb major", "Dm" / "Dmin" -> "D minor" */
export function abcKey(abc: string): string | null {
  const m = /^([A-G][#b]?)\s*(m|min|minor|maj|major)?\b/i.exec(header(abc, "K"));
  if (!m) return null;
  const minor = /^m(in(or)?)?$/i.test(m[2] ?? "");
  const note = m[1]!;
  return `${note[0]!.toUpperCase()}${note.slice(1)} ${minor ? "minor" : "major"}`;
}

/** Tempo aus Q: ("1/4=126" oder "126") */
export function abcBpm(abc: string): number | null {
  const q = header(abc, "Q");
  const n = Number(/=\s*(\d+)/.exec(q)?.[1] ?? /^(\d+)$/.exec(q)?.[1]);
  return n > 0 ? n : null;
}

/**
 * Tempo der Partitur auf bpm setzen. Der Transkriptor schreibt Q: oft im doppelten oder halben Tempo (bei L:1/16
 * z. B. Q:1/4=180 für einen Song mit 85 BPM, und YuE2 spielt ihn dann auch so): das Verhältnis bleibt, nur der Wert
 * wird genau. Ohne Q: oder bpm bleibt die Partitur, wie sie ist.
 */
export function abcWithTempo(abc: string, bpm: number): string {
  const current = abcBpm(abc);
  if (!current || !(bpm > 0)) return abc;
  const factor = [0.5, 1, 2].reduce((best, f) => (Math.abs(Math.log(current / (bpm * f))) < Math.abs(Math.log(current / (bpm * best))) ? f : best), 1);
  const tempo = Math.round(bpm * factor);
  return abc.replace(/^(Q:\s*(?:[^=\n]*=)?\s*)\d+/m, `$1${tempo}`);
}

/** Takt aus M: als Zähler wie bei ACE-Step ("4/4" -> "4", "6/8" -> "6", "C" -> "4") */
export function abcTimeSignature(abc: string): string | null {
  const m = header(abc, "M");
  if (m === "C") return "4";
  if (m === "C|") return "2";
  return /^(\d+)\s*\//.exec(m)?.[1] ?? null;
}

/** Metadaten des fertigen Songs aus der Antwort von yue-server (Wiedergabe-Anfrage mit Partitur und Codes). */
export function yue2Meta(p: Yue2Params, reply: Record<string, unknown>, style: string): SongResultMeta {
  const abc = typeof reply.abc === "string" ? reply.abc : "";
  const codes = typeof reply.semantic_tokens === "string" ? reply.semantic_tokens.split(",").filter((c) => c.trim()).length : 0;
  return {
    bpm: p.abc && p.bpm ? p.bpm : abcBpm(abc),
    keyscale: abcKey(abc),
    timesignature: abcTimeSignature(abc),
    duration: codes ? Math.round((codes / YUE2_FRAME_RATE) * 10) / 10 : p.duration || null,
    vocal_language: isInstrumental(p.lyrics) ? null : p.vocal_language || null,
    lyrics: isInstrumental(p.lyrics) ? null : p.lyrics,
    caption: style,
    abc: abc || null,
  };
}
