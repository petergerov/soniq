// LoRAs für das Klangmodell (ideas.md, Idee 25): Liste aus Katalog und eigenem Ordner, Laden, Prüfung vor dem Auftrag.
// Der Modellserver liest den Ordner nur beim Start. Die fertige App startet ihn bei Bedarf selbst neu; in der lokalen
// Installation macht das der Nutzer (SONIQ stoppen und starten).
import { mkdirSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DitModel, LoraInfo, LoraList } from "../../../shared/api.ts";
import { AppError } from "../domain/errors.ts";
import { LORA_CATALOG, type CatalogLora } from "../domain/lora-catalog.ts";
import type { LoraLookup } from "../domain/music-engine.ts";
import { LORA_WEIGHTS, type LoraFiles } from "../infrastructure/lora-files.ts";
import { downloadModel } from "../infrastructure/model-downloader.ts";

export interface LoraServiceDeps {
  files: LoraFiles;
  ditInstalled: (model: DitModel) => boolean;
  serverUrl: () => string;
  /** Rechnet oder wartet gerade etwas? Dann startet der Modellserver nicht neu */
  busy: () => boolean;
  /** Modellserver neu starten (nur fertige App, sonst undefined) */
  restartEngine: (() => Promise<void>) | undefined;
  log: (message: string) => void;
}

const MB = 1_000_000;
/** Platz, der nach dem Laden frei bleiben soll */
const RESERVE_MB = 1000;
const PROPS_TIMEOUT_MS = 2000;

export class LoraService {
  private readonly deps: LoraServiceDeps;
  private loading: { id: string; bytes: number } | undefined;
  private error: LoraList["error"] = null;
  private restarting: Promise<void> | undefined;

  constructor(deps: LoraServiceDeps) {
    this.deps = deps;
  }

  async list(): Promise<LoraList> {
    const known = await this.knownToServer();
    const files = this.deps.files.list();
    const catalog = LORA_CATALOG.map((c): LoraInfo => {
      const installed = files.some((f) => f.id === c.id);
      return {
        id: c.id, name: c.name, own: false, installed, mb: c.mb, scale: c.scale, model: c.model, supported: true,
        model_installed: this.deps.ditInstalled(c.model), needs_restart: this.needsRestart(c.id, installed, known),
        author: c.author, license: c.license, page: c.page,
      };
    });
    const own = files.filter((f) => !LORA_CATALOG.some((c) => c.id === f.id)).map((f): LoraInfo => ({
      id: f.id, name: f.id.replace(/\.safetensors$/, ""), own: true, installed: true, mb: f.mb, scale: 1, model: f.model ?? null,
      supported: f.supported, model_installed: !f.model || this.deps.ditInstalled(f.model), needs_restart: this.needsRestart(f.id, true, known),
    }));
    return {
      dir: this.deps.files.dir, loras: [...catalog, ...own], error: this.error,
      loading: this.loading ? { id: this.loading.id, done_mb: Math.round(this.loading.bytes / MB) } : null,
    };
  }

  /** Lädt eine LoRA des Katalogs im Hintergrund; den Fortschritt liefert list(). */
  download(id: string): Promise<LoraList> {
    const lora = LORA_CATALOG.find((c) => c.id === id);
    if (!lora) throw new AppError("not_found");
    if (this.loading) throw new AppError("conflict", "setup_busy");
    if (!this.installed(id)) {
      mkdirSync(this.deps.files.dir, { recursive: true });
      this.checkDisk(lora.mb);
      this.error = null;
      this.loading = { id, bytes: 0 };
      void this.fetch(lora);
    }
    return this.list();
  }

  installed(id: string): boolean {
    return this.deps.files.list().some((f) => f.id === id && f.supported);
  }

  /** Vor dem Auftrag: LoRA und ihr Klangmodell sind da, und der Modellserver kennt sie. */
  async check(id: string): Promise<void> {
    const file = this.deps.files.list().find((f) => f.id === id);
    if (!file?.supported) throw new AppError("bad_request", "lora_missing", { name: id });
    if (file.model && !this.deps.ditInstalled(file.model)) throw new AppError("bad_request", file.model === "xl" ? "xl_missing" : "lora_missing", { name: id });
    await this.restarting;
    const known = await this.knownToServer();
    if (!known || known.has(id)) return;   // Server antwortet nicht: das meldet der Auftrag selbst
    if (!this.deps.restartEngine || this.deps.busy()) throw new AppError("conflict", "lora_restart");
    this.restarting ??= this.deps.restartEngine().finally(() => { this.restarting = undefined; });
    await this.restarting;
  }

  /** Für die Engine: Klangmodell und Triggerwort der LoRA */
  readonly lookup: LoraLookup = (id) => {
    const entry = LORA_CATALOG.find((c) => c.id === id);
    return entry ?? this.deps.files.list().find((f) => f.id === id);
  };

  private needsRestart(id: string, installed: boolean, known: Set<string> | undefined): boolean {
    return !this.deps.restartEngine && installed && !!known && !known.has(id);
  }

  /** Namen, die der laufende Modellserver kennt; undefined = er antwortet nicht */
  private async knownToServer(): Promise<Set<string> | undefined> {
    try {
      const r = await fetch(`${this.deps.serverUrl().replace(/\/+$/, "")}/props`, { signal: AbortSignal.timeout(PROPS_TIMEOUT_MS) });
      if (!r.ok) return undefined;
      const props = (await r.json()) as { adapters?: unknown };
      return new Set(Array.isArray(props.adapters) ? props.adapters.map(String) : []);
    } catch {
      return undefined;
    }
  }

  private async fetch(lora: CatalogLora): Promise<void> {
    const dir = join(this.deps.files.dir, lora.id);
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "adapter_config.json"), `${JSON.stringify({ lora_alpha: lora.alpha, source: lora.page, license: lora.license })}\n`);
      await downloadModel(lora.url, dir, LORA_WEIGHTS, lora.sha256, (bytes) => { if (this.loading) this.loading.bytes = bytes; }, new AbortController().signal);
      this.deps.log(`LoRA ${lora.id} downloaded`);
    } catch (e) {
      this.error = { id: lora.id, message: (e as Error).message };
      this.deps.log(`LoRA ${lora.id} could not be downloaded: ${(e as Error).message}`);
    } finally {
      this.loading = undefined;
    }
  }

  private checkDisk(mb: number): void {
    const s = statfsSync(this.deps.files.dir);
    const free = (s.bavail * s.bsize) / MB;
    if (free < mb + RESERVE_MB) throw new AppError("bad_request", "setup_disk", { need: Math.ceil((mb + RESERVE_MB) / 1000), free: Math.floor(free / 1000) });
  }
}
