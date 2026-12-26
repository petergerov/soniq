#!/bin/bash
# SONIQ – Installer für macOS.
# Prüft den Mac, installiert was fehlt, lädt das passende Modell und startet die App.
# Kann jederzeit erneut gestartet werden (z. B. nach "git pull"): Erledigtes wird übersprungen.
#
# Optionen:  --yes        keine Rückfragen, Empfehlung übernehmen
#            --lm SIZE    Sprachmodell erzwingen: 0.6B, 1.7B oder 4B
#            --xl         zusätzlich das XL-Klangmodell laden (5,3 GB, in den Einstellungen wählbar)
#            --stems      zusätzlich das Spuren-Modell laden (2,5 GB: Herauslösen, Ersetzen, neue Spuren)
#            --xl-stems   zusätzlich das XL-Spuren-Modell laden (5,3 GB, in den Einstellungen wählbar)
#            --yue2       zusätzlich die zweite Engine YuE2 bauen und laden (5,3 GB mit den Modellen für Cover, im Formular unter „Engine“)
#            --stable-audio  zusätzlich die vierte Engine Stable Audio 3 bauen und laden (3,6 GB, nur Instrumentals; wer das
#                         angibt, nimmt die Stability AI Community License an)
#            --minimax    zusätzlich die fünfte Engine MiniMax-Music3 bauen und laden (8 GB, sehr langsam; wer das angibt,
#                         nimmt die MiniMax-Music3 Community License an)
#            --no-start   App am Ende nicht starten
#
# Immer dabei: die dritte Engine LeVo 2 (LeVo2.cpp, 6,3 GB, im Formular unter „Engine“). Ihre Lizenz erlaubt nur
# Forschung und private Nutzung, darum gibt es sie nur in dieser lokalen Installation, nicht in Mac-App oder Paket.
# Ebenso der MIDI-Export mit MuScriptor (audio.cpp, Modell 1,2 GB, Lizenz CC BY-NC 4.0): ⋮ › Download › MIDI.
source "$(dirname "$0")/scripts/common.sh"
cd "$ROOT" || exit 1

AUTO=0; START=1; LM_SIZE=""; XL=0; STEMS=0; XL_STEMS=0; YUE2=0; STABLE_AUDIO=0; MINIMAX=0
while [ $# -gt 0 ]; do
  case "$1" in
    --yes) AUTO=1 ;;
    --no-start) START=0 ;;
    --xl) XL=1 ;;
    --stems) STEMS=1 ;;
    --xl-stems) XL_STEMS=1 ;;
    --yue2) YUE2=1 ;;
    --stable-audio) STABLE_AUDIO=1 ;;
    --minimax) MINIMAX=1 ;;
    --lm) LM_SIZE="$2"; shift ;;
  esac
  shift
done

abbruch() {
  echo ""; echo "✗ $1"
  [ "$AUTO" = 1 ] || read -n 1 -s -r -p "Press any key to close..."
  exit 1
}
schritt() { echo ""; echo "▸ $1"; }
ja() {   # Rückfrage mit Enter = ja
  [ "$AUTO" = 1 ] && return 0
  local a; read -r -p "$1 [Enter = yes, n = no] " a
  [ -z "$a" ] || [[ "$a" =~ ^[jJyY] ]]
}

mkdir -p "$DATA"
echo "═══════════════════════════════════════════"
echo "  SONIQ · Installation"
echo "═══════════════════════════════════════════"

# --- 1. Mac prüfen ------------------------------------------------------------
schritt "Checking Mac"
ARCH=$(uname -m)
CHIP=$(sysctl -n machdep.cpu.brand_string 2>/dev/null)
RAM_GB=$(( $(sysctl -n hw.memsize) / 1073741824 ))
FREE_GB=$(df -g "$ROOT" | awk 'NR==2 {print $4}')
echo "  Chip:        $CHIP ($ARCH)"
echo "  Memory:      $RAM_GB GB"
echo "  macOS:       $(sw_vers -productVersion)"
echo "  Free disk space: $FREE_GB GB"

if [ "$ARCH" != "arm64" ]; then
  echo ""
  echo "  Note: Intel Mac. Only Apple Silicon (M1 or newer) has been tested; it may be very slow."
  ja "  Continue anyway?" || abbruch "Cancelled."
fi

