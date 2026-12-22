// Wo die vierte Engine Stable Audio 3 liegt: audiocpp_cli von audio.cpp, gebaut mit stable_audio (getrennt vom Programm
// des MIDI-Exports, siehe stable_audio_build in scripts/common.sh), und das Modell im Modellordner unter stable-audio/.
import { join } from "node:path";
import { isFileSync } from "./files.ts";
import type { ModelFile } from "./model-catalog.ts";

export class StableAudioInstall {
  readonly bin: string;
  readonly model: string;

  constructor(bin: string, modelsDir: string, files: readonly ModelFile[]) {
    this.bin = bin;
    this.model = files[0] ? join(modelsDir, files[0].name) : "";
  }

  /** Programm und Modell liegen bereit */
  available(): boolean {
    return !!this.model && isFileSync(this.bin) && isFileSync(this.model);
  }
}
