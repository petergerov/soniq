// Wo die zweite Engine YuE2 liegt: yue-server (gebaut vom Installer bzw. in der App) und seine Modelle im
// Modellordner unter yue2/ (Liste in scripts/common.sh, YUE2_FILES: erst das Rückgrat, dann der Decoder).
import { join } from "node:path";
import { isFileSync } from "./files.ts";
import type { ModelFile } from "./model-catalog.ts";

export class Yue2Install {
  readonly bin: string;
  readonly modelsDir: string;
  readonly files: readonly ModelFile[];

  constructor(bin: string, modelsDir: string, files: readonly ModelFile[]) {
    this.bin = bin;
    this.modelsDir = modelsDir;
    this.files = files;
  }

  /** yue-server ist gebaut bzw. liegt der App bei */
  supported(): boolean {
    return isFileSync(this.bin);
  }

  /** Alle Modelle liegen im Ordner */
  available(): boolean {
    return this.files.length > 0 && this.missing().length === 0;
  }

  missing(): ModelFile[] {
    return this.files.filter((f) => !isFileSync(join(this.modelsDir, f.name)));
  }

  /** Argumente für yue-server: wie yue2_args in scripts/common.sh. Ohne --keep-loaded belegt YuE2 zwischen zwei Songs kaum Speicher. */
  args(port: number): string[] {
    const [model, vae] = this.files;
    return ["--host", "127.0.0.1", "--port", String(port), "--model", join(this.modelsDir, model?.name ?? ""), "--vae", join(this.modelsDir, vae?.name ?? "")];
  }
}