# --- 2. Modellgröße wählen ------------------------------------------------------
if   [ "$RAM_GB" -lt 12 ]; then EMPF="0.6B"
elif [ "$RAM_GB" -lt 24 ]; then EMPF="1.7B"
else                            EMPF="4B"
fi
# Schon eingerichtet (auch über Einstellungen › Sprachmodell): diese Wahl ist die Vorgabe
EMPF_TEXT="recommended"
ALT_LM=$(sed -n 's/^LM_FILE=acestep-5Hz-lm-\(.*\)-Q8_0\.gguf$/\1/p' "$CONF" 2>/dev/null | tail -1)
case "$ALT_LM" in 0.6B|1.7B|4B) EMPF="$ALT_LM"; EMPF_TEXT="as before" ;; esac
if [ -z "$LM_SIZE" ]; then
  LM_SIZE="$EMPF"
  if [ "$AUTO" != 1 ]; then
    echo ""
    echo "  Language model (plans structure, tempo, key; bigger = better songs, more memory):"
    echo "    1) 0.6B  – 0.7 GB, for 8 GB RAM"
    echo "    2) 1.7B  – 2.0 GB, for 16 GB"
    echo "    3) 4B    – 4.5 GB, from 24 GB"
    read -r -p "  Choice [Enter = $EMPF $EMPF_TEXT] " a
    case "$a" in 1) LM_SIZE="0.6B" ;; 2) LM_SIZE="1.7B" ;; 3) LM_SIZE="4B" ;; esac
  fi
fi
case "$LM_SIZE" in 0.6B|1.7B|4B) ;; *) abbruch "Unknown model size: $LM_SIZE (allowed: 0.6B, 1.7B, 4B)" ;; esac
LM_FILE="acestep-5Hz-lm-${LM_SIZE}-Q8_0.gguf"
echo "  → Language model $LM_SIZE, sound model SFT (high quality)"

# Optional: XL-Klangmodell (4 statt 2 Mrd. Parameter). Ist es schon da, bleibt es; sonst nur auf Wunsch.
XL_FILE=$(echo "$MODEL_FILES" | grep 'xl-sft' | cut -d: -f1)
[ -f "$MODELS/$XL_FILE" ] && XL=1
if [ "$XL" != 1 ] && [ "$AUTO" != 1 ]; then
  echo ""
  echo "  Sound model XL (optional extra, 5.3 GB): better sound quality according to the developers,"
  echo "  but takes about twice as long and needs more memory. The smaller model stays the default;"
  echo "  you can pick XL afterwards in the app settings."
  [ "$RAM_GB" -lt 16 ] && echo "  Not recommended with $RAM_GB GB RAM."
  read -r -p "  Download XL as well? [Enter = no, y = yes] " a
  [[ "$a" =~ ^[yY] ]] && XL=1
fi
[ "$XL" = 1 ] && echo "  → plus XL sound model"

# Optional: Spuren-Modell (Base) für einzelne Spuren. Ist es schon da, bleibt es; sonst nur auf Wunsch.
STEMS_FILE=$(echo "$MODEL_FILES" | grep 'v15-base' | cut -d: -f1)
[ -f "$MODELS/$STEMS_FILE" ] && STEMS=1
if [ "$STEMS" != 1 ] && [ "$AUTO" != 1 ]; then
  echo ""
  echo "  Track model (optional extra, 2.5 GB): extract, replace and add single tracks"
  echo "  from a song, or replace instruments in your own recording. Without it these features stay greyed out."
  read -r -p "  Download the track model as well? [Enter = no, y = yes] " a
  [[ "$a" =~ ^[yY] ]] && STEMS=1
fi
[ "$STEMS" = 1 ] && echo "  → plus track model"
# Optional: XL-Spuren-Modell. Nur mit --xl-stems; ist es schon da, bleibt es.
XL_STEMS_FILE=$(echo "$MODEL_FILES" | grep 'xl-base' | cut -d: -f1)
[ -f "$MODELS/$XL_STEMS_FILE" ] && XL_STEMS=1
[ "$XL_STEMS" = 1 ] && echo "  → plus XL track model"
# Optional: zweite Engine YuE2. Sind ihre Modelle schon da, bleibt sie (und wird bei Bedarf neu gebaut).
yue2_models_present && YUE2=1
if [ "$YUE2" != 1 ] && [ "$AUTO" != 1 ]; then
  echo ""
  echo "  YuE2 (optional second engine, 5.3 GB): writes a score first and then sings it, often more natural vocals,"
  echo "  but takes about twice as long. Whole songs only. License: CC BY-NC 4.0 with a creator permission."
  read -r -p "  Download YuE2 as well? [Enter = no, y = yes] " a
  [[ "$a" =~ ^[yY] ]] && YUE2=1
