// Wo die fünfte Engine MiniMax-Music3 liegt: audiocpp_cli von audio.cpp, gebaut mit minimax_music3 (eigener Build, siehe
// minimax_build in scripts/common.sh), und die Dateien des Modells im Modellordner unter minimax-music3/.
import { join } from "node:path";
import { isFileSync } from "./files.ts";
import type { ModelFile } from "./model-catalog.ts";

export class MinimaxInstall {
  readonly bin: string;
  /** Ordner des Modells */
  readonly model: string;
  private readonly files: readonly ModelFile[];

  constructor(bin: string, modelsDir: string, files: readonly ModelFile[]) {
    this.bin = bin;
    this.model = modelsDir;
    this.files = files;
  }

  /** Programm und alle Dateien des Modells liegen bereit */
  available(): boolean {
    return this.files.length > 0 && isFileSync(this.bin) && this.files.every((f) => isFileSync(join(this.model, f.name)));
  }
}
