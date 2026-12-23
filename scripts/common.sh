# Gemeinsame Einstellungen für Install, Start und Stopp. Wird per "source" eingebunden.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENGINE="$ROOT/engine/acestep.cpp"
MODELS="$ROOT/models"             # GGUF-Modelle, getrennt vom Modellserver
DATA="$ROOT/data"
CONF="$DATA/engine.conf"          # vom Installer geschrieben: MODE, LM_FILE

PORT=8765         # Web-App
SYNTH_PORT=8085   # ace-server Synthese (Metal)
LM_PORT=8086      # ace-server Sprachmodell (nur im Modus "split", auf CPU)

# Getestete acestep.cpp-Version (voller Commit-Hash); neuere könnten die API ändern.
ACESTEP_REPO="https://github.com/ServeurpersoCom/acestep.cpp"
ACESTEP_REV="dea01b490beb0a58dfd6d4b8d37bfb8392236176"
# Eigene Änderung daran: die Analyse (/understand) schreibt höchstens so viel Text, wie zur Songlänge passt, und bricht
# ab, wenn sie sich wiederholt. Jeder Build von acestep.cpp wendet ihn an (acestep_checkout, Stempel acestep_stamp).
ACESTEP_PATCH="scripts/patches/acestep-understand-budget.patch"
# Modelle: feste Revision des Hugging-Face-Repos, Dateien werden nach dem Download per SHA-256 geprüft.
HF_BASE="https://huggingface.co/Serveurperso/ACE-Step-1.5-GGUF/resolve/666ac70204440867d8c01ba4b119cc79c95b370a"
# Datei:Größe in MB:SHA-256. xl-sft ist das optionale XL-Klangmodell (nur auf Wunsch geladen), lm-* wird nach Auswahl geladen,
# v15-base ist das optionale Spuren-Modell (lego/extract/complete für Einzelspuren, siehe newfeatures.md),
# xl-base das optionale XL-Spuren-Modell (4 Mrd. Parameter, in den Einstellungen wählbar).
MODEL_FILES="vae-BF16.gguf:340:0599862ac5d15cd308e1d2e368373aea6c02e25ebd1737ad4a4562a0901b0ef8
Qwen3-Embedding-0.6B-Q8_0.gguf:780:972f23255e46adfe744a0eb9a0039f3c63988f65753b0968d776e8b27168c321
acestep-v15-sft-Q8_0.gguf:2550:17f1984e48aaab27b3eb8ccbf0b754a6656e677884c60ea7003845cfc0059b70
acestep-v15-xl-sft-Q8_0.gguf:5060:d7b06fadab214375ef5ebcfa44bf4a10489ea364b119f5b9ecbcd870408bdab9
acestep-v15-base-Q8_0.gguf:2550:10329f321010cedc3571c24b6371d002ce49238f48be47def4a1c76bf27ee150
acestep-v15-xl-base-Q8_0.gguf:5306:45d05b88ccbfa0ea27208ea618d7f0749b2be040b457cfa661d37646ea39f207
acestep-5Hz-lm-0.6B-Q8_0.gguf:710:bdaf9e292d4470f31c19cafeaca1b74936a114667e3a85e5d33b65247e9908ec
acestep-5Hz-lm-1.7B-Q8_0.gguf:1980:726f99a82f050b32ebc5c5e36acaa9d7acd06bfe5e579a62b00e0d0d6d0b7ec6
acestep-5Hz-lm-4B-Q8_0.gguf:4460:972f91147a167f0c041f1b158d67985a82c0f6a852e68cdf70e46030cf08b1bc"

