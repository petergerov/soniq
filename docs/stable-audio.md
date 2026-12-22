# Stable Audio 3 als vierte Engine

Im Formular unter **Engine** › **Stable Audio**: schnelle Instrumentals; bei **Song** singt ACE-Step darüber. Modell ist
[Stable Audio 3 Medium](https://huggingface.co/stabilityai/stable-audio-3-medium) von Stability AI. Large gibt es nicht
zum Herunterladen, nur über die API von Stability; darum ist es kein Teil von SONIQ.

## Einrichten

`./install.command --stable-audio` (oder die Frage im Installer mit y beantworten) baut das Programm und lädt das Modell
(3,6 GB, SHA-256 geprüft). Nur in der lokalen Mac-Installation. Ist das Modell schon da, bleibt die Engine bei jedem
weiteren Lauf dabei.

**Lizenz:** Stability AI Community License, auch kommerziell frei bis 1 Mio. US-Dollar Jahresumsatz. Man muss sie selbst
annehmen, darum fragt der Installer und lädt mit `--yes` allein nichts.

## Aufbau

- **Programm:** `audiocpp_cli` aus audio.cpp (dieselbe Revision wie beim MIDI-Export, eigener Build in
  `engine/audio.cpp/build/stable-audio`, nur `stable_audio`). Kein Server, ein Aufruf je Song.
- **Modell:** `stable-audio-3-medium-q8_0.gguf` aus `audio-cpp/audio.cpp-gguf` in `models/stable-audio/`.
- **Backend:** `domain/stable-audio-request.ts` (Prompt, Länge, Metadaten), `infrastructure/stable-audio-engine.ts`,
  `infrastructure/stable-audio-install.ts`; `engine: "stable"` in `POST /api/generate`.
- **Prompt:** Stil und Idee, dazu „instrumental“, Tempo und Tonart, falls gewählt. Prompts nur auf Englisch.
- **Formular:** ohne Erzeugung, LoRA, Takt, Iterationen und Sampling. Komposition, Lyrics und Stimme gibt es nur, wenn das
  Spuren-Modell da ist.
- Ergebnis 44,1 kHz Stereo mit 16 Bit; 24 und 32 Bit als Ausgabeformat füllen nur auf. Fertige Stücke lassen sich mit
  ACE-Step weiterbearbeiten (Abschnitt neu erzeugen geprüft, Ergebnis dann 48 kHz).

## Mit Gesang (`services/stable-vocals.ts`)

Stable Audio kann nicht singen. Bei **Song** macht ein Auftrag drei Schritte:

1. Fehlen Lyrics, Tempo oder Tonart, plant sie das Sprachmodell von ACE-Step. Band und Stimme bekommen dieselben Angaben.
2. Stable Audio spielt die Band. Teile der Beschreibung, die vom Gesang handeln, bleiben weg (`bandCaption`).
3. Das Spuren-Modell von ACE-Step singt darüber (`lego`, hört die Band). Der Mix ist die Summe, immer WAV mit 48 kHz.

Im Mixer liegen danach die Band („Sonstiges“) und der Gesang als eigene Spuren.

Vorversuch mit je 60 s und dem XL-Modell: rund 4 Minuten für den Gesang (ein ganzer ACE-Step-Song: 2 Minuten). Die
Spracherkennung von macOS verstand fast den ganzen Text, 81 % (Rock) und 89 % (Deep House) der gesungenen Töne lagen in
der Tonart der Band (Zufall 58 %). Die Band kennt den Aufbau des Texts nicht: Der Gesang begann trotz `[Intro]` fast
sofort und endete nach etwa 40 s, weil der Text zu Ende war. Für die gewählte Länge also genug Text schreiben.

Ende-zu-Ende-Test mit je 30 s: etwa 2 Minuten je Song. Von sechs verschiedenen Songs (mit dem Vorversuch) war einer
unverständlich, mit demselben Seed wieder, mit zwei anderen Seeds nicht. Lieber zwei Versionen erzeugen.

**MIDI:** „Aus den Spuren“ enthält nur den Gesang, denn „Sonstiges“ lässt der Export aus. Mit Band: „Aus dem Mix“.

## Messung (M2 Pro, 32 GB, Metal, Q8, 8 Schritte)

| 60 s Musik | ACE-Step XL (50 Schritte) | Stable Audio 3 Medium |
|---|---|---|
| Rock, 100 BPM | 117 s | 21 s (erster Start) |
| Jazz, 84 BPM | 107 s | 12 s |
| Deep House, 122 BPM | 101 s | 12 s |

3 Minuten Rock: 32 s. Speicher in der Spitze etwa 3,3 GB. Das Tempo aus dem Prompt traf es in allen drei Stücken
ungefähr (Autokorrelation: 100, 84, 122–124,5 BPM), die Tonart ist nicht geprüft. Beim Jazz lag fast alle Energie unter
4 kHz (ACE-Step 13 kHz). Je Prompt nur ein Versuch, keine Bewertung nach Gehör.
