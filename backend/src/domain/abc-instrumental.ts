// Partitur für ein Instrumental: Die Gesangsmelodie wandert in die Instrumentenstimme. Sonst singt YuE2 sie bei einem
// Cover ohne Lyrics mit Fantasiesilben. Reine Funktionen.
//
// Auch die Abschnitte heißen dann "interlude": Unter "% verse" und "% chorus" singt YuE2 selbst ohne eine Gesangsnote.
// Gemessen (je zwei Seeds, 40 s): Gesangsspur -24 dB mit den alten Namen, unter -74 dB mit "interlude".
//
// Aufbau der Partitur (yue2.cpp): Blöcke aus "V: Vocal" und "V: Ins" mit gleich vielen Takten, Akkorde ("Em") stehen in
// der Gesangsstimme. "Z4" sind vier Takte Pause.

const NOTE = /[_^=]*[A-Ga-g][,']*/;
/** Pausenlängen, wie sie der Transkriptor schreibt */
const RESTS = [16, 12, 8, 6, 4, 3, 2, 1];

/** Takte einer Zeile, "Z4" als vier einzelne "Z" */
function bars(line: string): string[] {
  return line.split("|").slice(0, -1).flatMap((bar) => {
    const rest = /^\s*Z(\d*)\s*$/.exec(bar);
    return rest ? Array<string>(Number(rest[1] || 1)).fill("Z") : [bar];
  });
}

function hasNotes(bar: string): boolean {
  return NOTE.test(bar.replace(/"[^"]*"/g, ""));
}

function rest(length: number): string {
  let out = "";
  for (const r of RESTS) for (; length >= r; length -= r) out += r === 1 ? "z" : `z${r}`;
  return out;
}

/** Gesangstakt ohne Noten: Akkorde bleiben an ihrer Stelle, dazwischen Pausen gleicher Länge */
function silenced(bar: string): string {
  return bar.split(/("[^"]*")/).map((part) => {
    if (part.startsWith('"')) return part;
    const events = part.match(/(?:[_^=]*[A-Ga-g][,']*|z)\d*\/?\d*-?/g) ?? [];
    const lengths = events.map((e) => /(\d*)(\/?\d*)-?$/.exec(e)!);
    if (lengths.some((m) => m[2])) return events.map((e) => e.replace(NOTE, "z").replace("-", "")).join("");
    return rest(lengths.reduce((sum, m) => sum + Number(m[1] || 1), 0));
  }).join("");
}

function withoutChords(bar: string): string {
  return bar.replace(/"[^"]*"/g, "").replace(/-\s*$/, "");
}

/** Lange Pausen wieder zusammenfassen: "Z|Z|Z|" -> "Z3|" */
function joinBars(list: readonly string[]): string {
  return `${list.join("|")}|`.replace(/Z(?:\|Z)+(?=\|)/g, (run) => `Z${run.split("|").length}`);
}

/** Abschnitte ohne Gesang, sie behalten ihren Namen */
const UNSUNG = /^%\s*(intro|outro|interlude|silence)\b/i;

export function instrumentalAbc(abc: string): string {
  const lines = abc.split("\n").map((line) => (/^%\s*\w/.test(line) && !UNSUNG.test(line) ? "% interlude" : line));
  let vocalLine = -1, voice = "";
  for (const [i, line] of lines.entries()) {
    const v = /^V:\s*(\S+)/.exec(line);
    if (v) {
      voice = v[1]!;
      continue;
    }
    if (!line.trimEnd().endsWith("|")) continue;
    if (voice === "Vocal") {
      vocalLine = i;
    } else if (voice === "Ins" && vocalLine >= 0) {
      const sung = bars(lines[vocalLine]!), played = bars(line);
      // Passen die Takte nicht zusammen, bleibt das Instrument, wie es ist; gesungen wird trotzdem nichts
      if (sung.length === played.length) {
        lines[i] = joinBars(played.map((bar, n) => (hasNotes(sung[n]!) && !hasNotes(bar) ? withoutChords(sung[n]!) : bar)));
      }
      lines[vocalLine] = joinBars(sung.map((bar) => (hasNotes(bar) ? silenced(bar) : bar)));
      vocalLine = -1;
    }
  }
  if (vocalLine >= 0) lines[vocalLine] = joinBars(bars(lines[vocalLine]!).map((bar) => (hasNotes(bar) ? silenced(bar) : bar)));
  return lines.join("\n");
}