# Node.js-Laufzeit der Web-App (portabel in runtime/node, vom Installer geladen und per SHA-256 geprüft).
# Datei:SHA-256 je Plattform. Das Backend läuft ohne Build direkt aus backend/src (TypeScript).
NODE_VERSION="24.21.0"
NODE_DIR="$ROOT/runtime/node"
NODE_FILES="node-v24.21.0-darwin-arm64.tar.gz:bed7eea5325e1108f32ce5228ddd6a5f0f08a499ee42aa7442aea583702f6057
node-v24.21.0-darwin-x64.tar.gz:1462cb3b3046b815cf8ea436d3da450ec1a9f11dac7e5a46b0ada5305d7e8097
node-v24.21.0-linux-x64.tar.xz:fd8e59d5a511510f6a298afb548f18c7d2b1be404d8b4a27d94fbe49f56cb2d6
node-v24.21.0-linux-arm64.tar.xz:6ad1325edbdb5649c379b75a237147a666c95d4f9ae8d340fef2d1575d289ad2"
# cmake zum Bauen des Modellservers auf dem Mac (nur geladen, wenn keins installiert ist)
CMAKE_MAC="https://github.com/Kitware/CMake/releases/download/v3.31.9/cmake-3.31.9-macos-universal.tar.gz:eb9d0b2b6a5b900e2f5811326a86ea393a146e4cb2384d15512c226e9c98f8bf"
# Stem Separation mit Demucs: demucs.cpp (MIT, feste Revision) und die ggml-Gewichte von htdemucs_ft (4 Spuren, beste
# Qualität) und htdemucs_6s (mit Gitarre und Klavier), im Modellordner unter demucs/. Datei:Größe in MB:SHA-256.
DEMUCS_REPO="https://github.com/sevagh/demucs.cpp"
DEMUCS_REV="f1206e9adeea103aef4a636b9e62297cf1f8e34e"
DEMUCS_DIR="$ROOT/engine/demucs.cpp"
DEMUCS_HF="https://huggingface.co/datasets/Retrobear/demucs.cpp/resolve/8f58ac0491bbea657275bcd3e38af1ab3a27bfc9"
DEMUCS_FILES="ggml-model-htdemucs-6s-f16.bin:55:09704f4ceae204e56e77d5eefd6ac71d7275be81fd507e6913371d59abcee856
ggml-model-htdemucs_ft_drums-4s-f16.bin:84:cda268755cc80deb5f4616a99f9d09f26bc5ce3882aa35e0bc504708a12604bb
ggml-model-htdemucs_ft_bass-4s-f16.bin:84:e6ded215aa15fb4eff7a37f3a51fd596ee17c94ae0ddb7ef3f2f6ecf8b86cdb5
ggml-model-htdemucs_ft_other-4s-f16.bin:84:cbc315571584d512e7853c9d40a499182393a7f4155cb8723a9040a685c2435b
ggml-model-htdemucs_ft_vocals-4s-f16.bin:84:19186500a45a551a034d96e9500415ebe73c8bd570bf55337ddc8cc8f53a9120"
# Zweite Engine YuE2 (optional): yue2.cpp (MIT, feste Revision, vom Autor von acestep.cpp) mit eigenem Server auf
# YUE_PORT. Gewichte unter CC BY-NC 4.0 mit Erlaubnis für Kreative (m-a-p/YuE2-3B): Privatleute und Musiker dürfen die
# Songs verwerten, Firmen brauchen eine Lizenz. Modelle im Modellordner unter yue2/. Datei:Größe in MB:SHA-256.
YUE2_REPO="https://github.com/ServeurpersoCom/yue2.cpp"
YUE2_REV="9887792c0d7af899b25719e2dbc8d770532eba89"
YUE2_DIR="$ROOT/engine/yue2.cpp"
YUE2_HF="https://huggingface.co/Serveurperso/YuE2-GGUF/resolve/e630f2b8f6aedf8254c3186438633c1b5eeaf80a"
YUE2_FILES="YuE2-3B-Q8_0.gguf:3810:41121ce97786d7795a325bcf123ca196956c03bb252c9e75384cfc1f2fc19e6b
YuE2-Vae-F32.gguf:530:93e49dfb1970e89ad64cacb17cf13b5d05f6bb30ef7ed3adae3050bcb728638a"
# Für Cover mit YuE2: der Transkriptor SheetSage2 (schreibt die Partitur einer Aufnahme) und MERT, auf dem er sitzt.
# Lädt der Installer mit --yue2 dazu; ohne sie bleibt YuE2 nutzbar, nur ohne Cover. Erst SheetSage2 (--transcriber).
YUE2_COVER_FILES="SheetSage2-Q8_0.gguf:106:95d8fa8761753b4833782a52b68d5c0afa3bd3cfbc03d3dcbbf8ded0c13f611e
MERT-v2-FullSong-Q8_0.gguf:902:35a6032ec7e8123c02becdefc7bfe10a3adb33faa8a1951dc0af864b4494b8ef"
YUE_PORT=8087
# Dritte Engine LeVo 2: LeVo2.cpp (ggml, feste Revision) als Kommandozeilen-Programme ohne Server, mit dem
# Metal-Patch aus scripts/patches. Gewichte (Tencent SongGeneration 2, Large) nur für Wissenschaft, Forschung und
# Lehre, keine kommerzielle oder produktive Nutzung: darum nur in der lokalen Installation (install.command), nicht in
# der Mac-App und nicht im Debian-Paket. Modelle im Modellordner unter levo2/. Datei:Größe in MB:SHA-256.
LEVO2_REPO="https://github.com/ckadirt/LeVo2.cpp"
LEVO2_REV="cfd1635beb5ab400b1c8780a7cfd8eb0629bcafe"
LEVO2_DIR="$ROOT/engine/levo2.cpp"
LEVO2_HF="https://huggingface.co/ckadirt/LeVo2-GGUF/resolve/9d7b5746fdc74fdc80f85295e7b6c783be3703da"
LEVO2_FILES="LeVo2-v2-large-Q8_0.gguf:5311:0b17c5d662d99de8e9de0607e1bc779c30e87389b922683217a128678fa7656f
LeVo2-v2-flow-Q8_0.gguf:836:9e27b8d060edd8b57b8c3033b14260de5cfa08cde8e3c58532a3ce439bfced3a
LeVo2-v2-vae-F16.gguf:169:23e5b11558ae332fbe216d9a06775884469fcbf32236c26ab52defa18c5c8398"
# MIDI-Export: MuScriptor (Kyutai und Mirelo, schreibt Noten mehrerer Instrumente aus Audio) im Kommandozeilen-Programm
# von audio.cpp (ggml, feste Revision, nur MuScriptor gebaut). Gewichte CC BY-NC 4.0, keine kommerzielle Nutzung: darum
# wie LeVo 2 nur in der lokalen Installation. Modell (Medium, F32) im Modellordner unter muscriptor/.
AUDIOCPP_REPO="https://github.com/0xShug0/audio.cpp"
AUDIOCPP_REV="893a499202095857501d0e76e9a93eab956a33fb"
AUDIOCPP_DIR="$ROOT/engine/audio.cpp"
MUSCRIPTOR_HF="https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/3992b70f14da9eea86d85097c0105619177096c2/MuScriptor-Small-GGUF"
MUSCRIPTOR_FILES="muscriptor-medium-f32.gguf:1228:24302a7d9c6a78c1db2ca0d29c6e48c9fddbf35ff937f56358b0b125d2250ce9"
# Vierte Engine Stable Audio 3 Medium (Stability AI, nur Instrumentals), ebenfalls mit audio.cpp (eigener Build, nur
# stable_audio). Stability AI Community License: frei bis 1 Mio. US-Dollar Jahresumsatz, muss man selbst annehmen; darum
# nur auf Wunsch (install.command --stable-audio) und nicht in Mac-App und Paketen. Modell unter stable-audio/.
STABLE_AUDIO_HF="https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/3992b70f14da9eea86d85097c0105619177096c2/Stable-Audio-3-Medium-GGUF"
STABLE_AUDIO_FILES="stable-audio-3-medium-q8_0.gguf:3583:d239eba564bd049b6fc0b103ee51cf179dc1a836ac7904c0d50088c6d45018a3"
# Fünfte Engine MiniMax-Music3 (ganze Songs mit Gesang, sehr langsam), ebenfalls audio.cpp mit eigenem Build. MiniMax-Music3
# Community License: frei bis 20 Mio. US-Dollar Jahresumsatz, bei kommerzieller Nutzung mit sichtbarem Namen; darum nur auf
# Wunsch (install.command --minimax) und nicht in Mac-App und Paketen. Modell (Q4) mit Unterordnern unter minimax-music3/.
MINIMAX_HF="https://huggingface.co/audio-cpp/MiniMax-Music3-GGUF/resolve/46fe77f8bb395ccdbe797d784225f7b84866e7ce"
MINIMAX_FILES="LICENSE:1:b21d12df2adae59dad3fcf80c1d81492654c662342f497d9a9770198c9317e58
config.json:1:1ffcff67d916d5519d1ef9a36853232ee6bcb7e14a936623c4e85559f5dce106
config/condition_encoder.json:1:1cdea3f36506719128ae4a29cdfff74b1134e607eb4a504ce6d810568fac8263
config/language_model.json:1:34ded58fcd5e8181557f1417e76af9f3e95109a5ce113a4771fd16f8625b53c0
config/rvq_depth_decoder.json:1:b38c7f72d4b2fa8667442071f9e4a63ca5a7b5d0859e5e64ee7f79c4bc64520c
config/transformer.json:1:f60856be934127a8b8223510aff2e38a9efd8bbdbc230c3d3339b96e2cb12f00
config/vocoder.json:1:4161afd07ba7d5b949e29c8a7a005592259fba73e9110b6ece9dfd38d3489eac
tokenizer/tokenizer.json:11:b1537fa9e59a537276ecbc2e12d0438edff635a1f4a4948e679774b5feb3e610
tokenizer/tokenizer_config.json:1:1689852cc9c45010de040c8302a8acdc0d2c4c6c740dd7e9dd0a8c704e16eada
condition_encoder.gguf:96:ae4be8b6154645b0717d1928f5c195359bdee8fd025099c49954ed302257cd20
vocoder.gguf:207:5d40e6d52349d50d2aeaaaf6ba934afbf490e4cbc1ba5bb715c3133ea45cdca4
rvq_depth_decoder_q8_0.gguf:681:d5b7495fb1a7845abfeab13df829510de442fd4ea0fd55467fe9895fe8ec5db6
transformer_q4_0.gguf:1332:18d3b2461a2988f59e197ccf05dc3931663099290b42443baa2a30e4fd15e506
language_model_q4_0.gguf:5729:6f621dd636320403c03e9f755b3e2047f5754d055e0fcc6c0c444ae52ffbfa90"
SERVER_ENTRY="$ROOT/backend/src/main.ts"
NODE_FLAGS="--disable-warning=ExperimentalWarning"