fi
[ "$YUE2" = 1 ] && echo "  → plus YuE2"
# Stable Audio 3: ist das Modell schon da, bleibt es; sonst nur auf Wunsch (Lizenz selbst annehmen)
[ -f "$STABLE_AUDIO_MODELS/${STABLE_AUDIO_FILES%%:*}" ] && STABLE_AUDIO=1
if [ "$STABLE_AUDIO" != 1 ] && [ "$AUTO" != 1 ]; then
  echo ""
  echo "  Stable Audio 3 Medium (optional engine, 3.6 GB): about 12 s per minute of music on an M2 Pro; ACE-Step adds the vocals."
  echo "  Stability AI Community License (free up to 1 million US dollars annual revenue):"
  echo "  https://huggingface.co/stabilityai/stable-audio-3-medium"
  read -r -p "  Accept the license and download Stable Audio as well? [Enter = no, y = yes] " a
  [[ "$a" =~ ^[yY] ]] && STABLE_AUDIO=1
fi
[ "$STABLE_AUDIO" = 1 ] && echo "  → plus Stable Audio 3 Medium"
# MiniMax-Music3: ebenso
[ -f "$MINIMAX_MODELS/language_model_q4_0.gguf" ] && MINIMAX=1
if [ "$MINIMAX" != 1 ] && [ "$AUTO" != 1 ] && [ "$RAM_GB" -ge 24 ]; then
  echo ""
  echo "  MiniMax-Music3 (optional engine, 8 GB): whole songs with vocals, but very slow (about 15 min per minute of music on an M2 Pro)."
  echo "  MiniMax-Music3 Community License (free up to 20 million US dollars annual revenue; commercial products must show the name):"
  echo "  https://huggingface.co/audio-cpp/MiniMax-Music3-GGUF"
  read -r -p "  Accept the license and download MiniMax-Music3 as well? [Enter = no, y = yes] " a
  [[ "$a" =~ ^[yY] ]] && MINIMAX=1
fi
[ "$MINIMAX" = 1 ] && echo "  → plus MiniMax-Music3"
echo "  → plus LeVo 2 (third engine; its license allows research and private use only, no commercial use)"
echo "  → plus MuScriptor for MIDI export (1.2 GB; license CC BY-NC 4.0, no commercial use)"

# Benötigte Dateien (Name:MB:SHA-256 aus common.sh): die drei festen, das gewählte Sprachmodell, auf Wunsch XL und Spuren-Modell
FILES=$(echo "$MODEL_FILES" | grep -v 'acestep-5Hz-lm-\|xl-sft\|v15-base\|xl-base' ; echo "$MODEL_FILES" | grep "^$LM_FILE:")
[ "$XL" = 1 ] && FILES=$(echo "$FILES"; echo "$MODEL_FILES" | grep 'xl-sft')
[ "$STEMS" = 1 ] && FILES=$(echo "$FILES"; echo "$MODEL_FILES" | grep 'v15-base')
[ "$XL_STEMS" = 1 ] && FILES=$(echo "$FILES"; echo "$MODEL_FILES" | grep 'xl-base')
NEED_MB=0
for e in $FILES; do
  IFS=: read -r f mb _ <<< "$e"
  [ -f "$MODELS/$f" ] || NEED_MB=$(( NEED_MB + mb ))
done
for e in $DEMUCS_FILES; do   # Demucs (Stem Separation) gehört immer dazu
  IFS=: read -r f mb _ <<< "$e"
  [ -f "$MODELS/demucs/$f" ] || NEED_MB=$(( NEED_MB + mb ))
done
for e in $DEMUCS_COREML_FILES; do   # ebenso als Core ML (gezippt; entpackt etwa anderthalbmal so groß)
  IFS=: read -r f mb _ <<< "$e"
  [ -f "$MODELS/demucs/${f%.zip}/Manifest.json" ] || NEED_MB=$(( NEED_MB + mb * 5 / 2 ))
done
if [ "$YUE2" = 1 ]; then
  for e in $YUE2_FILES; do
    IFS=: read -r f mb _ <<< "$e"
    [ -f "$YUE2_MODELS/$f" ] || NEED_MB=$(( NEED_MB + mb ))
  done
