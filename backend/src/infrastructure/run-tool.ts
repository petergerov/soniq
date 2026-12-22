// Ein Kommandozeilen-Programm (mp3-codec, afconvert …) ausführen: stderr für die Fehlermeldung, `signal` beendet es.
import { spawn } from "node:child_process";
import { EngineError } from "../domain/music-engine.ts";

export function runTool(bin: string, args: string[], signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const label = bin.split("/").pop() ?? bin;
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-1000); });
    const abort = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", abort, { once: true });
    child.on("error", (e) => {
      signal?.removeEventListener("abort", abort);
      reject(new EngineError(`${label} konnte nicht starten: ${e.message}`));
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) return reject(signal.reason);
      if (code === 0) return resolve();
      reject(new EngineError(`${label}: ${stderr.trim().split("\n").pop() || `exit ${code}`}`));
    });
  });
}