# Ältere Installationen hatten die Modelle in engine/acestep.cpp/models: einmalig umziehen statt neu laden.
if [ -d "$ENGINE/models" ] && ls "$ENGINE/models"/*.gguf >/dev/null 2>&1; then
  mkdir -p "$MODELS"
  for f in "$ENGINE/models"/*.gguf; do [ -e "$MODELS/${f##*/}" ] || mv "$f" "$MODELS/"; done
fi

export PATH="$ROOT/runtime/cmake/CMake.app/Contents/bin:$HOME/.local/bin:/opt/rocm/bin:/opt/cuda/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -d "/opt/rocm/lib" ] && export LD_LIBRARY_PATH="/opt/rocm/lib:${LD_LIBRARY_PATH:-}"

laeuft() {
  if command -v lsof >/dev/null 2>&1; then
    lsof -i :"$1" -sTCP:LISTEN -t >/dev/null 2>&1
  elif command -v ss >/dev/null 2>&1; then
    ss -tlpn "sport = :$1" 2>/dev/null | grep -q LISTEN
  elif command -v fuser >/dev/null 2>&1; then
    fuser "$1"/tcp >/dev/null 2>&1
  else
    return 1
  fi
}

port_pids() {
  if command -v lsof >/dev/null 2>&1; then
    lsof -i :"$1" -sTCP:LISTEN -t 2>/dev/null || true
  elif command -v fuser >/dev/null 2>&1; then
    fuser "$1"/tcp 2>/dev/null || true
  elif command -v ss >/dev/null 2>&1; then
    (ss -tlpn "sport = :$1" 2>/dev/null | grep -oP 'pid=\K[0-9]+') || true
  fi
}

