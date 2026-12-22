// MIDI-Export: MuScriptor im Kommandozeilen-Programm von audio.cpp (gebaut von install.command, siehe muscriptor_build in
// scripts/common.sh), Modell im Modellordner unter muscriptor/ (MUSCRIPTOR_FILES). Kein Server: je Spur ein Aufruf
//   audiocpp_cli --task midi --family muscriptor --model … --audio spur.wav --request-option instruments=…
// mit der Ereignisliste als JSON. Auf dem Mac rechnet es mit Metal. Es läuft immer nur ein Aufruf zugleich.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseMuscriptorEvents, type TranscribedNote } from "../domain/muscriptor.ts";
import { isFileSync } from "./files.ts";
import type { ModelFile } from "./model-catalog.ts";

/** Nach SIGTERM so lange auf das Ende warten, dann SIGKILL */
const KILL_GRACE_MS = 5_000;

export class Muscriptor {
  private readonly bin: string;
  private readonly model: string;
  private readonly tmpDir: string;
  private readonly platform: NodeJS.Platform;
  /** Ende des zuletzt angestellten Aufrufs: der nächste wartet darauf */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(bin: string, modelsDir: string, files: readonly ModelFile[], tmpDir: string, platform: NodeJS.Platform) {
    this.bin = bin;
    this.model = join(modelsDir, files[0]?.name ?? "muscriptor-medium-f32.gguf");
    this.tmpDir = tmpDir;
    this.platform = platform;
  }

  /** Programm und Modell liegen bereit */
  available(): boolean {
    return isFileSync(this.bin) && isFileSync(this.model);
  }

  /** Name des Modells: gehört zum Schlüssel zwischengespeicherter Noten */
  get modelName(): string {
    return this.model.split("/").pop() ?? "";
  }

  /** Noten einer Aufnahme (WAV); `instruments` grenzt die Suche ein. Wartet, bis frühere Aufrufe fertig sind. */
  transcribe(audioPath: string, instruments: readonly string[], signal: AbortSignal): Promise<TranscribedNote[]> {
    const run = this.queue.then(() => this.run(audioPath, instruments, signal));
    this.queue = run.catch(() => {});
    return run;
  }

  private async run(audioPath: string, instruments: readonly string[], signal: AbortSignal): Promise<TranscribedNote[]> {
    signal.throwIfAborted();
    await mkdir(this.tmpDir, { recursive: true });
    const dir = await mkdtemp(join(this.tmpDir, "midi-"));
    try {
      const out = join(dir, "notes.json");
      const args = [
        "--task", "midi", "--family", "muscriptor", "--model", this.model,
        "--backend", this.platform === "darwin" ? "metal" : "cpu",
        "--audio", audioPath, "--request-option", "output_format=json", "--out", out,
      ];
      if (instruments.length) args.push("--request-option", `instruments=${instruments.join(",")}`);
      await this.exec(args, signal);
      return parseMuscriptorEvents(JSON.parse(await readFile(out, "utf8")));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** stdout trägt die ganze Ereignisliste noch einmal: verwerfen; von stderr die letzten Zeilen für die Fehlermeldung. */
  private exec(args: string[], signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.bin, args, { stdio: ["ignore", "ignore", "pipe"] });
      let tail: string[] = [];
      child.stderr.on("data", (chunk: Buffer) => {
        tail = [...tail, ...chunk.toString().split("\n").map((l) => l.trim()).filter(Boolean)].slice(-5);
      });
      let killer: NodeJS.Timeout | undefined;
      const stop = () => {
        child.kill("SIGTERM");
        killer ??= setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS);
      };
      signal.addEventListener("abort", stop, { once: true });
      const done = () => {
        clearTimeout(killer);
        signal.removeEventListener("abort", stop);
      };
      child.on("error", (e) => {
        done();
        reject(new Error(`audiocpp_cli konnte nicht starten: ${e.message}`));
      });
      child.on("close", (code) => {
        done();
        if (signal.aborted) return reject(signal.reason);
        if (code === 0) return resolve();
        reject(new Error(`MuScriptor: ${tail.pop() ?? `exit ${code}`}`));
      });
    });
  }
}
