# LeVo 2 (Large): dritte Engine neben ACE-Step und YuE2

LeVo 2 (SongGeneration 2, Tencent AI Lab) läuft über LeVo2.cpp als dritte Engine in SONIQ, nur in der lokalen
Installation. Entstanden als Prototyp auf `prototype/levo2`. Nach dem Blindvergleich (warmer, akustischer Band-Klang
überzeugt) wurde es trotz Tempo und Lizenz eingebaut.

## Einbau

- **Installer:** `install.command` baut LeVo2.cpp immer mit (`levo2_build` in `scripts/common.sh`: Klon auf
  `LEVO2_REV`, Metal-Patch, statischer Build von `levo-cli` und `levo-render` nach `engine/levo2.cpp/build/bin`) und
  lädt die drei Modelle nach `models/levo2/` (`levo2_models`, SHA-256). Ein Stempel (`build/.soniq-stamp`: Revision
  und SHA-256 des Patches) verhindert unnötiges Neubauen.
- **Nicht in Mac-App, Debian-Paket, Arch-Skript oder Windows:** Die Lizenz erlaubt nur Forschung, Lehre und private
  Nutzung. Die Einstellungen zeigen LeVo 2 in der fertigen App nicht an.
- **Kein Server:** `Levo2Engine` (`backend/src/infrastructure/levo2-engine.ts`) startet für jeden Song nacheinander
  `levo-cli` (Tokens) und `levo-render` (Flow und VAE), liest den Fortschritt aus `--progress json` („LM 42 % · 12:34“,
  „Flow 2/5“, „VAE 3/5“) und bricht mit SIGTERM ab (nach 15 s SIGKILL). Zwischendateien liegen in `data/tmp/levo2-*`
  und werden danach gelöscht. Zeitlimit: mindestens 240 Minuten.
- **Pegel:** Der Rohmix wird auf −1 dBFS Spitze abgesenkt (Slow River Road landet so bei etwa −14 LUFS) und dann im
  gewählten Ausgabeformat gespeichert; MP3 über `mp3-codec` von acestep.cpp.
- **Formular:** Engine „LeVo 2“ erscheint, sobald Programme und Modelle da sind. Wie bei YuE2 nur ganze Songs, ohne
  Tempo, Tonart, Takt und die Regler von ACE-Step. Leere Lyrics schreibt vorher das Sprachmodell von ACE-Step.
- **Lyrics** (`backend/src/domain/levo2-request.ts`): Abschnittsmarken werden auf die 13 Tags von LeVo 2 abgebildet
  (Chorus/Hook/Refrain → `[chorus]`, Solo/Break/Instrumental → `[inst-medium]`, Pre-Chorus und Unbekanntes mit Text →
  `[verse]`), Regieanweisungen in Klammern fallen weg, Intro und Outro werden ergänzt. Instrumental:
  `[intro-medium] ; [inst-long] ; [inst-medium] ; [outro-medium]` (nicht gemessen).
- **Länge:** ohne Vorgabe 180 s, höchstens 270 s (Grenze von `levo-cli`); LeVo 2 endet oft früher.

## Kurzfassung des Prototyps

- **Läuft auf Metal**, aber nur mit einem kleinen Patch an LeVo2.cpp (siehe unten).
- **Sehr langsam:** 14× Echtzeit für 30 s; ein ganzer Song (138 s) brauchte 40 Minuten, also 17×.
  YuE2 braucht etwa 3,4×, ACE-Step 1,2–2×.
- **Lizenz:** nur Wissenschaft, Forschung und Lehre, „keine kommerzielle oder produktive Nutzung unter keinen
  Umständen“. Damit gehört LeVo 2 nicht in Installer, Mac-App oder Debian-Paket von SONIQ.
- Empfehlung damals: kein Einbau. Nach dem Blindvergleich doch eingebaut, nur lokal (siehe oben).

## Aufbau