# MODE=split  -> Sprachmodell auf CPU (Port 8086), Synthese auf Metal/Vulkan/CUDA (Port 8085)
# MODE=single -> alles auf einem Server (Port 8085)
lade_conf() {   # engine.conf als key=value lesen, nicht ausführen
  MODE=split
  LM_FILE=""
  VAE_CHUNK=""
  KEEP_LOADED=""
  [ -f "$CONF" ] || return 0
  MODE=$(sed -n 's/^MODE=//p' "$CONF" | tail -1)
  LM_FILE=$(sed -n 's/^LM_FILE=//p' "$CONF" | tail -1)
  VAE_CHUNK=$(sed -n 's/^VAE_CHUNK=//p' "$CONF" | tail -1)
  KEEP_LOADED=$(sed -n 's/^KEEP_LOADED=//p' "$CONF" | tail -1)
  [ -n "$MODE" ] || MODE=split
}

# Argumente, die ace-server ($1) auf die CPU legen: acestep.cpp wählt das Gerät seit 6013134 mit --device. Ein älterer
# Build (z. B. nach git pull, bevor install lief) bricht bei der unbekannten Option ab und liest stattdessen die
# Umgebungsvariable GGML_BACKEND=CPU, deshalb setzen die Aufrufer beides; neue Builds ignorieren die Variable.
cpu_device_arg() {
  "$1" --help 2>&1 | grep -q -- "--device" && echo "--device CPU"
  return 0
}

# demucs.cpp auf DEMUCS_REV bringen (Klon, Checkout, Submodule).
demucs_checkout() {
  if [ ! -d "$DEMUCS_DIR/.git" ]; then
    mkdir -p "$(dirname "$DEMUCS_DIR")" && git clone --quiet "$DEMUCS_REPO" "$DEMUCS_DIR" || return 1
  fi
  ( cd "$DEMUCS_DIR" \
    && { git cat-file -e "$DEMUCS_REV^{commit}" 2>/dev/null || git fetch --quiet origin; } \
    && git checkout --quiet "$DEMUCS_REV" \
    && git submodule update --init --recursive --quiet )
}

# Die beiden Programme bauen (ein Modell / htdemucs_ft), sofern nötig, für diesen Rechner (-march=native).
# Weitere cmake-Optionen als Argumente (Linux: -DUSE_OPENBLAS=OFF, dann OpenMP). Ausgabe nach stdout/stderr.
demucs_build() {
  demucs_checkout || return 1
  demucs_compile "$DEMUCS_DIR/build" Release "" "$@"
}

# Release-Flags von demucs.cpp ohne -march=native. Das CMakeLists setzt sie fest, darum ein eigener Build-Typ.
DEMUCS_FAST="-Ofast -fno-unsafe-math-optimizations -freciprocal-math -fno-signed-zeros -DNDEBUG"

# Portabel für die fertigen Pakete: <Build-Ordner> <CPU-Flags, z. B. -mcpu=apple-m1> [cmake-Optionen].
# Mit Accelerate bzw. OpenBLAS gehört -DEIGEN_USE_BLAS in die Flags (das CMakeLists setzt es nur für Release).
demucs_build_portable() {
  local B="$1" flags="$2"
  shift 2
  demucs_checkout || return 1
  demucs_compile "$B" Portable "portable $flags" -DCMAKE_CXX_FLAGS_PORTABLE="$DEMUCS_FAST $flags" "$@"
}

# <Build-Ordner> <Build-Typ> <Kennung zusätzlich zur Revision> [cmake-Optionen]; baut nur, wenn sich etwas geändert hat
demucs_compile() {
  local B="$1" type="$2" stamp="$DEMUCS_REV${3:+ $3}"
  shift 3
  if [ "$(cat "$B/.soniq-rev" 2>/dev/null)" = "$stamp" ] && [ -x "$B/demucs_mt.cpp.main" ] && [ -x "$B/demucs_ft_mt.cpp.main" ]; then
    return 0
  fi
  rm -rf "$B"
  cmake -S "$DEMUCS_DIR" -B "$B" -DCMAKE_BUILD_TYPE="$type" -DCMAKE_POLICY_VERSION_MINIMUM=3.5 "$@" \
    && cmake --build "$B" --target demucs_mt.cpp.main demucs_ft_mt.cpp.main -j "$(getconf _NPROCESSORS_ONLN)" \
    && echo "$stamp" > "$B/.soniq-rev"
}

