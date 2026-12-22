// Songs, Spuren und Mix in Apple-Formaten herunterladen: ALAC (verlustfrei), AAC 256 kbit/s (beide als .m4a) und AIFF.
// Über afconvert, das zu macOS gehört (auch in der fertigen App); unter Linux und Windows gibt es das nicht.
// Bittiefe von ALAC und AIFF: 16 Bit bei 16-Bit-WAV und MP3, sonst 24 Bit (aus Float-WAV würde ALAC sonst 32 Bit groß).
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import type { ExportFormat } from "../../../shared/api.ts";
import { runTool } from "./run-tool.ts";
import { wavHeaderDepth } from "./wav.ts";

export const AFCONVERT = "/usr/bin/afconvert";

export function afconvertAvailable(platform: NodeJS.Platform): boolean {
  return platform === "darwin" && existsSync(AFCONVERT);
}

/** Endung der Datei je Format */
export const EXPORT_EXTENSIONS: Record<ExportFormat, string> = { alac: ".m4a", aac: ".m4a", aiff: ".aiff" };

/** Argumente für afconvert (Dateityp und Datenformat; alac/1 = aus 16 Bit, alac/3 = aus 24 Bit) */
export function afconvertArgs(format: ExportFormat, depth: 16 | 24): string[] {
  if (format === "alac") return ["-f", "m4af", "-d", depth === 16 ? "alac/1" : "alac/3"];
  if (format === "aac") return ["-f", "m4af", "-d", "aac", "-b", "256000"];
  return ["-f", "AIFF", "-d", depth === 16 ? "BEI16" : "BEI24"];
}

/** Dateiname mit der Endung des Formats ("Song.wav" -> "Song.m4a") */
export function exportName(name: string, format: ExportFormat): string {
  return name.replace(/\.[^./\\]*$/, "") + EXPORT_EXTENSIONS[format];
}

export class AppleAudio {
  private readonly platform: NodeJS.Platform;
  private readonly tmpDir: string;

  constructor(platform: NodeJS.Platform, tmpDir: string) {
    this.platform = platform;
    this.tmpDir = tmpDir;
  }

  available(): boolean {
    return afconvertAvailable(this.platform);
  }

  /** Datei (WAV oder MP3) im Format umgewandelt */
  async exportFile(path: string, format: ExportFormat, signal?: AbortSignal): Promise<Uint8Array> {
    const depth = await sourceDepth(path);
    await mkdir(this.tmpDir, { recursive: true });
    const dir = await mkdtemp(join(this.tmpDir, "export-"));
    try {
      const output = join(dir, `out${EXPORT_EXTENSIONS[format]}`);
      await runTool(AFCONVERT, [...afconvertArgs(format, depth), path, output], signal);
      return new Uint8Array(await readFile(output));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** Im Speicher erzeugtes WAV (z. B. der Mix) im Format umgewandelt */
  async exportData(wav: Uint8Array, format: ExportFormat, signal?: AbortSignal): Promise<Uint8Array> {
    await mkdir(this.tmpDir, { recursive: true });
    const dir = await mkdtemp(join(this.tmpDir, "export-"));
    try {
      const input = join(dir, "in.wav");
      await writeFile(input, wav);
      return await this.exportFile(input, format, signal);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

/** 16 Bit bei 16-Bit-WAV und MP3, sonst 24 */
async function sourceDepth(path: string): Promise<16 | 24> {
  if (extname(path).toLowerCase() !== ".wav") return 16;
  const file = await open(path, "r");
  try {
    const head = new Uint8Array(4096);
    const { bytesRead } = await file.read(head, 0, head.length, 0);
    return wavHeaderDepth(head.subarray(0, bytesRead)) === 16 ? 16 : 24;
  } finally {
    await file.close();
  }
}