- **Engine:** [LeVo2.cpp](https://github.com/ckadirt/LeVo2.cpp) (ggml, Revision `cfd1635`, 21.09.2026).
  - Getestet hat der Autor nur Linux mit CPU und CUDA (RTX 4090). macOS, Metal und Vulkan sind laut Doku „zurückgestellt“.
  - Kein Server: drei Kommandozeilen-Programme. `levo-cli` erzeugt Tokens, `levo-render` macht daraus das WAV
    (Flow mit 50 Euler-Schritten, dann VAE, 48 kHz Stereo). `levo-cantor` kann pausieren und fortsetzen.
- **Modelle:** [ckadirt/LeVo2-GGUF](https://huggingface.co/ckadirt/LeVo2-GGUF), per SHA-256 geprüft, in `models/levo2/`.
  - `LeVo2-v2-large-Q8_0.gguf` (5,3 GB, Sprachmodell Large)
  - `LeVo2-v2-flow-Q8_0.gguf` (0,8 GB)
  - `LeVo2-v2-vae-F16.gguf` (0,2 GB)
- **Lyrics:** Format von SongGeneration. Abschnitte werden mit ` ; ` getrennt, Zeilen mit `.`. Tags: `[verse]`,
  `[chorus]`, `[bridge]`, `[intro-short|medium|long]`, `[outro-…]`, `[inst-…]`, `[silence]`.

Von Hand (wie der Prototyp, ohne SONIQ):

```bash
B=engine/levo2.cpp/build/bin M=models/levo2
$B/levo-cli --model $M/LeVo2-v2-large-Q8_0.gguf --lyrics lyrics.txt --prompt "warm acoustic folk rock band, male vocals" \
  --duration 30 --output tokens.npy --backend gpu --seed 42
$B/levo-render tokens.npy --flow-model $M/LeVo2-v2-flow-Q8_0.gguf --vae-model $M/LeVo2-v2-vae-F16.gguf \
  --output out.wav --backend gpu --steps 50 --cfg 1.5 --seed 42
```

## Metal-Patch

Der erste Lauf auf Metal brach ab: `unsupported op 'DIAG_MASK_INF'`. LeVo2.cpp rechnet jeden Graphen direkt auf einem
Backend, ohne Ausweichen auf die CPU.

`scripts/patches/levo2-metal-causal-mask.patch` ersetzt `ggml_diag_mask_inf` durch eine kausale Maske, die
`ggml_soft_max_ext` als Eingabe bekommt, so wie llama.cpp es macht. Die Maske entsteht im Graphen aus
ARANGE/SUB/STEP/SCALE und braucht keinen Upload.

Prüfung:
- **CPU:** Tokens mit Patch und ohne sind bitgleich (greedy, 2 s, gleiche SHA-256).
- **Metal:** Der Testlauf von ggml (`test-backend-ops`) besteht für alle beteiligten Operationen, 2 400 Fälle.
- **Metal gegen CPU, greedy:** Der Hauptstrom stimmt überein, die beiden Detailströme (Gesang, Begleitung)
  weichen ab dem zweiten Schritt ab, und der Lauf endete nach 13 Frames. Vermutlich Rundung: Die CPU quantisiert bei
  Q8_0 auch die Aktivierungen, Metal rechnet in float. Mit Sampling (wie im Betrieb) liefen alle Längen durch.

## Messung (2026-12-21, M2 Pro, 32 GB)

Bedingungen: Large Q8_0, Flow Q8_0, VAE F16, 50 Euler-Schritte, CFG 1,5, Sampling mit Seed.

| Länge | Tokens (Sprachmodell) | Flow | VAE | Gesamt | × Echtzeit |
|---|---|---|---|---|---|
| 10 s, Metal | 126 s (500 Schritte, 5,5/s, davon ~25 s Laden) | 70 s | 98 s | 299 s | 30× |
| 30 s, Metal | 254 s (1 500 Schritte) | 70 s | 97 s | 425 s | 14× |
| 10 s, Render auf der CPU | – | 471 s | 56 s | – | – |

| Slow River Road (Tulsa Shuffle), eingestellt 165 s, Metal | 24,6 min (4 375 Schritte geplant, am Ende 2,6/s) | 6,3 min | 8,8 min | 39,8 min für 138 s | 17× |

- **Ganzer Song:** LeVo 2 beendete Slow River Road selbst nach 138 s (3 444 Frames), wie YuE2 oft vor der eingestellten
  Länge. Das Sprachmodell wird mit wachsendem Kontext langsamer: 5,8 Schritte/s am Anfang, 2,6/s gegen Ende.
  Gerendert wurde in 5 Fenstern.
- **Pegel:** Das WAV ist Float mit Spitzen bis +7,7 dBFS und −5,4 LUFS. Ein Einbau müsste es vor dem Speichern
  absenken und begrenzen, sonst übersteuert jeder normale Player.
- **Rendern** geht in Fenstern von 40 s (1 000 Frames). Ein kurzer Song kostet darum so viel wie 40 s.
  Ein 3-Minuten-Song braucht 5–6 Fenster, also etwa 15–17 Minuten.
- **Sprachmodell:** 25 Frames pro Sekunde, 2 Schritte je Frame. Ein 3-Minuten-Song braucht 9 000 Schritte,
  bei 5–6 Schritten pro Sekunde etwa 25–30 Minuten.
- **VAE** ist auf Metal langsamer als auf der CPU (98 gegen 56 s). `levo-render` rechnet Flow und VAE aber auf
  einem Backend, und der Flow ist auf der CPU fast siebenmal langsamer.
- **Speicher:** `levo-cli` 5,4 GB, `levo-render` 1,0 GB.
- **Lautheit:** 30-s-Beispiel −10,3 LUFS, 10-s-Beispiel −16,5 LUFS.

Beispiele zum Anhören (nicht im Repo): `tmp/levo2-prototype/`. Blindvergleich mit ACE-Step und YuE2, alle auf
−14 LUFS angeglichen: `tmp/engine-compare/index.html`.

## Offen

1. Den Metal-Patch upstream bei LeVo2.cpp einreichen.
2. Schnelleren VAE und Flow auf Metal (z. B. eigene Kernel für die Faltungen). Das ist Arbeit an der Engine selbst.
3. Instrumentals und Tempo-Angaben im Stil („the bpm is 90“, wie in den Beschreibungen von SongGeneration) messen.
4. Die Lizenz: Solange sie produktive Nutzung verbietet, kommt LeVo 2 nicht in Pakete von SONIQ.

Eine andere Stimme auf der LeVo-Band: ⋮ › Neu singen mit ACE-Step (siehe [stems.md](stems.md#neu-singen-mit-ace-step)).
YuE2-Gesang auf LeVo-Band funktioniert nicht, Messung ebenda.