# Gewichte von Demucs nach $MODELS/demucs laden und per SHA-256 prüfen (vorhandene bleiben). Rückgabe 1 bei Fehler.
demucs_models() {
  local dir="$MODELS/demucs" e f sha
  mkdir -p "$dir"
  for e in $DEMUCS_FILES; do
    IFS=: read -r f _ sha <<< "$e"
    if [ -f "$dir/$f" ]; then echo "  ✓ $f"; continue; fi
    echo "  ↓ $f"
    curl -L --fail -C - --progress-bar -o "$dir/$f.part" "$DEMUCS_HF/$f" || return 1
    if [ "$(sha256_of "$dir/$f.part")" != "$sha" ]; then
      rm -f "$dir/$f.part"
      echo "  Checksum of $f does not match, file deleted."
      return 1
    fi
    mv "$dir/$f.part" "$dir/$f"
  done
}

# Demucs als Core ML (nur macOS, macos/demucs-coreml.swift), auf GPU oder CPU weit schneller als demucs.cpp:
# htdemucs (4 Spuren, STFT im Programm) und htdemucs_6s (STFT im Modell). Gezippte .mlpackage, entpackt nach
# $MODELS/demucs/. Datei:Größe in MB:SHA-256.
DEMUCS_COREML_BASE="https://github.com/petergerov/gig-songbook/releases/download/1.0.0"
DEMUCS_COREML_FILES="demucs_f32.mlpackage.zip:76:fceed0d92722b644ab3c7d3bad10ee387b6751b9b173d67e5b4012fc9b0800a4
demucs_6s_f32.mlpackage.zip:240:3b3f70f8c73d4c0d66000358d8e516d235a8a79887fcb776c68a5b016a5ef7e3"

# Programm für Demucs als Core ML nach <Ordner>/soniq-demucs bauen, sofern die Quelle neuer ist. [swiftc-Optionen]
demucs_coreml_build() {
  local out="$1/soniq-demucs" src="$ROOT/macos/demucs-coreml.swift"
  shift
  [ -x "$out" ] && [ "$out" -nt "$src" ] && return 0
  mkdir -p "$(dirname "$out")" && swiftc -O "$@" -o "$out" "$src"
}

# Spracherkennung für Lyrics beim Cover (macos/speech-to-lyrics.swift) nach engine/speech/ bauen, sofern die Quelle neuer
# ist. Braucht macOS 26; ohne sie fehlt nur der Knopf im Formular.
speech_build() {
  local out="$ROOT/engine/speech/soniq-speech" src="$ROOT/macos/speech-to-lyrics.swift"
  [ "$(sw_vers -productVersion 2>/dev/null | cut -d. -f1)" -ge 26 ] 2>/dev/null || return 1
  [ -x "$out" ] && [ "$out" -nt "$src" ] && return 0
  command -v swiftc >/dev/null 2>&1 || return 1
  mkdir -p "$(dirname "$out")" && swiftc -parse-as-library -O -o "$out" "$src"
}

# Core-ML-Modelle laden, per SHA-256 prüfen und nach $MODELS/demucs entpacken (vorhandene bleiben). Rückgabe 1 bei Fehler.
demucs_coreml_models() {
  local dir="$MODELS/demucs" e f sha
  mkdir -p "$dir"
  for e in $DEMUCS_COREML_FILES; do
    IFS=: read -r f _ sha <<< "$e"
    if [ -f "$dir/${f%.zip}/Manifest.json" ]; then echo "  ✓ ${f%.zip}"; continue; fi
    echo "  ↓ $f"
    curl -L --fail -C - --progress-bar -o "$dir/$f.part" "$DEMUCS_COREML_BASE/$f" || return 1
    if [ "$(sha256_of "$dir/$f.part")" != "$sha" ]; then
      rm -f "$dir/$f.part"
      echo "  Checksum of $f does not match, file deleted."
      return 1
    fi
    rm -rf "$dir/${f%.zip}" && ditto -x -k "$dir/$f.part" "$dir" && rm -rf "$dir/__MACOSX" "$dir/$f.part" || return 1
  done
}

# --- YuE2 -----------------------------------------------------------------------
YUE2_MODELS="$MODELS/yue2"

# yue2.cpp auf YUE2_REV bringen (Klon, Checkout, Submodule).
yue2_checkout() {
  if [ ! -d "$YUE2_DIR/.git" ]; then
    mkdir -p "$(dirname "$YUE2_DIR")" && git clone --quiet "$YUE2_REPO" "$YUE2_DIR" || return 1
  fi
  ( cd "$YUE2_DIR" \
    && { git cat-file -e "$YUE2_REV^{commit}" 2>/dev/null || git fetch --quiet origin; } \
    && git checkout --quiet "$YUE2_REV" \
    && git submodule update --init --recursive --quiet )
}

# Zeigt yue-server ($1) die Version YUE2_REV? (--help endet mit Code 1, darum erst einsammeln)
yue2_current() {
  local v
  v=$("$1" --help 2>&1 | head -1) || true
  [[ "$v" == *"${YUE2_REV:0:7}"* ]]
}

