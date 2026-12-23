#!/bin/bash
# Startet Modellserver + Web-App und öffnet den Browser. Fenster schließt sich danach selbst.
source "$(dirname "$0")/scripts/common.sh"
cd "$ROOT" || exit 1
lade_conf
mkdir -p "$DATA"

NODE=$(node_bin)
if [ ! -x "$ENGINE/build/ace-server" ] || [ -z "$NODE" ]; then
  echo "Not installed yet. Please run 'install' first."
  read -n 1 -s -r -p "Press any key to close..."
  exit 1
fi

fehler() {
  echo "$1 Log file ($2):"
  tail -n 30 "$2"
  echo ""
  read -n 1 -s -r -p "Press any key to close..."
  exit 1
}

# Zeitstempel der neusten Quelldatei — daran erkennt man veralteten Code.
neuste_quelle() {
  find backend/src shared frontend/src frontend/index.html -type f \( -name '*.ts' -o -name '*.js' -o -name '*.html' -o -name '*.css' \) \
    -exec stat -f '%m' {} \; 2>/dev/null | sort -rn | head -1
}

# Läuft auf Port $1 ein Modellserver, dessen Programm $2 neuer ist als der Prozess (neu gebaut, z. B. vom Installer)?
# Dann beenden, er startet unten mit dem neuen Programm. Rechnet SONIQ gerade, bleibt er bis zum nächsten Start stehen.
veralteten_beenden() {
  local pid start bin
  pid=$(lsof -i :"$1" -sTCP:LISTEN -t 2>/dev/null | head -1)
  [ -n "$pid" ] || return 0
  start=$(date -j -f "%a %b %e %T %Y" "$(ps -p "$pid" -o lstart=)" +%s 2>/dev/null)
  bin=$(stat -f '%m' "$2" 2>/dev/null)
  [ -n "$start" ] && [ -n "$bin" ] && [ "$bin" -gt "$start" ] || return 0
  if curl -s --max-time 3 "http://127.0.0.1:$PORT/api/queue" | grep -Eq '"running":\[\{|"stem_jobs":[1-9]'; then
    echo "$3 was rebuilt; it restarts with the next start, SONIQ is busy right now."
    return 0
  fi
  echo "$3 was rebuilt, restarting."
  kill "$pid" 2>/dev/null
  for _ in $(seq 1 20); do laeuft "$1" || break; sleep 0.5; done
}

# Suchpfad der Bibliotheken heilen, falls der Projektordner umbenannt wurde.
engine_rpath

# --- Modellserver -----------------------------------------------------------
if [ "$MODE" = "split" ]; then
  veralteten_beenden "$LM_PORT" "$ENGINE/build/ace-server" "Language model server"
  if laeuft "$LM_PORT"; then
    echo "Language model server is already running (port $LM_PORT)."
  else
    echo "Starting language model server (CPU)..."
    GGML_BACKEND=CPU nohup "$ENGINE/build/ace-server" --host 127.0.0.1 --port "$LM_PORT" $(cpu_device_arg "$ENGINE/build/ace-server") \
      --models "$MODELS" --max-batch 1 > "$DATA/ace-lm.log" 2>&1 &
    disown
  fi
fi

veralteten_beenden "$SYNTH_PORT" "$ENGINE/build/ace-server" "Synthesis server"
if laeuft "$SYNTH_PORT"; then
  echo "Synthesis server is already running (port $SYNTH_PORT)."
else
  echo "Starting synthesis server (Metal)..."
  mkdir -p "$MODELS/adapters"   # LoRAs
  SYNTH_ARGS=(--host 127.0.0.1 --port "$SYNTH_PORT" --models "$MODELS" --adapters "$MODELS/adapters" --max-batch 1)
  KEEP="${KEEP_LOADED}"
  [ -z "$KEEP" ] && KEEP=1   # Apple Silicon: Modelle zwischen Stem-Requests im Speicher halten
  { [ "$KEEP" = "1" ] || [ "$KEEP" = "true" ]; } && SYNTH_ARGS+=(--keep-loaded)
  [ -n "$VAE_CHUNK" ] && SYNTH_ARGS+=(--vae-chunk "$VAE_CHUNK")
  nohup "$ENGINE/build/ace-server" "${SYNTH_ARGS[@]}" > "$DATA/ace-server.log" 2>&1 &
  disown
