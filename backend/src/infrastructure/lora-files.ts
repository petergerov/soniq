// Ordner models/adapters, so gelesen wie von acestep.cpp (registry_scan_adapters): einzelne .safetensors-Dateien und
// Ordner mit adapter_model.safetensors. Aus dem Kopf der Datei folgt, ob acestep.cpp sie laden kann und für welches Klangmodell.
import { closeSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import type { DitModel } from "../../../shared/api.ts";

export interface LoraFile {
  id: string;
  mb: number;
  /** LoRA oder LoKr (LoHa und andere kann acestep.cpp nicht) */
  supported: boolean;
  /** undefined = nicht erkennbar (LoKr) */
  model: DitModel | undefined;
}

export const LORA_WEIGHTS = "adapter_model.safetensors";
const MAX_HEADER = 32 << 20;
/** Breite der Transformer-Schichten: Eingang jeder k-, q- und v-Projektion der Cross-Attention */
const WIDTHS: Record<number, DitModel> = { 2560: "xl", 2048: "standard" };

type Header = Record<string, { shape?: number[] }>;

function readHeader(path: string): Header {
  const fd = openSync(path, "r");
  try {
    const size = Buffer.alloc(8);
    if (readSync(fd, size, 0, 8, 0) < 8) return {};
    const length = Number(size.readBigUInt64LE());
    if (!length || length > MAX_HEADER) return {};
    const json = Buffer.alloc(length);
    if (readSync(fd, json, 0, length, 8) < length) return {};
    return JSON.parse(json.toString("utf8")) as Header;
  } catch {
    return {};
  } finally {
    closeSync(fd);
  }
}

export function inspectHeader(header: Header): Pick<LoraFile, "supported" | "model"> {
  const keys = Object.keys(header);
  const down = keys.find((k) => /cross_attn\.[kqv]_proj\.lora_(A|down)\./.test(k));
  return {
    supported: keys.some((k) => /\.lora_(A|down)\.|\.lokr_w1$/.test(k)),
    model: WIDTHS[(down && header[down]?.shape?.[1]) || 0],
  };
}

export class LoraFiles {
  readonly dir: string;
  /** Kopf nur einmal je Dateistand lesen */
  private readonly cache = new Map<string, { stamp: string; info: Pick<LoraFile, "supported" | "model"> }>();

  constructor(dir: string) {
    this.dir = dir;
  }

  list(): LoraFile[] {
    let names: string[];
    try {
      names = readdirSync(this.dir).sort();
    } catch {
      return [];
    }
    return names.flatMap((id) => {
      const path = join(this.dir, id);
      const file = id.endsWith(".safetensors") ? this.read(id, path) : undefined;
      return file ?? this.read(id, join(path, LORA_WEIGHTS)) ?? [];
    });
  }

  private read(id: string, path: string): LoraFile | undefined {
    try {
      const s = statSync(path);
      if (!s.isFile()) return undefined;
      const stamp = `${s.size}:${s.mtimeMs}`;
      let entry = this.cache.get(path);
      if (entry?.stamp !== stamp) {
        entry = { stamp, info: inspectHeader(readHeader(path)) };
        this.cache.set(path, entry);
      }
      return { id, mb: Math.round(s.size / 1_000_000), ...entry.info };
    } catch {
      return undefined;
    }
  }
}