# yue-server nach <Build-Ordner> bauen, sofern dort nicht schon YUE2_REV liegt. [cmake-Optionen, z. B. -DGGML_VULKAN=ON]
# Auf dem Mac schaltet ggml Metal und Accelerate von selbst ein. Ausgabe nach stdout/stderr.
yue2_build() {
  local B="$1"
  shift
  yue2_current "$B/yue-server" && return 0
  yue2_checkout || return 1
  rm -rf "$B"
  cmake -S "$YUE2_DIR" -B "$B" -DCMAKE_BUILD_TYPE=Release "$@" \
    && cmake --build "$B" --config Release --target yue-server -j "$(getconf _NPROCESSORS_ONLN)"
}

# Liegen alle YuE2-Modelle im Modellordner?
yue2_models_present() {
  local e f
  for e in $YUE2_FILES; do
    IFS=: read -r f _ _ <<< "$e"
    [ -f "$YUE2_MODELS/$f" ] || return 1
  done
}

# Liegen die Modelle für Cover mit YuE2 (Transkriptor) im Modellordner?
yue2_cover_present() {
  local e f
  for e in $YUE2_COVER_FILES; do
    IFS=: read -r f _ _ <<< "$e"
    [ -f "$YUE2_MODELS/$f" ] || return 1
  done
}

# YuE2-Modelle samt denen für Cover nach $MODELS/yue2 laden und per SHA-256 prüfen (vorhandene bleiben).
# Rückgabe 1 bei Fehler.
yue2_models() {
  local e f sha
  mkdir -p "$YUE2_MODELS"
  for e in $YUE2_FILES $YUE2_COVER_FILES; do
    IFS=: read -r f _ sha <<< "$e"
    if [ -f "$YUE2_MODELS/$f" ]; then echo "  ✓ $f"; continue; fi
    echo "  ↓ $f"
    curl -L --fail -C - --progress-bar -o "$YUE2_MODELS/$f.part" "$YUE2_HF/$f" || return 1
    if [ "$(sha256_of "$YUE2_MODELS/$f.part")" != "$sha" ]; then
      rm -f "$YUE2_MODELS/$f.part"
      echo "  Checksum of $f does not match, file deleted."
      return 1
    fi
    mv "$YUE2_MODELS/$f.part" "$YUE2_MODELS/$f"
  done
}

# Argumente für yue-server ins Array YUE2_ARGS (Pfade mit Leerzeichen bleiben ganz): Adresse, Port, die beiden
# Modelle. Ohne --keep-loaded wechseln sich die Hälften des Modells und der Decoder im Speicher ab; zwischen zwei
# Songs belegt YuE2 so kaum etwas.
yue2_args() {
  local model vae
  model=$(echo "$YUE2_FILES" | sed -n '1s/:.*//p')
  vae=$(echo "$YUE2_FILES" | sed -n '2s/:.*//p')
  YUE2_ARGS=(--host 127.0.0.1 --port "$YUE_PORT" --model "$YUE2_MODELS/$model" --vae "$YUE2_MODELS/$vae")
  # Transkriptor für Cover (POST /transcribe), MERT findet yue-server daneben
  if yue2_cover_present; then
    YUE2_ARGS+=(--transcriber "$YUE2_MODELS/$(echo "$YUE2_COVER_FILES" | sed -n '1s/:.*//p')")
  fi
}

# --- acestep.cpp -----------------------------------------------------------------
# Stempel eines Builds: Revision und Patch. Steht er in <Build-Ordner>/.soniq-stamp, ist der Build aktuell.
acestep_stamp() {
  echo "$ACESTEP_REV $(sha256_of "$ROOT/$ACESTEP_PATCH")"
}

# Liegt in Build-Ordner $1 ein ace-server mit derselben Revision und demselben Patch?
acestep_built() {
  [ -x "$1/ace-server" ] && [ "$(cat "$1/.soniq-stamp" 2>/dev/null)" = "$(acestep_stamp)" ]
}

# acestep.cpp nach $ENGINE holen, auf ACESTEP_REV setzen und den Patch anwenden. Setzt vorher src/ und tools/ zurück
# (im geklonten acestep.cpp ändert dort nur dieser Patch etwas), damit er auch auf einen schon gepatchten Stand passt.
acestep_checkout() {
  if [ ! -d "$ENGINE/.git" ]; then
    mkdir -p "$(dirname "$ENGINE")" && git clone --quiet "$ACESTEP_REPO" "$ENGINE" || return 1
  fi
  ( cd "$ENGINE" \
    && git checkout --quiet -- src tools \
    && { git cat-file -e "$ACESTEP_REV^{commit}" 2>/dev/null || git fetch --quiet origin; } \
    && git checkout --quiet "$ACESTEP_REV" \
    && git submodule update --init --recursive --quiet \
    && git apply "$ROOT/$ACESTEP_PATCH" )
}

# --- LeVo 2 ---------------------------------------------------------------------
LEVO2_MODELS="$MODELS/levo2"
LEVO2_PATCH="$ROOT/scripts/patches/levo2-metal-causal-mask.patch"
LEVO2_BUILD="$LEVO2_DIR/build"

# Stempel des Builds: Revision und Patch. Ändert sich eins davon, baut levo2_build neu.
levo2_stamp() {
  echo "$LEVO2_REV $(sha256_of "$LEVO2_PATCH")"
}

