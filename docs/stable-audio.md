# Stable Audio 3 als vierte Engine

Im Formular unter **Engine** › **Stable Audio**: schnelle Instrumentals, ohne Gesang. Modell ist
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
- **Formular:** ohne Komposition, Lyrics, Stimme, Erzeugung, LoRA, Takt, Iterationen und Sampling. Eigene Lyrics bleiben
  erhalten und kommen beim Wechsel der Engine zurück.
- Ergebnis 44,1 kHz Stereo mit 16 Bit; 24 und 32 Bit als Ausgabeformat füllen nur auf. Fertige Stücke lassen sich mit
  ACE-Step weiterbearbeiten (Abschnitt neu erzeugen geprüft, Ergebnis dann 48 kHz).

## Messung (M2 Pro, 32 GB, Metal, Q8, 8 Schritte)

| 60 s Musik | ACE-Step XL (50 Schritte) | Stable Audio 3 Medium |
|---|---|---|
| Rock, 100 BPM | 117 s | 21 s (erster Start) |
| Jazz, 84 BPM | 107 s | 12 s |
| Deep House, 122 BPM | 101 s | 12 s |

3 Minuten Rock: 32 s. Speicher in der Spitze etwa 3,3 GB. Das Tempo aus dem Prompt traf es in allen drei Stücken
ungefähr (Autokorrelation: 100, 84, 122–124,5 BPM), die Tonart ist nicht geprüft. Beim Jazz lag fast alle Energie unter
4 kHz (ACE-Step 13 kHz). Je Prompt nur ein Versuch, keine Bewertung nach Gehör.
