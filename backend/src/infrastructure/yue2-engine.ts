// Anbindung an yue2.cpp (yue-server), die zweite Engine. Dieselbe Job-API wie ace-server (siehe job-client.ts):
//   POST /synth -> {"id": ...}   Partitur, semantische Codes, Klang und Decoder in einem Auftrag
//   POST /transcribe             Aufnahme -> Partitur (ABC), nur mit --transcriber (Modelle für Cover)
//   GET  /job?id=X&result=1      multipart/mixed je Song: Wiedergabe-Anfrage (JSON, mit Partitur und Codes),
//                                Audio, Latents; bei /transcribe JSON {"abc": …}
// YuE2 erzeugt ganze Songs und Cover (Partitur der Vorlage, siehe services/yue2-cover.ts). Repaint, Spuren und
// Analyse bleiben bei ACE-Step, das jeden fertigen Song (auch einen von YuE2) als Vorlage nimmt.
import type { HealthInfo, Settings, SongResultMeta } from "../../../shared/api.ts";
import { EngineError, type AnalysisResult, type AudioFile, type GeneratedAudio, type MusicEngine, type ProgressReporter } from "../domain/music-engine.ts";
import { DEFAULT_OUTPUT_FORMAT, OUTPUT_FORMATS } from "../domain/output-format.ts";
import { yue2Meta, yue2Request, type Yue2Params } from "../domain/yue2-request.ts";
import { CANCEL_TIMEOUT_MS, JobClient } from "./job-client.ts";
import { parseMultipart } from "./multipart.ts";

/** YuE2 rechnet auf Apple Silicon etwa 3,4-mal so lange, wie der Song dauert (M2 Pro, docs/yue2.md). */
const MIN_TIMEOUT_MINUTES = 90;

export class Yue2Engine implements MusicEngine {
  readonly name = "yue2_cpp";
  private readonly base: string;
  private readonly jobs: JobClient;
  private readonly outputFormat: { output_format: string; mp3_bitrate?: number };

  constructor(settings: Settings) {
    this.base = settings.yue_url.replace(/\/+$/, "");
    this.jobs = new JobClient({
      pollMs: settings.poll_interval * 1000,
      timeoutSeconds: Math.max(settings.timeout_minutes, MIN_TIMEOUT_MINUTES) * 60,
      serverName: "yue-server",
    });
    this.outputFormat = OUTPUT_FORMATS[settings.output_format] ?? OUTPUT_FORMATS[DEFAULT_OUTPUT_FORMAT];
  }

  async health(): Promise<HealthInfo> {
    const r = await this.jobs.request(`${this.base}/health`, {}, CANCEL_TIMEOUT_MS);
    if (!r.ok) throw new EngineError(`HTTP ${r.status}`);
    return { ok: true, health: await r.json() };
  }

  async generate(params: Record<string, unknown>, progress: ProgressReporter, signal: AbortSignal): Promise<GeneratedAudio> {
    const p = params as unknown as Yue2Params;
    const req = yue2Request(p, this.outputFormat);
    const start = performance.now();
    const job = await this.jobs.startJob(this.base, "/synth", { body: JSON.stringify(req), headers: { "content-type": "application/json" } }, signal);
    const res = await this.jobs.waitForJob(this.base, job, "YuE2", start, progress, signal);
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("multipart")) throw new EngineError(`Unerwartete Antwort von yue-server: ${type}`);
    const parts = parseMultipart(type, new Uint8Array(await res.arrayBuffer()));
    const audioPart = parts.find((part) => part.contentType.startsWith("audio/"));
    const replayPart = parts.find((part) => part.contentType.startsWith("application/json"));
    if (!audioPart) throw new EngineError("Kein Audio-Teil in der Antwort von yue-server gefunden");
    const reply = replayPart ? JSON.parse(new TextDecoder().decode(replayPart.body)) as Record<string, unknown> : {};
    const meta: SongResultMeta = yue2Meta(p, reply, String(req.style));
    const extension = audioPart.contentType.includes("mpeg") ? "mp3" : "wav";
    return { audio: audioPart.body, extension, meta };
  }

  /**
   * Partitur einer Aufnahme (WAV oder MP3) als ABC: Melodie von Gesang und Instrument, mit Akkorden oder ohne
   * (melodyOnly). Nur wenn yue-server mit --transcriber läuft.
   */
  async transcribe(audio: AudioFile, melodyOnly: boolean, progress: ProgressReporter, signal: AbortSignal): Promise<string> {
    const form = new FormData();
    form.append("audio", new Blob([audio.data as Uint8Array<ArrayBuffer>]), audio.name);
    if (melodyOnly) form.append("melody_only", "1");   // das Feld allein zählt, nicht sein Wert
    const start = performance.now();
    let job: string;
    try {
      job = await this.jobs.startJob(this.base, "/transcribe", { body: form }, signal);
    } catch (e) {
      // Ohne --transcriber kennt yue-server die Route nicht: läuft er noch von vor dem Laden der Modelle?
      if (e instanceof EngineError && /HTTP 404/.test(e.message)) {
        throw new EngineError("yue-server läuft ohne Transkriptor. Bitte SONIQ neu starten, dann covert YuE2.");
      }
      throw e;
    }
    const res = await this.jobs.waitForJob(this.base, job, "Partitur", start, progress, signal);
    const abc = ((await res.json()) as { abc?: unknown }).abc;
    if (typeof abc !== "string" || !abc.trim()) throw new EngineError("yue-server hat keine Partitur geschrieben");
    return abc;
  }

  plan(): Promise<SongResultMeta> {
    return Promise.reject(unsupported("plan"));
  }

  stem(): Promise<Uint8Array> {
    return Promise.reject(unsupported("stem"));
  }

  repaint(): Promise<GeneratedAudio> {
    return Promise.reject(unsupported("repaint"));
  }

  /** Cover mit Audio als Vorlage (wie ACE-Step) gibt es nicht; YuE2 covert über die Partitur (transcribe + generate) */
  cover(): Promise<GeneratedAudio> {
    return Promise.reject(unsupported("cover"));
  }

  analyze(): Promise<AnalysisResult> {
    return Promise.reject(unsupported("analyze"));
  }
}

function unsupported(what: string): EngineError {
  return new EngineError(`YuE2 unterstützt ${what} nicht (das macht ACE-Step)`);
}
