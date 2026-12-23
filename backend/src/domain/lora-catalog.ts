// LoRAs, die SONIQ zum Laden anbietet: nur mit klarer, freier Lizenz und mit den SFT-Klangmodellen von SONIQ gehört.
// Feste Revision und SHA-256 je Datei. Eigene Dateien liegen daneben im selben Ordner (siehe docs/lora.md).
import type { DitModel } from "../../../shared/api.ts";

export interface CatalogLora {
  /** Ordnername unter models/adapters und damit der Name beim Modellserver */
  id: string;
  name: string;
  author: string;
  license: string;
  /** Seite mit Beschreibung und Lizenz */
  page: string;
  url: string;
  sha256: string;
  mb: number;
  model: DitModel;
  /** Kommt in die adapter_config.json; ohne sie nähme acestep.cpp alpha = rank */
  alpha: number;
  /** Empfohlene Stärke */
  scale: number;
  /** Wort, auf das die LoRA trainiert ist; kommt vor die Beschreibung */
  trigger?: string;
}

const HF = "https://huggingface.co";
const INSTRUMENTS = `${HF}/einaux/acentaur-character-adapters`;
const INSTRUMENTS_REV = "69d44cc228004bf2a453deaa5ee1bfb2db883f46";

/** DiffSynth-Studio (Apache 2.0), unverändert gespiegelt; rank 32, ohne eigenes alpha */
function instrument(id: string, name: string, sha256: string): CatalogLora {
  return {
    id, name, author: "DiffSynth-Studio", license: "Apache 2.0", page: INSTRUMENTS,
    url: `${INSTRUMENTS}/resolve/${INSTRUMENTS_REV}/${id}/model.safetensors`, sha256, mb: 319, model: "xl", alpha: 32, scale: 1,
  };
}

function louisAmas(id: string, name: string, repo: string, rev: string, sha256: string, scale: number, trigger: string): CatalogLora {
  const page = `${HF}/LouisAmas/${repo}`;
  return {
    id, name, author: "LouisAmas", license: "MIT", page,
    url: `${page}/resolve/${rev}/adapter_model.safetensors`, sha256, mb: 336, model: "xl", alpha: 256, scale, trigger,
  };
}

/** Fingerstyle, vom Autor selbst eingespielt; für das Standardmodell (Base) trainiert, empfohlen 0,2 bis 0,7 */
const ACOUSTIC = `${HF}/DisturbingTheField/ACE-Step-v1.5-acoustic-guitar-and-a-merge-LoRA`;

export const LORA_CATALOG: readonly CatalogLora[] = [
  instrument("guitar", "Guitar", "cde6dd7938a774031e9a46c3b272b43810e21747ee7ae9e6c12160c0918cad94"),
  {
    id: "acoustic", name: "Acoustic guitar", author: "DisturbingTheField", license: "MIT", page: ACOUSTIC,
    url: `${ACOUSTIC}/resolve/041aa44bbd79a685fa40d652078ecd6c91da18e9/adapter_model.safetensors`,
    sha256: "58adb4f3d4fd3f9bd270560bf8446314a424410aafb32870bed3099937bcc77f", mb: 176, model: "standard", alpha: 128, scale: 0.6,
  },
  instrument("drums", "Drums", "3c53df762331f28c4f7d449711d0f3ad59c2724db2e8b9b02464660df381ea4e"),
  instrument("piano", "Piano", "068d515d29b695d419e4d336b543593d8f7c9d4a460d1f6be69af5cc85add3c4"),
  louisAmas("trance-90s", "90s Trance", "acestep-1.5-xl-sft-lora-90s-trance", "a8a7ae909cdbb28cd0cbbeb6476954b92d8e1ac2",
    "baeea3c872b6f4b3474d3ee7d5b4a06422d883edd57e86a7e6e6aff61de79385", 1.4, "ys_trance90s"),
  louisAmas("ambient-downtempo", "Ambient / Downtempo", "acestep-1.5-xl-sft-lora-ambient-downtempo", "50098a5da004195c8129d3cdcc743f6c4b04cf4a",
    "98340fff4ac126ef0e9160be12e2d6529e1fe95cf3163c55fe76abf753b841bf", 1, "ys_ambient"),
];
