// Startet und stoppt den Modellserver (acestep.cpp) für die fertige App. Bei Installationen aus dem
// Projektordner machen das die Skripte start/stop; dort startet diese Klasse ihn nur nach einem Wechsel des
// Sprachmodells neu (external, nur macOS).
// Modus "split": zusätzlich ein Sprachmodell-Server auf der CPU (für Grafikchips, auf denen es falsch rechnet).
// Liegen yue-server und die YuE2-Modelle bereit, startet daneben die zweite Engine (ein Fehler dort stoppt ACE nicht).
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, openSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import type { EngineConf, EngineMode } from "./engine-conf.ts";
import type { Yue2Install } from "./yue2-install.ts";

export interface EngineSupervisorDeps {
  bin: string;
  modelsDir: string;
  /** LoRAs; der Server liest den Ordner nur beim Start */
  adaptersDir: string;
  dataDir: string;
  synthPort: number;
  lmPort: number;
  engineConf: EngineConf;
  /** Zweite Engine YuE2 (yue-server und Modelle) */
  yue2: Yue2Install;
  yuePort: number;
  /** Projektordner: die Server gehören den Skripten start/stop und überleben die Web-App; YuE2 bleibt unberührt */
  external: boolean;
  log: (message: string) => void;
}

const run = promisify(execFile);

const START_TIMEOUT_MS = 120_000;
const STOP_TIMEOUT_MS = 5_000;

