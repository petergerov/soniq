// Job-API der ggml-Modellserver von ServeurpersoCom (acestep.cpp, yue2.cpp): beide arbeiten asynchron.
//   POST <pfad>              -> {"id": ...}
//   GET  /job?id=X           -> {"status": "running" | "done" | "failed" | "cancelled", ...}
//   GET  /job?id=X&result=1  -> Ergebnis (JSON oder multipart/mixed)
//   POST /job?id=X&cancel=1  -> Auftrag abbrechen
import { setTimeout as sleep } from "node:timers/promises";
import { EngineError, type ProgressReporter } from "../domain/music-engine.ts";
import { parseMultipart } from "./multipart.ts";

const REQUEST_TIMEOUT_MS = 60_000;
export const CANCEL_TIMEOUT_MS = 5_000;

type Json = Record<string, unknown>;

function formatElapsed(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function extensionFor(contentType: string): "wav" | "mp3" {
  return contentType.includes("mpeg") || contentType.includes("mp3") ? "mp3" : "wav";
}

function isConnectionError(e: unknown): boolean {
  const code = (e as { cause?: { code?: string } }).cause?.code ?? "";
  return e instanceof TypeError && (e.message === "fetch failed" || ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EHOSTUNREACH"].includes(code));
}

/** Verbindung beim Senden zurückgesetzt (Server war erreichbar, hat die Anfrage aber nicht gelesen) */
function isConnectionReset(e: unknown): boolean {
  const code = (e as { cause?: { code?: string } }).cause?.code ?? "";
  return e instanceof TypeError && ["ECONNRESET", "EPIPE", "UND_ERR_SOCKET"].includes(code);
}

export interface JobClientOptions {
  /** Sekunden zwischen zwei Abfragen des Auftrags */
  pollMs: number;
  /** Danach wird der Auftrag abgebrochen */
  timeoutSeconds: number;
  /** Programmname für die Meldung "nicht erreichbar" (ace-server, yue-server) */
  serverName: string;
}

export class JobClient {
  private readonly options: JobClientOptions;

  constructor(options: JobClientOptions) {
    this.options = options;
  }

  async request(url: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      const timeout = AbortSignal.timeout(timeoutMs);
      try {
        return await fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      } catch (e) {
        // ace-server schließt ruhende Verbindungen nach 5 s. Rechnet Node gerade (Spuren mischen, WAV kodieren), läuft
        // sein eigener früherer Timer nicht, und die nächste Anfrage geht über die Verbindung, die der Server im selben
        // Moment schließt: ECONNRESET, die Anfrage kam nie an (Spur 5/5 von "The Same Love …"). Nochmal über eine neue.
        if (attempt === 1 && isConnectionReset(e)) continue;
        // Der Text "nicht erreichbar" wird in der Oberfläche erkannt und übersetzt
        if (isConnectionError(e)) {
          throw new EngineError(`Modellserver nicht erreichbar (${new URL(url).origin}). Läuft ${this.options.serverName}?`);
        }
        throw e;
      }
    }
  }

  async startJob(base: string, path: string, init: RequestInit, signal: AbortSignal): Promise<string> {
    const r = await this.request(`${base}${path}`, { ...init, method: "POST" }, REQUEST_TIMEOUT_MS, signal);
    if (r.status >= 400) throw new EngineError(`${path}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
    return String(((await r.json()) as Json).id);
  }

  /** Wartet auf den Auftrag und liefert die Antwort mit dem Ergebnis. `start` = Beginn des Gesamtauftrags. */
  async waitForJob(
    base: string, jobId: string, label: string, start: number, progress: ProgressReporter, signal: AbortSignal,
  ): Promise<Response> {
    try {
      // start = Beginn des Gesamtauftrags (nicht dieser Phase) -> die Anzeige zählt einfach durch
      for (;;) {
        const r = await this.request(`${base}/job?id=${encodeURIComponent(jobId)}`, {}, REQUEST_TIMEOUT_MS, signal);
        if (!r.ok) throw new EngineError(`${label}: HTTP ${r.status}`);
        const text = await r.text();
        const body = JSON.parse(text) as Json;
        const status = String(body.status ?? "").toLowerCase();
        if (status === "done") {
          const res = await this.request(`${base}/job?id=${encodeURIComponent(jobId)}&result=1`, {}, REQUEST_TIMEOUT_MS, signal);
          if (!res.ok) throw new EngineError(`${label}: HTTP ${res.status}`);
          return res;
        }
        if (["err", "fail", "cancel"].some((w) => status.includes(w))) {
          throw new EngineError(`${label} fehlgeschlagen: ${typeof body.error === "string" ? body.error : text}`);
        }
        const elapsed = Math.floor((performance.now() - start) / 1000);
        if (elapsed > this.options.timeoutSeconds) {
          await this.cancelJob(base, jobId);   // Modellserver nicht am alten Auftrag weiterrechnen lassen
          throw new EngineError(`${label}: Zeitüberschreitung nach ${elapsed}s`);
        }
        progress(formatElapsed(elapsed));
        await sleep(this.options.pollMs, undefined, { signal });
      }
    } catch (e) {
      if (signal.aborted) await this.cancelJob(base, jobId);   // vom Nutzer abgebrochen
      throw e;
    }
  }

  async cancelJob(base: string, jobId: string): Promise<void> {
    await this.request(`${base}/job?id=${encodeURIComponent(jobId)}&cancel=1`, { method: "POST" }, CANCEL_TIMEOUT_MS).catch(() => undefined);
  }

  /** Audio aus der Antwort: direkt oder als Teil von multipart/mixed. */
  async extractAudio(res: Response, path: string): Promise<{ audio: Uint8Array; extension: "wav" | "mp3" }> {
    const type = res.headers.get("content-type") ?? "";
    const body = new Uint8Array(await res.arrayBuffer());
    if (type.startsWith("audio/")) return { audio: body, extension: extensionFor(type) };
    if (!type.includes("multipart")) throw new EngineError(`Unerwartete Antwort von ${path}: ${type}`);
    const part = parseMultipart(type, body).find((p) => p.contentType.startsWith("audio/"));
    if (!part) throw new EngineError(`Kein Audio-Teil in der ${path}-Antwort gefunden`);
    return { audio: part.body, extension: extensionFor(part.contentType) };
  }
}
