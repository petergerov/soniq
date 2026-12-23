# MiniMax-Music3 als fünfte Engine

Im Formular unter **Engine** › **MiniMax-Music3**: ganze Songs mit Gesang nach Beschreibung und Lyrics. Klingt heller als
ACE-Step über Stable Audio, rechnet aber sehr lange.

## Einrichten

`./install.command --minimax` (oder die Frage im Installer mit y beantworten, sie kommt ab 24 GB Speicher) baut das
Programm und lädt das Modell (8 GB, SHA-256 geprüft). Nur in der lokalen Mac-Installation. Ist das Modell schon da,
bleibt die Engine bei jedem weiteren Lauf dabei.

**Lizenz:** MiniMax-Music3 Community License, frei bis 20 Mio. US-Dollar Jahresumsatz; kommerzielle Produkte müssen
„MiniMax-Music3“ sichtbar in der Oberfläche zeigen (darum heißt die Engine so). Man muss sie selbst annehmen, darum fragt
der Installer und lädt mit `--yes` allein nichts. Wer SONIQ damit für andere bereitstellt, muss nach Punkt 4 der Lizenz
Schutzmaßnahmen gegen Missbrauch einrichten; der Text liegt in `models/minimax-music3/LICENSE`.

## Aufbau

- **Programm:** `audiocpp_cli` aus audio.cpp (dieselbe Revision wie MIDI-Export und Stable Audio, eigener Build in
  `engine/audio.cpp/build/minimax-music3`). Kein Server, ein Aufruf je Song (`infrastructure/audiocpp-run.ts`, gemeinsam
  mit Stable Audio). Zeitlimit mindestens 300 Minuten.
- **Modell:** Q4-Paket aus `audio-cpp/MiniMax-Music3-GGUF` in `models/minimax-music3/` (`MINIMAX_FILES` in
  `scripts/common.sh`).
- **Backend:** `domain/minimax-request.ts`, `infrastructure/minimax-engine.ts`, `infrastructure/minimax-install.ts`;
  `engine: "minimax"` in `POST /api/generate`.
- **Prompt:** Stil und Idee, dazu Tempo und Tonart, falls gewählt. Leere Lyrics schreibt vorher das Sprachmodell von
  ACE-Step.
- **Lyrics:** Jede Marke steht auf einer eigenen Zeile. Text hinter einer Marke (`[Verse] Hello`) wirft audio.cpp weg,
  darum trennt SONIQ ihn vorher ab.
- **Länge:** höchstens 5 Minuten. Die Angabe ist ein Höchstwert, das Modell darf früher enden.
- Ergebnis 44,1 kHz Stereo. Cover, Abschnitte und Spuren macht ACE-Step.

## Messung (M2 Pro, 32 GB, Metal, Q4, 30 Schritte)

| 60 s Musik | MiniMax-Music3 | Stable Audio + ACE-Step |
|---|---|---|
| Rechenzeit | 880 s (ohne `flow_uncond_interval` 1156 s) | rund 4 Minuten |
| Verstandene Wörter, Pop-Rock | 40 von 47 (ohne: 39) | 43 von 47 |
| Verstandene Wörter, Deep House | 36 von 44 | 44 von 44 |
| 99,9 % der Energie bis | 17 kHz | 11 kHz |

Speicher in der Spitze 9,7 GB (`peak memory footprint`), 12 GB belegt. Deep House und Speicher
sind ohne `flow_uncond_interval` gemessen. Je Stil ein Versuch, keine Bewertung nach Gehör.

- **Instrumental** (`[Instrumental]` als Lyrics): In einem Versuch mit 30 s lag in 6 von 25 Sekunden etwas in der
  Gesangsspur, ohne erkennbare Wörter. Für Instrumentals sind ACE-Step und Stable Audio die bessere Wahl.
- **`flow_uncond_interval=3`** ist eingeschaltet: derselbe Rock-Song (gleicher Seed) 24 % schneller, Wellenform fast
  gleich (Korrelation 0,997).
- **`flow_chunk_hop_frames=150` nicht verwenden:** audio.cpp empfiehlt es als Beschleunigung, lässt damit aber das Ende
  weg (`chunk_starts` in `pipeline.cpp`): 8 statt 10 s, 26 statt 30 s.
