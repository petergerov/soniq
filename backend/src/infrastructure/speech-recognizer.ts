// Spracherkennung von macOS (soniq-speech aus macos/speech-to-lyrics.swift): gesungenen Text einer Aufnahme lesen.
// Nur in der lokalen Mac-Installation ab macOS 26; Start- und Installationsskript bauen das Programm (speech_build).
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { SpeechResult } from "../domain/lyrics-from-speech.ts";
import type { AudioFile } from "../domain/music-engine.ts";
import { isFileSync } from "./files.ts";
import { runTool } from "./run-tool.ts";

const TIMEOUT_MS = 3 * 60_000;

export class SpeechRecognizer {
  private readonly bin: string;
  private readonly tmpDir: string;

  constructor(bin: string, tmpDir: string) {
    this.bin = bin;
    this.tmpDir = tmpDir;
  }

  available(): boolean {
    return isFileSync(this.bin);
  }

  async recognize(audio: AudioFile): Promise<SpeechResult> {
    await mkdir(this.tmpDir, { recursive: true });
    const dir = await mkdtemp(join(this.tmpDir, "speech-"));
    try {
      const input = join(dir, /\.mp3$/i.test(audio.name) ? "song.mp3" : "song.wav"), output = join(dir, "text.json");
      await writeFile(input, audio.data);
      await runTool(this.bin, [input, "--out", output], AbortSignal.timeout(TIMEOUT_MS));
      return JSON.parse(await readFile(output, "utf8")) as SpeechResult;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
