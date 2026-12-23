# YuE2 als zweite Engine

YuE2 (m-a-p, Sept. 2026) läuft in SONIQ als optionale zweite Engine neben ACE-Step. Zuerst entstand sie als Prototyp auf
dem Branch `prototype/yue2`. Dieses Dokument hält die Messungen von damals fest und beschreibt den Einbau.

## Aufbau

- **Engine:** [yue2.cpp](https://github.com/ServeurpersoCom/yue2.cpp), vom selben Entwickler wie acestep.cpp, MIT.
  - Der Server ähnelt acestep.cpp: `POST /synth` liefert eine Job-ID, dazu `GET /job`, `/health`, `/props` und `--device`.
  - Revision `9887792`, festgelegt in `scripts/common.sh` (`YUE2_REV`).
- **Modelle:** [Serveurperso/YuE2-GGUF](https://huggingface.co/Serveurperso/YuE2-GGUF), per SHA-256 geprüft.
  - `YuE2-3B-Q8_0.gguf` (3,8 GB)
  - `YuE2-Vae-F32.gguf` (0,5 GB)
  - Ablage in `models/yue2/`.
- **Lizenz der Gewichte:** CC BY-NC 4.0 mit Erlaubnis für Kreative.
  - Privatpersonen, Kreative und Musiker dürfen die Songs auch verkaufen.
  - Firmen brauchen eine eigene Lizenz.

```bash
./install.command --yue2   # yue2.cpp bauen (Metal), Modelle laden; start startet danach auch yue-server (Port 8087)
node scripts/yue2-compare.mjs --presets tulsa_shuffle,retro_soul --soniq http://127.0.0.1:8765
```

`yue2-compare.mjs` schickt eingebaute Vorlagen an beide Engines und schreibt Folgendes in `tmp/yue2-compare/`:

- `index.html` mit Playern und Zeiten
- die Partitur, die YuE2 geschrieben hat
- `results.json`

ACE-Step läuft dabei über eine SONIQ-Instanz, also mit derselben Pipeline wie in der App.

## Messung (2026-12-21, M2 Pro, 32 GB)

Bedingungen:
- Seed 42, volle Länge der Vorlage.
- ACE-Step `dea01b4` mit SFT-Modell, LM 4B und `--keep-loaded`.
- YuE2 Q8_0, `cot full`, 32 Schritte, ohne `--keep-loaded`.

| Vorlage | YuE2 Zeit | YuE2 Audio | ACE-Step Zeit | ACE-Step Audio |
|---|---|---|---|---|
| tulsa_shuffle | 554 s | 165 s (an der Länge abgeschnitten) | 254 s | 165 s |
| retro_soul | 460 s | 135 s (eigenes Ende) | 250 s | 180 s |
| grunge_electric | 602 s | 167 s (eigenes Ende) | 215 s | 180 s |
| jazz_trio (instrumental) | 475 s | 141 s | 300 s | 150 s |

**YuE2 braucht etwa 3,4× Echtzeit, ACE-Step 1,2–2×.**

So teilt sich die Zeit bei YuE2 auf (Beispiel tulsa_shuffle, 165 s Audio):

| Stufe | Zeit | Anmerkung |
|---|---|---|
| Partitur (ABC) | 21 s | |
| Semantische Codes | 59 s | etwa 14 ms je Code, 25 Codes pro Sekunde |
| Flow Matching (NAR) | 446 s | 14 s je Schritt; wächst stärker als linear mit der Länge |
| VAE | etwa 3 s | |

Im ersten Lauf nach dem Start war die AR-Stufe fünfmal langsamer: 67 statt 14 ms je Token, vermutlich durch den Kaltstart.

Speicher: yue-server belegte 4,2 GB RSS, ACE-Step 2 GB. Beide liefen nebeneinander ohne Probleme.

## Beobachtungen

- **Länge:** `duration` ist bei YuE2 eine Obergrenze. Das Modell beendet den Song oft früher, bei retro_soul nach 135 statt 180 s.
  - Wer eine feste Länge braucht, kommt mit ACE-Step besser zurecht.
  - Bei kurzer `duration` (30 s) bricht YuE2 den Song einfach ab, weil die Partitur trotzdem für den ganzen Song geschrieben wird.
- **Instrumental:** YuE2 hat dafür keinen Schalter. Mit leeren Lyrics und dem Tag `instrumental` schrieb es bei jazz_trio trotzdem 33 Töne in die Gesangsstimme.
  - Das offizielle Agent-Skill verschiebt dafür die Melodie in die Instrumentalstimme. Das wäre der saubere Weg.
- **Steuerung:** BPM, Tonart und Takt werden nicht als Parameter übergeben. Sie stehen in der Partitur (`Q:`, `K:`, `M:`).
  - SONIQ könnte Tempo und Tonart setzen, indem es den Kopf der Partitur vorgibt oder die geplante Partitur nachbearbeitet. Das ist ungetestet.
- **Lautheit:** YuE2 normalisiert auf den Spitzenpegel. Das ergab −10,9 bis −14,2 LUFS, bei ACE-Step −12,0 bis −15,5 LUFS. Für einen fairen Hörvergleich gleich laut abspielen.

## Einbau

- **Backend**
  - `infrastructure/yue2-engine.ts`: zweite `MusicEngine`, `generate` und `transcribe` (Partitur einer Aufnahme,
    `POST /transcribe`); Spuren, Repaint und Analyse lehnt sie ab.
  - `infrastructure/job-client.ts`: Job-API, die ace-server und yue-server teilen.
  - `domain/yue2-request.ts`: baut die Anfrage (Stil mit Sprache bzw. `instrumental`, Lyrics mit großgeschriebenen
    Abschnitten, `cot full`, `peak_clip 0`) und liest Tempo, Tonart und Takt aus dem Kopf der Partitur.
  - `GenerationService`: nimmt mit `engine: "yue2"` ganze Songs und Cover an. Der Worker lässt fehlende Lyrics vorher
    vom Sprachmodell von ACE-Step schreiben.
  - **Cover** (`services/yue2-cover.ts`): yue-server schreibt die Partitur der Vorlage (SheetSage2 auf MERT, Modelle
    in `YUE2_COVER_FILES`, yue-server mit `--transcriber`). Der Transkriptor schreibt `Q:` oft im doppelten Tempo
    (`L:1/16`, `Q:1/4=180` für 85 BPM); `abcWithTempo` setzt das Tempo aus Formular bzw. Bibliothek ein und behält
    das Verhältnis. Nähe 1 schickt nur die Melodie (`cot melody`), ab 2 die Partitur mit Akkorden (`cot full`).
    Test: Cover einer 30-s-Ballade (Bb-Dur, 70 BPM) als Folk-Song in 86 s (Partitur 11 s), Tonart und Tempo wie das
    Original. Synchron zum Original ist es nicht (siehe die Pipeline in docs/levo2.md), das braucht ein Cover nicht.
    **Instrumental-Cover** (`domain/abc-instrumental.ts`): Die Gesangsmelodie wandert in die Instrumentenstimme, und
    Strophe und Refrain heißen `% interlude`, sonst singt YuE2 Fantasiesilben. Ohne Lyrics im Feld erfindet das
    Sprachmodell von ACE-Step einen Text; auf dem Mac liest SONIQ ihn aus dem Original (`macos/speech-to-lyrics.swift`).
  - Die Wartezeit-Schätzung lernt pro Engine eine eigene Rate.
- **Server**
  - Installationen aus dem Repo: `start` startet yue-server, wenn `engine/yue2.cpp/build/yue-server` und
    `models/yue2/` da sind; `stop` beendet ihn.
  - Mac-App und Debian-Paket: Der `EngineSupervisor` startet ihn, die Modelle lädt Einstellungen › YuE2
    (`POST /api/setup/yue2`).
- **Pakete:** yue2.cpp bringt ein eigenes ggml mit `GGML_MAX_NAME=128` mit, dessen Bibliotheken dieselben Namen
  tragen wie die von ace-server. Mac-App und Debian-Paket bauen yue-server darum statisch (`-DBUILD_SHARED_LIBS=OFF`);
  auf dem Mac stecken die Metal-Shader in der Binary.
- **Oberfläche**
  - Der Engine-Schalter erscheint, sobald die Modelle da sind.
  - Bei YuE2 blendet das Formular BPM, Tonart, Takt, Iterationen, Varianz, Sampling und „Spur für Spur“ aus; bei einem
    Cover bleibt das Tempo (es geht in die Partitur).
  - In der Bibliothek zeigt die Infozeile „YuE2“. Die Partitur gibt es im ⋮-Menü als `.abc`.

## Offen

- Ob YuE2 bei diesen Vorlagen wirklich besser klingt als ACE-Step, entscheidet nur das Hören.
- Instrumental: Melodie in die Instrumentalstimme verschieben, wie es das offizielle Agent-Skill macht.
- Tempo und Tonart bei ganzen Songs vorgeben, indem SONIQ den Kopf der Partitur setzt (beim Cover geschieht das schon
  für das Tempo).
- Optional das BF16-Modell (7,2 GB) als Wahl in den Einstellungen.
- Windows.