# levo-cli und levo-render nach $LEVO2_BUILD/bin bauen (statisch, Metal-Bibliothek eingebettet), sofern dort nicht
# schon dieselbe Revision mit demselben Patch liegt. [cmake-Optionen] Ausgabe nach stdout/stderr.
# Metal kennt DIAG_MASK_INF nicht: der Patch gibt soft_max_ext stattdessen eine kausale Maske (auf der CPU bitgleich).
levo2_build() {
  local B="$LEVO2_BUILD"
  if [ -x "$B/bin/levo-cli" ] && [ -x "$B/bin/levo-render" ] && [ "$(cat "$B/.soniq-stamp" 2>/dev/null)" = "$(levo2_stamp)" ]; then
    return 0
  fi
  if [ ! -d "$LEVO2_DIR/.git" ]; then
    mkdir -p "$(dirname "$LEVO2_DIR")" && git clone --quiet "$LEVO2_REPO" "$LEVO2_DIR" || return 1
  fi
  # Quellen auf LEVO2_REV zurücksetzen (nur im geklonten LeVo2.cpp, dort ändert nur dieser Patch etwas), dann patchen
  ( cd "$LEVO2_DIR" \
    && git checkout --quiet -- . && git clean -fdq src \
    && { git cat-file -e "$LEVO2_REV^{commit}" 2>/dev/null || git fetch --quiet origin; } \
    && git checkout --quiet "$LEVO2_REV" \
    && git submodule update --init --recursive --quiet \
    && git apply "$LEVO2_PATCH" ) || return 1
  rm -rf "$B"
  cmake -S "$LEVO2_DIR" -B "$B" -DCMAKE_BUILD_TYPE=Release -DLEVO_BUILD_TESTS=OFF -DBUILD_SHARED_LIBS=OFF "$@" \
    && cmake --build "$B" --config Release --target levo-cli levo-render -j "$(getconf _NPROCESSORS_ONLN)" \
    && levo2_stamp > "$B/.soniq-stamp"
}

# Liegen alle LeVo-2-Modelle im Modellordner?
levo2_models_present() {
  local e f
  for e in $LEVO2_FILES; do
    IFS=: read -r f _ _ <<< "$e"
    [ -f "$LEVO2_MODELS/$f" ] || return 1
  done
}

# LeVo-2-Modelle nach $MODELS/levo2 laden und per SHA-256 prüfen (vorhandene bleiben). Rückgabe 1 bei Fehler.
levo2_models() {
  fetch_models "$LEVO2_MODELS" "$LEVO2_HF" "$LEVO2_FILES"
}

# Dateien einer Liste "name:MB:SHA-256" von BASIS nach ORDNER laden und prüfen (vorhandene bleiben). Rückgabe 1 bei Fehler.
fetch_models() {
  local dir="$1" base="$2" e f sha
  mkdir -p "$dir"
  for e in $3; do
    IFS=: read -r f _ sha <<< "$e"
    if [ -f "$dir/$f" ]; then echo "  ✓ $f"; continue; fi
    echo "  ↓ $f"
    mkdir -p "$(dirname "$dir/$f")"
    curl -L --fail -C - --progress-bar -o "$dir/$f.part" "$base/$f" || return 1
    if [ "$(sha256_of "$dir/$f.part")" != "$sha" ]; then
      rm -f "$dir/$f.part"
      echo "  Checksum of $f does not match, file deleted."
      return 1
    fi
    mv "$dir/$f.part" "$dir/$f"
  done
}

# --- audio.cpp: MIDI-Export (MuScriptor), Stable Audio 3 und MiniMax-Music3 ------------------------------------------
MUSCRIPTOR_MODELS="$MODELS/muscriptor"
AUDIOCPP_BUILD="$AUDIOCPP_DIR/build/muscriptor"
STABLE_AUDIO_MODELS="$MODELS/stable-audio"
STABLE_AUDIO_BUILD="$AUDIOCPP_DIR/build/stable-audio"
MINIMAX_MODELS="$MODELS/minimax-music3"
MINIMAX_BUILD="$AUDIOCPP_DIR/build/minimax-music3"

# audiocpp_cli mit einem MODELL (Name wie in AUDIOCPP_MODELS) nach ORDNER/bin bauen (Metal auf dem Mac, Shader eingebettet; ohne OpenMP,
# das Apple-clang nicht mitbringt), sofern dort nicht schon AUDIOCPP_REV liegt. ORDNER MODELL [cmake-Optionen] Ausgabe nach stdout.
audiocpp_build() {
  local B="$1" MODEL="$2"; shift 2
  if [ -x "$B/bin/audiocpp_cli" ] && [ "$(cat "$B/.soniq-stamp" 2>/dev/null)" = "$AUDIOCPP_REV" ]; then
    return 0
  fi
  if [ ! -d "$AUDIOCPP_DIR/.git" ]; then
    mkdir -p "$(dirname "$AUDIOCPP_DIR")" && git clone --quiet "$AUDIOCPP_REPO" "$AUDIOCPP_DIR" || return 1
  fi
  ( cd "$AUDIOCPP_DIR" \
    && { git cat-file -e "$AUDIOCPP_REV^{commit}" 2>/dev/null || git fetch --quiet origin; } \
    && git checkout --quiet "$AUDIOCPP_REV" ) || return 1
  rm -rf "$B"
  cmake -S "$AUDIOCPP_DIR" -B "$B" -DCMAKE_BUILD_TYPE=Release -DAUDIOCPP_MODEL_SET=custom -DAUDIOCPP_MODELS="$MODEL" \
      -DENGINE_ENABLE_OPENMP=OFF "$@" \
    && cmake --build "$B" --config Release --target audiocpp_cli -j "$(getconf _NPROCESSORS_ONLN)" \
    && echo "$AUDIOCPP_REV" > "$B/.soniq-stamp"
}

