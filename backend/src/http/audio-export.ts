// Herunterladen in Apple-Formaten (?format=alac|aac|aiff an den Download-Adressen von Songs, Spuren und Mix).
import { EXPORT_FORMATS, type ExportFormat } from "../../../shared/api.ts";
import { AppError } from "../domain/errors.ts";
import { exportName, type AppleAudio } from "../infrastructure/apple-audio.ts";
import { HttpError } from "./request.ts";
import { DownloadResponse } from "./responses.ts";

/** Gewünschtes Format aus der Adresse; null = Originaldatei. Ohne afconvert (nicht macOS) ein verständlicher Fehler. */
export function exportFormat(url: URL, apple: AppleAudio): ExportFormat | null {
  const value = url.searchParams.get("format");
  if (!value) return null;
  if (!(EXPORT_FORMATS as readonly string[]).includes(value)) throw new HttpError(422, `format: one of ${EXPORT_FORMATS.join(", ")} expected`);
  if (!apple.available()) throw new AppError("bad_request", "export_unavailable");
  return value as ExportFormat;
}

/** Datei (WAV/MP3) umgewandelt als Download mit passender Endung */
export async function exportedFile(apple: AppleAudio, path: string, downloadName: string, format: ExportFormat): Promise<DownloadResponse> {
  return new DownloadResponse(await apple.exportFile(path, format), exportName(downloadName, format));
}