async function healthy(port: number): Promise<boolean> {
  try {
    return (await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

function tail(path: string, lines = 8): string {
  try {
    return readFileSync(path, "utf8").trim().split("\n").slice(-lines).join("\n");
  } catch {
    return "";
  }
}

export class EngineSupervisor {
  private readonly deps: EngineSupervisorDeps;
  private children: ChildProcess[] = [];
  private yue2Child: ChildProcess | undefined;
  /** yue-server läuft mit Transkriptor (Cover) */
  private yue2Covers = false;

  constructor(deps: EngineSupervisorDeps) {
    this.deps = deps;
    // Letzte Sicherung: beim Beenden des Servers keine Modellserver zurücklassen
    process.once("exit", () => [...this.children, this.yue2Child].forEach((c) => c?.kill()));
  }

  /** Startet die Server für den Modus (laufende eigene werden vorher beendet) und wartet, bis sie antworten. */
  async start(mode: EngineMode): Promise<void> {
    if (this.deps.external) await this.stopExternal();
    else await this.stop();
    const { synthPort, lmPort } = this.deps;
    const track = (child: ChildProcess) => { this.children.push(child); };
    await this.launch(this.deps.bin, synthPort, "ace-server.log", this.aceArgs(synthPort, [], true), track);
    // --device gibt es seit acestep.cpp 6013134; App und Debian-Paket bringen ihren Build in ACESTEP_REV mit
    if (mode === "split") await this.launch(this.deps.bin, lmPort, "ace-lm.log", this.aceArgs(lmPort, ["--device", "CPU"], false), track);
    if (!this.deps.external) await this.startYue2();
  }

  /**
   * yue-server starten, wenn Programm und Modelle da sind und er nicht schon läuft (z. B. nach dem Laden der Modelle).
   * Läuft er ohne Transkriptor, der inzwischen da ist, startet er neu: erst dann covert YuE2.
   */
  async startYue2(): Promise<void> {
    const { yue2, yuePort, log } = this.deps;
    if (!yue2.supported() || !yue2.available()) return;
    const child = this.yue2Child;
    if (child && child.exitCode === null && child.signalCode === null) {
      if (this.yue2Covers || !yue2.coverAvailable()) return;
      await this.stopChildren([child]);
      this.yue2Child = undefined;
    }
    try {
      this.yue2Covers = yue2.coverAvailable();
      await this.launch(yue2.bin, yuePort, "yue-server.log", yue2.args(yuePort), (c) => { this.yue2Child = c; });
    } catch (e) {
      log(`YuE2 server could not be started: ${(e as Error).message}`);
    }
  }

  async stop(): Promise<void> {
    const children = [...this.children, ...(this.yue2Child ? [this.yue2Child] : [])];
    this.children = [];
    this.yue2Child = undefined;
    await this.stopChildren(children);
  }

  /** Vom Skript gestartete ace-server auf unseren Ports beenden (macOS: lsof); andere Programme dort bleiben. */
  private async stopExternal(): Promise<void> {
    for (const port of [this.deps.synthPort, this.deps.lmPort]) {
      const listeners = async (): Promise<number[]> => {
        const out = await run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]).then((r) => r.stdout, () => "");   // nichts gefunden = Fehlercode
        const pids: number[] = [];
        for (const pid of out.split("\n").filter(Boolean)) {
          const comm = await run("ps", ["-o", "comm=", "-p", pid]).then((r) => r.stdout.trim(), () => "");
          if (basename(comm) === basename(this.deps.bin)) pids.push(Number(pid));
        }
        return pids;
      };
      const signal = (pids: number[], name: NodeJS.Signals) => pids.forEach((pid) => {
        try { process.kill(pid, name); } catch { /* schon beendet */ }
      });
      signal(await listeners(), "SIGTERM");
      const deadline = Date.now() + STOP_TIMEOUT_MS;
      let left = await listeners();
      while (left.length && Date.now() < deadline) {
        await sleep(250);
        left = await listeners();
      }
      signal(left, "SIGKILL");
      if (left.length) await sleep(500);
    }
  }

  private async stopChildren(children: ChildProcess[]): Promise<void> {
    await Promise.all(children.map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGTERM");
      if (await Promise.race([exited.then(() => true), sleep(STOP_TIMEOUT_MS).then(() => false)])) return;
      child.kill("SIGKILL");
      await exited;
    }));
  }

  /** Argumente für ace-server. Synth: --keep-loaded auf macOS (unified memory), damit Stem Separation Modelle nicht jedes Mal neu lädt */
  private aceArgs(port: number, extraArgs: string[], synth: boolean): string[] {
    const args = ["--host", "127.0.0.1", "--port", String(port), "--models", this.deps.modelsDir, "--max-batch", "1", ...extraArgs];
    if (synth) {
      mkdirSync(this.deps.adaptersDir, { recursive: true });
      args.push("--adapters", this.deps.adaptersDir);
      const conf = this.deps.engineConf.get();
      if (conf.keepLoaded ?? process.platform === "darwin") args.push("--keep-loaded");
      if (conf.vaeChunk) args.push("--vae-chunk", conf.vaeChunk);
    }
    return args;
  }

  /**
   * Startet einen Server und wartet, bis er antwortet. `track` merkt sich den Prozess sofort, damit stop() ihn auch
   * beendet, wenn er nicht rechtzeitig antwortet. Läuft auf dem Port schon einer, bleibt er.
   */
  private async launch(bin: string, port: number, logName: string, args: string[], track: (child: ChildProcess) => void): Promise<void> {
    if (await healthy(port)) {
      // z. B. von einem abgestürzten Vorgänger übrig: weiterverwenden statt am belegten Port zu scheitern
      this.deps.log(`Model server on port ${port} is already running, using it`);
      return;
    }
    const logPath = join(this.deps.dataDir, logName);
    const out = openSync(logPath, "a");
    const { external } = this.deps;
    const child = spawn(bin, args, { stdio: ["ignore", out, out], detached: external });
    if (external) child.unref();
    else track(child);
    let failure: Error | undefined;
    child.once("error", (e) => { failure = e; });
    child.once("exit", (code) => { failure ??= new Error(`model server exited (${code ?? "signal"})`); });
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (failure) throw new Error(`${failure.message}\n${tail(logPath)}`);
      if (await healthy(port)) return;
      await sleep(500);
    }
    throw new Error(`model server on port ${port} did not start in time\n${tail(logPath)}`);
  }
}