fi

# Zweite Engine YuE2: nur, wenn gebaut und ihre Modelle da sind (install --yue2)
if [ -x "$YUE2_DIR/build/yue-server" ] && yue2_models_present; then
  veralteten_beenden "$YUE_PORT" "$YUE2_DIR/build/yue-server" "YuE2 server"
  # Modelle für Cover inzwischen da, der laufende Server hat aber keinen Transkriptor: neu starten
  YPID=$(lsof -i :"$YUE_PORT" -sTCP:LISTEN -t 2>/dev/null | head -1)
  if [ -n "$YPID" ] && yue2_cover_present && ! ps -o args= -p "$YPID" | grep -q -- "--transcriber"; then
    if curl -s --max-time 3 "http://127.0.0.1:$PORT/api/queue" | grep -Eq '"running":\[\{'; then
      echo "YuE2 server restarts with the score transcriber (covers) at the next start, SONIQ is busy right now."
    else
      echo "YuE2 server restarts with the score transcriber (covers)."
      kill "$YPID" 2>/dev/null
      for _ in $(seq 1 20); do laeuft "$YUE_PORT" || break; sleep 0.5; done
    fi
  fi
  if laeuft "$YUE_PORT"; then
    echo "YuE2 server is already running (port $YUE_PORT)."
  else
    echo "Starting YuE2 server (Metal)..."
    yue2_args
    nohup "$YUE2_DIR/build/yue-server" "${YUE2_ARGS[@]}" > "$DATA/yue2-server.log" 2>&1 &
    disown
  fi
fi

# --- Web-App ----------------------------------------------------------------
PID=$(lsof -i :"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -1)
if [ -n "$PID" ]; then
  START=$(date -j -f "%a %b %e %T %Y" "$(ps -p "$PID" -o lstart=)" +%s 2>/dev/null)
  NEUSTE=$(neuste_quelle)
  if [ -n "$START" ] && [ -n "$NEUSTE" ] && [ "$NEUSTE" -gt "$START" ]; then
    echo "The code is newer than the running web app, restarting."
    kill $(lsof -i :"$PORT" -sTCP:LISTEN -t) 2>/dev/null
    for _ in $(seq 1 20); do laeuft "$PORT" || break; sleep 0.5; done
    PID=""
  else
    echo "Web app is already running on port $PORT."
  fi
fi
speech_build > "$DATA/speech-build.log" 2>&1 || true   # Lyrics beim Cover erkennen: nur beim ersten Mal ein paar Sekunden
if [ -z "$PID" ]; then
  echo "Starting web app..."
  nohup "$NODE" $NODE_FLAGS "$SERVER_ENTRY" --port "$PORT" > "$DATA/server.log" 2>&1 &
  disown
fi

# --- Warten, bis alles antwortet --------------------------------------------
for _ in $(seq 1 60); do
  laeuft "$PORT" && laeuft "$SYNTH_PORT" && { [ "$MODE" != "split" ] || laeuft "$LM_PORT"; } && break
  sleep 0.5
done
laeuft "$PORT"       || fehler "The web app did not start in time." "$DATA/server.log"
laeuft "$SYNTH_PORT" || fehler "The synthesis server did not start in time." "$DATA/ace-server.log"
if [ "$MODE" = "split" ]; then
  laeuft "$LM_PORT" || fehler "The language model server did not start in time." "$DATA/ace-lm.log"
fi
echo "All servers are running."

open "http://localhost:$PORT"
echo ""
echo "SONIQ is open at http://localhost:$PORT"
echo "To stop: use 'stop'."
fenster_schliessen
exit 0
