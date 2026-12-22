// Wo die zweite Engine YuE2 liegt: yue-server (gebaut vom Installer bzw. in der App) und seine Modelle im
// Modellordner unter yue2/ (Liste in scripts/common.sh, YUE2_FILES: erst das Rückgrat, dann der Decoder;
// YUE2_COVER_FILES: erst der Transkriptor SheetSage2, dann MERT, auf dem er sitzt, nur für Cover).
import { join } from "node:path";
import { isFileSync } from "./files.ts";
import type { ModelFile } from "./model-catalog.ts";

export class Yue2Install {
  readonly bin: string;
  readonly modelsDir: string;
  readonly files: readonly ModelFile[];
  readonly coverFiles: readonly ModelFile[];

  constructor(bin: string, modelsDir: string, files: readonly ModelFile[], coverFiles: readonly ModelFile[] = []) {
    this.bin = bin;
    this.modelsDir = modelsDir;
    this.files = files;
    this.coverFiles = coverFiles;
  }

  /** yue-server ist gebaut bzw. liegt der App bei */
  supported(): boolean {
    return isFileSync(this.bin);
  }

  /** Rückgrat und Decoder liegen im Ordner: YuE2 erzeugt Songs */
  available(): boolean {
    return this.files.length > 0 && this.absent(this.files).length === 0;
  }

  /** Dazu Transkriptor und MERT: YuE2 covert auch */
  coverAvailable(): boolean {
    return this.available() && this.coverFiles.length > 0 && this.absent(this.coverFiles).length === 0;
  }

  /** Was zum Laden fehlt: die Modelle für Songs und für Cover */
  missing(): ModelFile[] {
    return this.absent([...this.files, ...this.coverFiles]);
  }

  private absent(files: readonly ModelFile[]): ModelFile[] {
    return files.filter((f) => !isFileSync(join(this.modelsDir, f.name)));
  }

  /** Argumente für yue-server: wie yue2_args in scripts/common.sh. Ohne --keep-loaded belegt YuE2 zwischen zwei Songs kaum Speicher. */
  args(port: number): string[] {
    const [model, vae] = this.files;
    const args = ["--host", "127.0.0.1", "--port", String(port), "--model", join(this.modelsDir, model?.name ?? ""), "--vae", join(this.modelsDir, vae?.name ?? "")];
    // Transkriptor für Cover (POST /transcribe), MERT findet yue-server daneben
    const transcriber = this.coverFiles[0];
    if (transcriber && this.coverAvailable()) args.push("--transcriber", join(this.modelsDir, transcriber.name));
    return args;
  }
}
