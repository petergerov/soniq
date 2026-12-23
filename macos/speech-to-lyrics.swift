// Gesungenen Text einer Aufnahme erkennen, mit der Spracherkennung von macOS (SpeechTranscriber, ab macOS 26, rechnet
// auf dem Gerät). Nutzt nur Sprachen, deren Modell schon installiert ist, und lädt selbst nichts.
//
//   soniq-speech --languages            installierte Sprachen als JSON: {"languages":["en"]}
//   soniq-speech <Audiodatei> [en|de…] [--out <Datei>]  Text als JSON: {"language":"en","confidence":0.8,"lines":[{"start":1.2,"end":3.4,"text":"…"}]}
//
// Ohne Sprache hört es die Aufnahme mit jeder installierten Sprache an und nimmt die mit der höchsten Sicherheit. Steht der
// Text danach nicht in dieser Sprache, gilt er als nicht erkannt.
import AVFoundation
import Foundation
import NaturalLanguage
import Speech

struct Line: Codable { var start: Double; var end: Double; var text: String }
struct Lyrics: Codable { var language: String; var confidence: Double; var lines: [Line] }

/// So lange Pause zwischen zwei Wörtern beginnt eine neue Zeile
let linePause = 0.7

/// Ziel der Ausgabe (--out), sonst die Standardausgabe
nonisolated(unsafe) var outputPath: String?

func emit<T: Encodable>(_ value: T) throws {
  let json = try JSONEncoder().encode(value)
  if let outputPath { try json.write(to: URL(fileURLWithPath: outputPath)) } else { FileHandle.standardOutput.write(json) }
}

@available(macOS 26, *)
func installed() async -> [String: Locale] {
  var out: [String: Locale] = [:]
  for locale in await SpeechTranscriber.installedLocales {
    guard let code = locale.language.languageCode?.identifier else { continue }
    // Je Sprache eine Variante; bei Englisch die amerikanische, sonst die erste
    if out[code] == nil || locale.identifier(.bcp47) == "en-US" { out[code] = locale }
  }
  return out
}

/// Ist der Text wirklich in dieser Sprache? Fehlt das Modell der gesungenen Sprache, schreibt ein anderes nach Gehör mit
/// („Guten Melgen, die zonne schein“ als Englisch) und ist sich dabei recht sicher.
func isWritten(_ lyrics: Lyrics, in code: String) -> Bool {
  // Zeile für Zeile, nach Länge gewichtet: „Oh, oh, oh“ und „La, la, la“ täuschen sonst über den ganzen Text
  var matching = 0, total = 0
  for line in lyrics.lines {
    let recognizer = NLLanguageRecognizer()
    recognizer.processString(line.text)
    let words = Set(line.text.lowercased().split { !$0.isLetter })
    guard words.count >= 4 || line.text.count >= 20, let language = recognizer.dominantLanguage else { continue }
    total += words.count
    if language.rawValue.prefix(2) == code.prefix(2) { matching += words.count }
  }
  return total == 0 || matching * 2 >= total
}

@available(macOS 26, *)
func transcribe(_ url: URL, _ code: String, _ locale: Locale) async throws -> Lyrics {
  let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [],
                                      attributeOptions: [.audioTimeRange, .transcriptionConfidence])
  let analyzer = SpeechAnalyzer(modules: [transcriber])
  let file = try AVAudioFile(forReading: url)
  let reader = Task { () -> Lyrics in
    var lines: [Line] = [], weighted = 0.0, letters = 0.0
    for try await result in transcriber.results {
      var fresh = true   // jedes Ergebnis (meist ein Satz) beginnt eine Zeile
      for run in result.text.runs {
        let text = String(result.text[run.range].characters)
        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { continue }
        let n = Double(text.count)
        weighted += (run.transcriptionConfidence ?? 0) * n
        letters += n
        let start = run.audioTimeRange?.start.seconds ?? lines.last?.end ?? 0
        let end = run.audioTimeRange?.end.seconds ?? start
        if fresh || lines.isEmpty || start - lines[lines.count - 1].end > linePause {
          lines.append(Line(start: start, end: end, text: text))
          fresh = false
        } else {
          lines[lines.count - 1].text += text
          lines[lines.count - 1].end = end
        }
      }
    }
    return Lyrics(language: code, confidence: letters > 0 ? weighted / letters : 0, lines: lines)
  }
  if let last = try await analyzer.analyzeSequence(from: file) {
    try await analyzer.finalizeAndFinish(through: last)
  } else {
    await analyzer.cancelAndFinishNow()
  }
  return try await reader.value
}

@main struct Main {
  static func main() async {
    do {
      var args = Array(CommandLine.arguments.dropFirst())
      if let i = args.firstIndex(of: "--out"), i + 1 < args.count {
        outputPath = args[i + 1]
        args.removeSubrange(i...(i + 1))
      }
      guard let first = args.first else { throw NSError(domain: "usage: soniq-speech --languages | <audio> [language]", code: 2) }
      guard #available(macOS 26, *) else {
        if first == "--languages" { try emit(["languages": [String]()]); return }
        throw NSError(domain: "needs macOS 26", code: 3)
      }
      let locales = await installed()
      if first == "--languages" { try emit(["languages": locales.keys.sorted()]); return }
      let wanted = args.count > 1 ? locales.filter { $0.key == args[1] } : locales
      var best = Lyrics(language: "", confidence: 0, lines: [])
      for (code, locale) in wanted.sorted(by: { $0.key < $1.key }) {
        let found = try await transcribe(URL(fileURLWithPath: first), code, locale)
        if !found.lines.isEmpty, isWritten(found, in: code), best.lines.isEmpty || found.confidence > best.confidence { best = found }
      }
      try emit(best)
    } catch {
      FileHandle.standardError.write(Data("\(error)\n".utf8))
      exit(1)
    }
  }
}