fi
for e in $LEVO2_FILES; do
  IFS=: read -r f mb _ <<< "$e"
  [ -f "$LEVO2_MODELS/$f" ] || NEED_MB=$(( NEED_MB + mb ))
done
for e in $MUSCRIPTOR_FILES; do
  IFS=: read -r f mb _ <<< "$e"
  [ -f "$MUSCRIPTOR_MODELS/$f" ] || NEED_MB=$(( NEED_MB + mb ))
done
if [ "$STABLE_AUDIO" = 1 ]; then
  for e in $STABLE_AUDIO_FILES; do
    IFS=: read -r f mb _ <<< "$e"
    [ -f "$STABLE_AUDIO_MODELS/$f" ] || NEED_MB=$(( NEED_MB + mb ))
  done
fi
if [ "$MINIMAX" = 1 ]; then
  for e in $MINIMAX_FILES; do
    IFS=: read -r f mb _ <<< "$e"
    [ -f "$MINIMAX_MODELS/$f" ] || NEED_MB=$(( NEED_MB + mb ))
  done
fi
NEED_GB=$(( (NEED_MB + 1023) / 1024 + 3 ))   # + Build, Node.js und etwas Platz für Songs
echo "  Download: $(( (NEED_MB + 1023) / 1024 )) GB · about $NEED_GB GB free space needed in total"
[ "$FREE_GB" -ge "$NEED_GB" ] || abbruch "Not enough disk space: $FREE_GB GB free, about $NEED_GB GB needed."
ja "  Start installation?" || abbruch "Cancelled."

# --- 3. Werkzeuge -------------------------------------------------------------
schritt "Apple developer tools (compiler, git)"
if ! xcode-select -p >/dev/null 2>&1; then
  xcode-select --install >/dev/null 2>&1
  abbruch "An Apple window opens to install the developer tools. Please confirm there, then run 'install' again."
fi
echo "  present"

schritt "Node.js (runs the web app)"
case "$ARCH" in arm64) NODE_PLAT="darwin-arm64" ;; *) NODE_PLAT="darwin-x64" ;; esac
installiere_node "$NODE_PLAT" || abbruch "Node.js could not be installed. Running install again resumes the download."

schritt "Building the app"
"$(node_bin)" "$ROOT/scripts/build-frontend.mjs" || abbruch "The app could not be built. Check the internet connection and run install again."

