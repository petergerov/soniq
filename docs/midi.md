# MIDI-Export mit MuScriptor

⋮ › Download bietet zwei Wege:

- **MIDI (aus dem Mix)** gibt es bei jedem fertigen Song. MuScriptor hört den ganzen Song und ordnet die Noten selbst den
  Instrumenten zu. Schneller, aber es fehlen mehr Noten, vor allem Gesang und Bass.
- **MIDI (aus den Spuren)** schreibt die hörbaren Spuren des Mixers einzeln. Genauer, braucht aber fertige Spuren.

Vorbild ist
[YuE2-Studio](https://github.com/timoncool/YuE2-Studio), das dafür ebenfalls MuScriptor in audio.cpp benutzt.

## Aufbau

- **Modell:** [MuScriptor](https://github.com/muscriptor/muscriptor) von Kyutai und Mirelo, Medium (307 M Parameter,
  F32-GGUF 1,2 GB aus `audio-cpp/audio.cpp-gguf`, `MUSCRIPTOR_FILES` in `scripts/common.sh`). Lizenz der Gewichte
  CC BY-NC 4.0: darum wie LeVo 2 nur in der lokalen Installation (`install.command`), nicht in Mac-App und Paketen.
- **Programm:** `audiocpp_cli` aus [audio.cpp](https://github.com/0xShug0/audio.cpp) (Apache 2.0, feste Revision
  `AUDIOCPP_REV`), gebaut nur mit MuScriptor (`-DAUDIOCPP_MODEL_SET=custom -DAUDIOCPP_MODELS=muscriptor`), auf dem Mac
  mit Metal, ohne OpenMP (Apple-clang bringt es nicht mit). Kein Server: je Spur ein Aufruf mit
  `--request-option instruments=…` und der Ereignisliste als JSON.
- **Backend**
  - `infrastructure/muscriptor.ts` startet das Programm, immer nur einen Aufruf zugleich.
  - `domain/muscriptor.ts`: welche Instrumente in welcher Spur gesucht werden (Bass nur Bass, Gesang nur Stimme, der
    Rest von Demucs alles außer Schlagzeug, Bass und Stimme; FX gar nicht), General-MIDI-Programme, Filter.
  - `domain/midi-file.ts` schreibt die Datei (Typ 1, 480 PPQ, Dirigentenspur mit Tempo und Takt des Songs, ohne
    Angabe 120 BPM und 4/4).
  - `services/midi-service.ts` (`GET /api/songs/:id/midi`) fügt die Spuren zusammen und legt die Noten jeder Spur in
    `data/midi-cache/<Spur-ID>-<Modell>.json` ab: ein zweiter Download oder eine andere Version einer Spur rechnet nur
    das Neue.
  - Aus dem Mix (`?source=mix`): ein Aufruf ohne Vorgabe der Instrumente, eine MIDI-Spur je erkanntem Instrument. Gleiche
    Noten zur selben Zeit fallen nur innerhalb einer Familie weg (E- und Kontrabass), denn Klavier und Geige können sie
    wirklich zusammen spielen. MP3 wird vorher zu WAV. Zwischenspeicher `mix-<Song-ID>-<Größe>-<Änderungszeit>-<Modell>.json`.
- **Oberfläche:** Der Eintrag „aus den Spuren“ erscheint bei Songs mit fertigen Spuren, „aus dem Mix“ bei allen, wenn `midi_available` gesetzt ist. Während
  MuScriptor rechnet, zeigt die Zeile „MIDI wird geschrieben … m:ss“.

## Messung (M2 Pro, Metal, Medium)

| Song | Spuren | Zeit |
|---|---|---|
| LeVo-2-Song 2:18, Demucs 4 Spuren (44,1 kHz) | Bass 19 s, Drums 16 s, Gesang 20 s, Rest 36 s | 1,5 min |
| LeVo-2-Song 0:20, 6 Spuren | alle zusammen | 35 s |
| YuE2-Ballade 0:30, 6 Spuren | alle zusammen | 18 s |

Small (103 M) war beim Bass gleich schnell und beim Schlagzeug gut doppelt so schnell; Medium ist die Vorgabe wie bei
YuE2-Studio.

## Mix und Spuren im Vergleich (Medium, Noten nach den Filtern)

| Song | Weg | Zeit | Schlagzeug | Bass | Gesang |
|---|---|---|---|---|---|
| ACE-Step 2:00, Demucs 4 Spuren | Mix | 59 s | 475 | 71 | 78 |
| | Spuren | 41 s | 650 | 340 | 219 |
| ACE-Step-Cover 2:28, Demucs 6 Spuren | Mix | 114 s | 788 | 330 | 0 |
| | Spuren | 389 s | 1471 | 694 | 339 |

Mehr Noten heißt nicht automatisch richtiger (Übersprechen), beide Wege wurden nicht nach Gehör bewertet. Gitarre
findet der Mix-Weg viel, sie zieht aber offenbar auch Noten anderer Instrumente an.

## Beobachtungen

- Auf sauberen Demucs-Spuren passt es gut: Bass 383 Noten im Bereich 34–65, Schlagzeug auf GM-Noten (Kick 36,
  Snare 38, Hi-Hat 42), Gesang 46–74.
- **Schleifen:** Gierig dekodiert wiederholt MuScriptor manchmal dieselbe Note hundertfach zum selben Zeitpunkt (Länge 0),
  ähnlich der Schleife beim Verstehen von ACE-Step. Solche Noten und genaue Wiederholungen fallen weg.
- **Übersprechen:** Weil in der Bass-Spur nur Bass gesucht wird, schreibt es Reste anderer Instrumente als sehr hohen
  Bass (bis Tonhöhe 104). Bass behält nur 23–67, Stimme 36–86. Bei einer neu erzeugten Bass-Version blieben so 165
  statt 1454 Noten.
- Stumme Spuren (z. B. Schlagzeug einer Ballade, −74 dBFS) liefern keine Noten und fehlen im MIDI.
- `do_sample` vermeidet die Schleife auch, ist aber zufällig und beim Bass nicht besser; vorab auf 44,1 oder 16 kHz
  umzurechnen ändert das Ergebnis, ohne es klar zu verbessern.

## Offen

- Bei YuE2-Songs zusätzlich MIDI direkt aus der Partitur (ABC), exakt und ohne Modell.
- Anschlagstärke: MuScriptor liefert keine, alle Noten haben 96.
- Mac-App und Linux (die Lizenz erlaubt es nur für die lokale Installation).
