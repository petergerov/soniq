import { AppError } from "../../domain/errors.ts";
import type { AppleAudio } from "../../infrastructure/apple-audio.ts";
import { exportName } from "../../infrastructure/apple-audio.ts";
import { StoredZip } from "../../infrastructure/zip-writer.ts";
import { MAX_UPLOAD_BYTES } from "../../services/analysis-service.ts";
import type { ExtractTracks } from "../../services/extract.ts";
import type { GenerationService } from "../../services/generation-service.ts";
import type { MidiService } from "../../services/midi-service.ts";
import type { Revoice } from "../../services/revoice.ts";
import type { JobRunner } from "../../services/generation-worker.ts";
import type { StemService } from "../../services/stem-service.ts";
import type { StemVersions } from "../../services/stem-versions.ts";
import { exportedFile, exportFormat } from "../audio-export.ts";
import { HttpError, queryBool, readFormData, readJson } from "../request.ts";
import { DownloadResponse, FileResponse, ZipResponse } from "../responses.ts";
import type { Router } from "../router.ts";
import { parseAddTrack, parseExtractRequest, parseMixGains, parseNewVersion, parseStemUploadCommand } from "../validation.ts";

export interface StemRouteServices {
  stems: StemService;
  extract: ExtractTracks;
  versions: StemVersions;
  generation: GenerationService;
  jobs: JobRunner;
  /** Herunterladen in Apple-Formaten (macOS) */
  apple: AppleAudio;
  revoice: Revoice;
  /** MIDI aus dem Mix oder den Spuren (MuScriptor) */
  midi: MidiService;
}

export function registerStemRoutes(router: Router, s: StemRouteServices): void {
  router
    .get("/api/songs/:id/stems", ({ params }) => s.stems.list(params.id!))
    .post("/api/songs/:id/stems", async ({ req, params }) => {
      s.extract.enqueue(params.id!, parseExtractRequest(await readJson(req)));
      s.jobs.wake();
      return s.stems.list(params.id!);
    })
    .post("/api/songs/:id/stems/cancel", ({ params }) => {
      s.jobs.cancel(params.id!);
      s.extract.cancel(params.id!);
      s.versions.cancel(params.id!);
      return s.stems.list(params.id!);
    })
    .get("/api/songs/:id/stems.zip", async ({ params }) => {
      const { archiveName, entries } = await s.stems.zipEntries(params.id!);
      return new ZipResponse(await StoredZip.prepare(entries), `${archiveName}.zip`);
    })
    // ?source=mix: aus dem fertigen Song, sonst aus den Spuren. Dauert beim ersten Mal (MuScriptor je Spur, etwa 15–40 s); danach liegen die Noten im Zwischenspeicher
    .get("/api/songs/:id/midi", async ({ params, url }) => {
      const midi = await s.midi.export(params.id!, url.searchParams.get("source") === "mix" ? "mix" : "tracks");
      return new DownloadResponse(midi.data, midi.downloadName);
    })
    .get("/api/songs/:id/mix", async ({ params, url }) => {
      const format = exportFormat(url, s.apple);
      const mix = await s.stems.mixdown(params.id!, parseMixGains(url.searchParams.get("gains")));
      if (format) return new DownloadResponse(await s.apple.exportData(mix.data, format), exportName(mix.downloadName, format));
      return new DownloadResponse(mix.data, mix.downloadName);
    })
    .get("/api/songs/:id/source", async ({ params, url }) => {
      const file = await s.stems.source(params.id!, queryBool(url, "download"));
      return new FileResponse(file.path, { downloadName: file.downloadName });
    })
    .get("/api/stems/:id/audio", async ({ params, url }) => {
      const format = exportFormat(url, s.apple);
      const file = await s.stems.audio(params.id!, queryBool(url, "download") || !!format);
      if (format) return exportedFile(s.apple, file.path, file.downloadName ?? "stem.wav", format);
      return new FileResponse(file.path, { downloadName: file.downloadName });
    })
    .delete("/api/stems/:id", ({ params }) => s.stems.remove(params.id!))
    .post("/api/stems/:id/versions", async ({ req, params }) => {
      const { count, seed, ...recipe } = parseNewVersion(await readJson(req));
      s.versions.enqueue(params.id!, recipe, count, seed);
      s.jobs.wake();
      return s.stems.list(s.stems.songOf(params.id!));
    })
    .put("/api/stems/:id/active", ({ params }) => s.stems.activate(params.id!))
    // Neu singen: Demucs trennt (falls nötig), ACE-Step singt die Lyrics neu auf der Begleitung
    .post("/api/songs/:id/revoice", ({ params }) => {
      s.revoice.start(params.id!);
      s.jobs.wake();
      return s.stems.list(params.id!);
    })
    // Neue Band: Demucs trennt in 6 Spuren, ACE-Step spielt Drums, Bass, Gitarre, Keyboard neu zum Gesang
    .post("/api/songs/:id/reband", ({ params }) => {
      s.revoice.reband(params.id!);
      s.jobs.wake();
      return s.stems.list(params.id!);
    })
    // Neue Spur für einen Song mit Spuren (Mixer › + Spur)
    .post("/api/songs/:id/stems/add", async ({ req, params }) => {
      const { track, count, seed, ...recipe } = parseAddTrack(await readJson(req));
      s.versions.enqueueTrack(params.id!, track, recipe, count, seed);
      s.jobs.wake();
      return s.stems.list(params.id!);
    })
    .delete("/api/songs/:id/stems", ({ params }) => {
      s.jobs.cancel(params.id!);
      s.extract.cancel(params.id!);
      s.versions.cancel(params.id!);
      return s.stems.removeAll(params.id!);
    })
    .post("/api/stems/upload", async ({ req }) => {
      const form = await readFormData(req, MAX_UPLOAD_BYTES + 64 * 1024, () => new AppError("too_large", "too_big"));
      const audio = form.get("audio");
      const raw = form.get("request");
      if (!(audio instanceof File)) throw new HttpError(422, "audio: file expected");
      const text = typeof raw === "string" ? raw : raw instanceof File ? await raw.text() : "";
      let body: Record<string, unknown>;
      try {
        body = text ? JSON.parse(text) as Record<string, unknown> : {};
      } catch {
        throw new HttpError(422, "request: invalid JSON");
      }
      return s.generation.enqueueUpload(audio, parseStemUploadCommand(body));
    });
}