schritt "cmake (to build the model server)"
if ! command -v cmake >/dev/null 2>&1; then
  CMAKE_URL=${CMAKE_MAC%:*}; CMAKE_SHA=${CMAKE_MAC##*:}
  mkdir -p "$ROOT/runtime"
  curl -L --fail --progress-bar -o "$ROOT/runtime/cmake.tar.gz" "$CMAKE_URL" || abbruch "cmake could not be downloaded."
  [ "$(shasum -a 256 "$ROOT/runtime/cmake.tar.gz" | cut -d' ' -f1)" = "$CMAKE_SHA" ] \
    || { rm -f "$ROOT/runtime/cmake.tar.gz"; abbruch "Checksum of cmake does not match."; }
  rm -rf "$ROOT/runtime/cmake" && mkdir -p "$ROOT/runtime/cmake"
  tar -xzf "$ROOT/runtime/cmake.tar.gz" -C "$ROOT/runtime/cmake" --strip-components 1 || abbruch "cmake could not be unpacked."
  rm -f "$ROOT/runtime/cmake.tar.gz"
fi
cmake --version | head -1

# --- 4. Modellserver (acestep.cpp) ---------------------------------------------
schritt "Model server acestep.cpp (${ACESTEP_REV:0:7})"
acestep_checkout || abbruch "Could not switch acestep.cpp to version ${ACESTEP_REV:0:7}."

if acestep_built "$ENGINE/build"; then
  echo "  already built"
else
  echo "  building (takes a few minutes) …"
  ( cd "$ENGINE" && ./buildcpu.sh ) > "$DATA/build.log" 2>&1 || abbruch "Build failed, details in data/build.log"
  acestep_stamp > "$ENGINE/build/.soniq-stamp"
  echo "  done"
fi
engine_rpath

# --- 4b. Stem Separation: demucs.cpp (auf dem Mac mit Accelerate, ohne Zusatzpakete) ----
schritt "Stem separation demucs.cpp (${DEMUCS_REV:0:7})"
demucs_build > "$DATA/demucs-build.log" 2>&1 || abbruch "Building demucs.cpp failed, details in data/demucs-build.log"
# Dazu Demucs als Core ML (GPU), neben den Programmen von demucs.cpp; ohne Xcode-Kommandozeilenwerkzeuge bleibt demucs.cpp
demucs_coreml_build "$DEMUCS_DIR/build" >> "$DATA/demucs-build.log" 2>&1 \
  || echo "  Demucs on the GPU (Core ML) could not be built, details in data/demucs-build.log; demucs.cpp is used instead."
# Lyrics beim Cover aus dem Original lesen (Spracherkennung von macOS, ab macOS 26); ohne sie fehlt nur der Knopf
speech_build > "$DATA/speech-build.log" 2>&1 || true
echo "  done"

# --- 4c. Zweite Engine YuE2: yue2.cpp (optional) ----------------------------------
if [ "$YUE2" = 1 ]; then
  schritt "Second engine YuE2 yue2.cpp (${YUE2_REV:0:7})"
  if yue2_current "$YUE2_DIR/build/yue-server"; then
    echo "  already built"
  else
    echo "  building (takes a few minutes) …"
    laeuft "$YUE_PORT" && kill $(lsof -i :"$YUE_PORT" -sTCP:LISTEN -t) 2>/dev/null   # alter Server läuft noch
    yue2_build "$YUE2_DIR/build" > "$DATA/yue2-build.log" 2>&1 || abbruch "Building yue2.cpp failed, details in data/yue2-build.log"
    echo "  done"
  fi
  engine_rpath
fi

# --- 4d. Dritte Engine LeVo 2: LeVo2.cpp mit Metal-Patch ---------------------------
schritt "Third engine LeVo 2 LeVo2.cpp (${LEVO2_REV:0:7})"
echo "  building if needed (takes a few minutes) …"
levo2_build > "$DATA/levo2-build.log" 2>&1 || abbruch "Building LeVo2.cpp failed, details in data/levo2-build.log"
echo "  done"

# --- 4e. MIDI-Export: MuScriptor in audio.cpp --------------------------------------
schritt "MIDI export MuScriptor audio.cpp (${AUDIOCPP_REV:0:7})"
echo "  building if needed (takes a few minutes) …"
muscriptor_build > "$DATA/muscriptor-build.log" 2>&1 || abbruch "Building audio.cpp failed, details in data/muscriptor-build.log"
echo "  done"

# --- 4f. Vierte Engine Stable Audio 3 (nur auf Wunsch), ebenfalls audio.cpp --------
if [ "$STABLE_AUDIO" = 1 ]; then
  schritt "Fourth engine Stable Audio 3 audio.cpp (${AUDIOCPP_REV:0:7})"
  echo "  building if needed (takes a few minutes) …"
  stable_audio_build > "$DATA/stable-audio-build.log" 2>&1 || abbruch "Building audio.cpp for Stable Audio failed, details in data/stable-audio-build.log"
  echo "  done"
fi

# --- 4g. Fünfte Engine MiniMax-Music3 (nur auf Wunsch), ebenfalls audio.cpp --------
if [ "$MINIMAX" = 1 ]; then
  schritt "Fifth engine MiniMax-Music3 audio.cpp (${AUDIOCPP_REV:0:7})"
  echo "  building if needed (takes a few minutes) …"
  minimax_build > "$DATA/minimax-build.log" 2>&1 || abbruch "Building audio.cpp for MiniMax-Music3 failed, details in data/minimax-build.log"
  echo "  done"
fi

# --- 5. Modelle -----------------------------------------------------------------
schritt "Downloading models"
mkdir -p "$MODELS"
NEW_MODELS=0
for e in $FILES; do
  IFS=: read -r f _ sha <<< "$e"
  if [ -f "$MODELS/$f" ]; then echo "  ✓ $f"; continue; fi
  echo "  ↓ $f"
  curl -L --fail -C - --progress-bar -o "$MODELS/$f.part" "$HF_BASE/$f" \
    || abbruch "Downloading $f failed. Running install again resumes the download."
  echo "    verifying checksum …"
  if [ "$(shasum -a 256 "$MODELS/$f.part" | cut -d' ' -f1)" != "$sha" ]; then
    rm -f "$MODELS/$f.part"
    abbruch "Checksum of $f does not match. The file was deleted; running install again downloads it anew."
  fi
  mv "$MODELS/$f.part" "$MODELS/$f"
  NEW_MODELS=1
done
echo "  Demucs (stem separation):"
demucs_models || abbruch "Downloading the Demucs models failed. Running install again resumes the download."
demucs_coreml_models || abbruch "Downloading the Demucs Core ML model failed. Running install again resumes the download."
if [ "$YUE2" = 1 ]; then
  echo "  YuE2 (second engine):"
  yue2_models || abbruch "Downloading the YuE2 models failed. Running install again resumes the download."
fi
echo "  LeVo 2 (third engine):"
levo2_models || abbruch "Downloading the LeVo 2 models failed. Running install again resumes the download."
echo "  MuScriptor (MIDI export):"
muscriptor_models || abbruch "Downloading the MuScriptor model failed. Running install again resumes the download."
if [ "$STABLE_AUDIO" = 1 ]; then
  echo "  Stable Audio 3 (fourth engine):"
  stable_audio_models || abbruch "Downloading the Stable Audio model failed. Running install again resumes the download."
fi
if [ "$MINIMAX" = 1 ]; then
  echo "  MiniMax-Music3 (fifth engine):"
  minimax_models || abbruch "Downloading MiniMax-Music3 failed. Running install again resumes the download."
fi
# Der Modellserver liest die Modellliste nur beim Start: nach neuen Modellen laufende Server beenden, ON startet sie neu.
if [ "$NEW_MODELS" = 1 ]; then
  for p in "$SYNTH_PORT" "$LM_PORT"; do laeuft "$p" && kill $(lsof -i :"$p" -sTCP:LISTEN -t) 2>/dev/null; done
  sleep 1
fi

# --- 6. Grafikchip testen ------------------------------------------------------
# Auf manchen Chips (z. B. M4) rechnet das Sprachmodell unter Metal falsch.
# Dann läuft es auf der CPU (Modus "split"), sonst reicht ein Server (Modus "single").
schritt "Testing graphics chip"
OLD_MODE=""; OLD_LM=""; OLD_REV=""
[ -f "$CONF" ] && { OLD_MODE=$(sed -n 's/^MODE=//p' "$CONF"); OLD_LM=$(sed -n 's/^LM_FILE=//p' "$CONF"); OLD_REV=$(sed -n 's/^TESTED_REV=//p' "$CONF"); }
if [ -n "$OLD_MODE" ] && [ "$OLD_LM" = "$LM_FILE" ] && [ "${OLD_REV:0:7}" = "${ACESTEP_REV:0:7}" ]; then   # alte Installationen haben den kurzen Hash
  MODE="$OLD_MODE"
  echo "  already tested: mode $MODE"
else
  TEST_PORT=8099
  laeuft "$TEST_PORT" && abbruch "Port $TEST_PORT is in use, please try again later."
  "$ENGINE/build/ace-server" --host 127.0.0.1 --port "$TEST_PORT" --models "$MODELS" --max-batch 1 \
    > "$DATA/selftest.log" 2>&1 &
  TEST_PID=$!
  for _ in $(seq 1 120); do curl -s "http://127.0.0.1:$TEST_PORT/health" >/dev/null && break; sleep 0.5; done
  echo "  Trial run of the language model on Metal (can take 1–2 minutes) …"
  if "$(node_bin)" $NODE_FLAGS "$ROOT/backend/src/cli/selftest.ts" "$TEST_PORT" "$LM_FILE"; then MODE=single; else MODE=split; fi
  kill "$TEST_PID" 2>/dev/null; wait "$TEST_PID" 2>/dev/null
  echo "  → mode $MODE"
fi
cat > "$CONF" <<EOF
MODE=$MODE
LM_FILE=$LM_FILE
TESTED_REV=$ACESTEP_REV
EOF

# --- 7. Start-/Stopp-Symbole ----------------------------------------------------
schritt "Setting up start and stop icons"
bash "$ROOT/scripts/symbole.sh"
echo "  ok"

# --- Fertig ---------------------------------------------------------------------
echo ""
echo "═══════════════════════════════════════════"
echo "  Done. Start with 'start',"
echo "  stop with 'stop'."
echo "═══════════════════════════════════════════"
if [ "$START" = 1 ]; then
  exec "$ROOT/start.command"
fi
