// Aus der Spracherkennung (Zeilen mit Zeiten) Lyrics fürs Formular machen. Reine Funktionen.

export interface SpeechLine {
  start: number;
  end: number;
  text: string;
}

export interface SpeechResult {
  language: string;
  /** 0 … 1, Mittel über alle Zeichen */
  confidence: number;
  lines: SpeechLine[];
}

/** Nach so viel Pause beginnt ein neuer Abschnitt */
const SECTION_PAUSE = 5;
/**
 * Darunter gilt die Aufnahme als ohne (verständlichen) Gesang. Gemessen: Instrumentals nichts oder 0,27, gesungene Songs
 * 0,47 bis 0,66.
 */
const MIN_CONFIDENCE = 0.4;
const MIN_WORDS = 8;

export function lyricsFromSpeech(result: SpeechResult): string {
  const lines = result.lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim().replace(/[.,;]+$/, "") })).filter((l) => l.text);
  const words = lines.reduce((n, l) => n + l.text.split(" ").length, 0);
  // Sprachen ohne Leerzeichen (Japanisch, Chinesisch): Zeichen zählen
  const enough = words >= MIN_WORDS || lines.reduce((n, l) => n + l.text.length, 0) >= MIN_WORDS * 5;
  if (result.confidence < MIN_CONFIDENCE || !enough) return "";
  const out: string[] = [];
  for (const [i, line] of lines.entries()) {
    if (i === 0) out.push("[Verse]");
    else if (line.start - lines[i - 1]!.end > SECTION_PAUSE) out.push("", "[Verse]");
    out.push(line.text);
  }
  return out.join("\n");
}