muscriptor_build() { audiocpp_build "$AUDIOCPP_BUILD" muscriptor "$@"; }
stable_audio_build() { audiocpp_build "$STABLE_AUDIO_BUILD" stable_audio "$@"; }
minimax_build() { audiocpp_build "$MINIMAX_BUILD" minimax_music3 "$@"; }

# Stable-Audio-Modell nach $MODELS/stable-audio laden und prüfen. Rückgabe 1 bei Fehler.
stable_audio_models() {
  fetch_models "$STABLE_AUDIO_MODELS" "$STABLE_AUDIO_HF" "$STABLE_AUDIO_FILES"
}

# MiniMax-Music3 nach $MODELS/minimax-music3 laden und prüfen. Rückgabe 1 bei Fehler.
minimax_models() {
  fetch_models "$MINIMAX_MODELS" "$MINIMAX_HF" "$MINIMAX_FILES"
}

# MuScriptor-Modell nach $MODELS/muscriptor laden und prüfen. Rückgabe 1 bei Fehler.
muscriptor_models() {
  fetch_models "$MUSCRIPTOR_MODELS" "$MUSCRIPTOR_HF" "$MUSCRIPTOR_FILES"
}

# SHA-256 einer Datei (macOS: shasum, Linux: sha256sum)
sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# CMake speichert den absoluten Build-Ordner als Suchpfad. Nach einem Umbenennen des
# Projektordners findet macOS die ggml-Bibliotheken nicht mehr, obwohl sie neben der
# Binary liegen. @loader_path sucht dort, unabhängig vom Ordnernamen.
engine_rpath() {
  [ "$(uname)" = "Darwin" ] || return 0
  command -v install_name_tool >/dev/null 2>&1 || return 0
  local dir f
  for dir in "$ENGINE/build" "$YUE2_DIR/build"; do   # acestep.cpp und YuE2 (yue2.cpp)
    [ -d "$dir" ] || continue
    for f in "$dir"/*; do
      [ -f "$f" ] || continue
      file "$f" 2>/dev/null | grep -q "Mach-O" || continue
      otool -L "$f" 2>/dev/null | grep -q "@rpath/" || continue
      otool -l "$f" 2>/dev/null | grep -q "@loader_path" && continue
      install_name_tool -add_rpath "@loader_path" "$f" || continue
      codesign --force --sign - "$f" >/dev/null 2>&1 || true
    done
  done
}

# Terminal-Fenster nach getaner Arbeit selbst schließen (macOS).
fenster_schliessen() {
  [ "$(uname)" = "Darwin" ] || return 0
  command -v osascript >/dev/null 2>&1 || return 0
  local tty_now
  tty_now=$(tty 2>/dev/null) || return 0
  (sleep 1; osascript -e "tell application \"Terminal\" to close (first window whose tty is \"$tty_now\")" >/dev/null 2>&1) &
  disown
}

# Node für die Web-App: portable Laufzeit, sonst eine installierte (ab 22.18, wegen TypeScript ohne Build).
node_bin() {
  if [ -x "$NODE_DIR/bin/node" ]; then echo "$NODE_DIR/bin/node"; return 0; fi
  command -v node >/dev/null 2>&1 || return 1
  node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' 2>/dev/null || return 1
  command -v node
}

# Lädt die portable Node-Laufzeit nach runtime/node (überspringt, wenn sie schon in der richtigen Version da ist).
# $1 = Plattform-Kürzel wie darwin-arm64 oder linux-x64. Gibt 1 zurück, wenn es nicht klappt.
installiere_node() {
  local plat="$1" entry file sha tmp got
  if [ -x "$NODE_DIR/bin/node" ] && [ "$("$NODE_DIR/bin/node" --version 2>/dev/null)" = "v$NODE_VERSION" ]; then
    echo "  present (v$NODE_VERSION)"; return 0
  fi
  entry=$(echo "$NODE_FILES" | grep "^node-v$NODE_VERSION-$plat\.") || { echo "  No Node.js build for $plat."; return 1; }
  file=${entry%%:*}; sha=${entry##*:}
  tmp="$ROOT/runtime/$file"
  mkdir -p "$ROOT/runtime"
  curl -L --fail -C - --progress-bar -o "$tmp.part" "https://nodejs.org/dist/v$NODE_VERSION/$file" || return 1
  got=$( (shasum -a 256 "$tmp.part" 2>/dev/null || sha256sum "$tmp.part") | cut -d' ' -f1)
  if [ "$got" != "$sha" ]; then
    rm -f "$tmp.part"; echo "  Checksum of $file does not match."; return 1
  fi
  rm -rf "$NODE_DIR" && mkdir -p "$NODE_DIR"
  tar -xf "$tmp.part" -C "$NODE_DIR" --strip-components 1 || return 1
  rm -f "$tmp.part"
  echo "  installed (v$NODE_VERSION)"
}

