// Liest Audiodateien als PCM, auch wenn sie nicht WAV sind: MP3-Songs für Demucs und hochgeladene Dateien in Formaten,
// die der Browser nicht dekodiert (ALAC, AIFF, CAF … in Chrome).
// MP3: mp3-codec von acestep.cpp (neben ace-server, in der lokalen Installation und im Debian-Paket), sonst auf dem Mac
// afconvert (Teil von macOS, auch in der fertigen App). Apple-Formate und FLAC: afconvert (nur macOS).
//
// Zeitlage von MP3: Die MP3s von SONIQ (ace-server, mp3-codec) haben keinen LAME-Kopf mit Gapless-Angaben. mp3-codec,
// ffmpeg und damit Chrome dekodieren sie gleich (Ton 22–24 ms später als im Original, je nach Bitrate); afconvert zieht
// die übliche Decoder-Verzögerung von 529 Samples ab (gemessen 2026-12-22 mit einem Klick, Kreuzkorrelation). Damit die
// Spuren so liegen wie der Song beim Abspielen und bei ACE-Step (das mit demselben Decoder liest), bekommt die Ausgabe
// von afconvert diese 529 Samples vorne dazu.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { EngineError } from "../domain/music-engine.ts";
import { AFCONVERT, afconvertAvailable } from "./apple-audio.ts";
import { isFileSync } from "./files.ts";
import { runTool } from "./run-tool.ts";
import { parseWav, type WavFile } from "./wav.ts";

/** Decoder-Verzögerung von MPEG Layer III, die afconvert abzieht, mp3-codec und ffmpeg aber nicht */
const MP3_DECODER_DELAY = 529;
/** Was afconvert außer MP3 liest: Apple-Formate (AAC/ALAC in M4A, AIFF, CAF) und FLAC */
const AFCONVERT_INPUT = /^\.(m4a|m4b|mp4|aac|adts|alac|aif|aiff|aifc|caf|caff|flac)$/;

export interface AudioDecoderDeps {
  /** mp3-codec von acestep.cpp (fehlt in der fertigen Mac-App) */
  codecBin: string;
  tmpDir: string;
  platform: NodeJS.Platform;
}

export class AudioDecoder {
  private readonly deps: AudioDecoderDeps;

  constructor(deps: AudioDecoderDeps) {
    this.deps = deps;
  }

  private get codec(): boolean {
    return isFileSync(this.deps.codecBin);
  }

  private get afconvert(): boolean {
    return afconvertAvailable(this.deps.platform);
  }

  /** Lässt sich die Datei (nach ihrer Endung) lesen? WAV immer, MP3 mit mp3-codec oder afconvert, Apple-Formate mit afconvert. */
  canDecode(name: string): boolean {
    const ext = extname(name).toLowerCase();
    if (ext === ".wav") return true;
    if (ext === ".mp3") return this.codec || this.afconvert;
    return AFCONVERT_INPUT.test(ext) && this.afconvert;
  }

  /** Datei als PCM (WAV direkt, sonst über ein Programm in einem eigenen Ordner unter tmpDir). */
  async decode(name: string, data: Uint8Array, signal?: AbortSignal): Promise<WavFile> {
    const ext = extname(name).toLowerCase();
    if (ext === ".wav") return parseWav(data);
    if (!this.canDecode(name)) throw new EngineError(`Kann ${name} nicht lesen`);
    await mkdir(this.deps.tmpDir, { recursive: true });
    const dir = await mkdtemp(join(this.deps.tmpDir, "decode-"));
    try {
      const input = join(dir, `in${ext}`), output = join(dir, "out.wav");
      await writeFile(input, data);
      if (ext === ".mp3" && this.codec) {
        await runTool(this.deps.codecBin, ["-i", input, "-o", output, "--format", "wav32"], signal);
        return parseWav(await readFile(output));
      }
      await runTool(AFCONVERT, ["-f", "WAVE", "-d", "LEF32", input, output], signal);
      const wav = parseWav(await readFile(output));
      return ext === ".mp3" ? delay(wav, MP3_DECODER_DELAY) : wav;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

/** Ton um `frames` Samples nach hinten schieben, Länge bleibt (vorne Stille, hinten abgeschnitten). */
export function delay(wav: WavFile, frames: number): WavFile {
  const shift = Math.min(frames * wav.channels, wav.samples.length);
  const samples = new Float32Array(wav.samples.length);
  samples.set(wav.samples.subarray(0, wav.samples.length - shift), shift);
  return { ...wav, samples };
}
