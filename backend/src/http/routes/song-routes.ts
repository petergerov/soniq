import { AppError } from "../../domain/errors.ts";
import type { FolderFilter } from "../../domain/song.ts";
import type { AppleAudio } from "../../infrastructure/apple-audio.ts";
import type { AudioDecoder } from "../../infrastructure/audio-decoder.ts";
import { encodeWav } from "../../infrastructure/wav.ts";
import { MAX_UPLOAD_BYTES } from "../../services/analysis-service.ts";
import type { GenerationService } from "../../services/generation-service.ts";
import type { LibraryService } from "../../services/library-service.ts";
import type { SourceAudio } from "../../services/source-audio.ts";
import { HttpError, queryBool, readFormData, readJson } from "../request.ts";
import { exportedFile, exportFormat } from "../audio-export.ts";
import { DownloadResponse, FileResponse } from "../responses.ts";
import type { Router } from "../router.ts";
import { audioRef, parseGenerateCommand, parseRepaintCommand, parseSongPatch } from "../validation.ts";

/** Apple-Formate beim Herunterladen, Lesen von Formaten, die der Browser nicht dekodiert */
export interface SongAudioServices {
  apple: AppleAudio;
  decoder: AudioDecoder;
}

export function registerSongRoutes(router: Router, generation: GenerationService, library: LibraryService, sources: SourceAudio, audio: SongAudioServices): void {
  router
    .post("/api/generate", async ({ req }) => generation.enqueue(parseGenerateCommand(await readJson(req))))
    // Vorlage für Cover oder Klang-Referenz; die Antwort geht als AudioRef in /api/generate
    .post("/api/uploads", async ({ req }) => {
      const form = await readFormData(req, MAX_UPLOAD_BYTES + 64 * 1024, () => new AppError("too_large", "too_big"));
      const audio = form.get("audio");
      if (!(audio instanceof File)) throw new HttpError(422, "audio: file expected");
      return sources.upload(audio);
    })
    // Text eines Originals (Cover) mit der Spracherkennung von macOS lesen
    .post("/api/lyrics/recognize", async ({ req }) => sources.recognizeLyrics(audioRef((await readJson(req)).source, "source")))
    // Hochgeladene Datei, die der Browser nicht dekodiert (z. B. ALAC oder AIFF in Chrome), als WAV zurück (Float 32)
    .post("/api/audio/decode", async ({ req }) => {
      const form = await readFormData(req, MAX_UPLOAD_BYTES + 64 * 1024, () => new AppError("too_large", "too_big"));
      const file = form.get("audio");
      if (!(file instanceof File)) throw new HttpError(422, "audio: file expected");
      if (!audio.decoder.canDecode(file.name)) throw new AppError("bad_request", "audio_unsupported");
      const pcm = await audio.decoder.decode(file.name, new Uint8Array(await file.arrayBuffer()))
        .catch(() => { throw new AppError("bad_request", "audio_unsupported"); });
      return new DownloadResponse(encodeWav(pcm, 32), `${file.name.replace(/\.[^.]*$/, "")}.wav`);
    })
    .get("/api/songs", ({ url }) => library.list({
      search: url.searchParams.get("q") ?? "",
      favoritesOnly: queryBool(url, "favorites"),
      showHidden: url.searchParams.has("hidden") ? queryBool(url, "hidden") : undefined,
      groupId: url.searchParams.get("group") ?? "",
      folder: (url.searchParams.get("folder") ?? "") as FolderFilter,
    }))
    .get("/api/songs/:id", ({ params }) => library.get(params.id!))
    .patch("/api/songs/:id", async ({ req, params }) => library.update(params.id!, parseSongPatch(await readJson(req))))
    .post("/api/songs/:id/repaint", async ({ req, params }) => generation.enqueueRepaint(params.id!, parseRepaintCommand(await readJson(req))))
    .post("/api/songs/:id/retry", ({ params }) => {
      generation.retry(params.id!);
      return library.get(params.id!);
    })
    .delete("/api/songs/:id", ({ params }) => generation.remove(params.id!))
    .get("/api/songs/:id/audio", async ({ params, url }) => {
      const format = exportFormat(url, audio.apple);
      const file = await library.audio(params.id!, queryBool(url, "download") || !!format);
      if (format) return exportedFile(audio.apple, file.path, file.downloadName ?? "song.wav", format);
      return new FileResponse(file.path, { downloadName: file.downloadName });
    })
    .get("/api/queue", () => library.queue());
}
