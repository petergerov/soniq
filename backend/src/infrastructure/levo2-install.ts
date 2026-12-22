// Wo die dritte Engine LeVo 2 liegt: levo-cli und levo-render (gebaut von install.command, siehe levo2_build in
// scripts/common.sh) und ihre Modelle im Modellordner unter levo2/ (LEVO2_FILES: Sprachmodell, Flow, VAE).
// Kein Server: SONIQ startet die Programme für jeden Song selbst (siehe levo2-engine.ts).
import { join } from "node:path";
import { isFileSync } from "./files.ts";
import type { ModelFile } from "./model-catalog.ts";

export class Levo2Install {
  readonly cli: string;
  readonly render: string;
  readonly modelsDir: string;
  readonly files: readonly ModelFile[];

  constructor(binDir: string, modelsDir: string, files: readonly ModelFile[]) {
    this.cli = join(binDir, "levo-cli");
    this.render = join(binDir, "levo-render");
    this.modelsDir = modelsDir;
    this.files = files;
  }

  /** Programme und alle Modelle liegen bereit */
  available(): boolean {
    return isFileSync(this.cli) && isFileSync(this.render) && this.files.length === 3
      && this.files.every((f) => isFileSync(join(this.modelsDir, f.name)));
  }

  /** Pfade der Modelle in der Reihenfolge von LEVO2_FILES */
  get models(): { lm: string; flow: string; vae: string } {
    const [lm, flow, vae] = this.files.map((f) => join(this.modelsDir, f.name));
    return { lm: lm ?? "", flow: flow ?? "", vae: vae ?? "" };
  }
}
