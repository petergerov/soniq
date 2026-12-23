// LoRA für das Klangmodell (ideas.md, Idee 25): Auswahl aus Katalog und eigenem Ordner, Stärke, Laden mit Fortschritt.
// Nur für ACE-Step und nicht bei „Spur für Spur“ (siehe GeneratorForm.updateFields).
import { MAX_LORA_SCALE, type LoraChoice, type LoraInfo, type LoraList } from "../../../../shared/api.ts";
import type { ApiClient } from "../../core/api-client.ts";
import { errorDialog } from "../../core/dialogs.ts";
import { byId } from "../../core/dom.ts";
import type { Translate } from "../../i18n/i18n.ts";
import { BubbleSlider } from "./bubble-slider.ts";

const POLL_MS = 1000;
/** Namen, die übersetzt werden; alle anderen kommen so vom Server */
const TRANSLATED = new Set(["guitar", "acoustic", "drums", "piano"]);

export class LoraPicker {
  private readonly api: ApiClient;
  private readonly t: Translate;
  private readonly select = byId<HTMLSelectElement>("loraSelect");
  private readonly strengthBox = byId("loraStrength");
  private readonly info = byId("loraInfo");
  private readonly link = byId<HTMLAnchorElement>("loraLink");
  private readonly loadButton = byId<HTMLButtonElement>("loraLoad");
  private readonly strength: BubbleSlider;
  private data: LoraList | null = null;
  private chosen = "";
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(deps: { api: ApiClient; t: Translate }) {
    this.api = deps.api;
    this.t = deps.t;
    this.strength = new BubbleSlider(this.strengthBox.querySelector<HTMLElement>(".slider")!);
    this.select.addEventListener("change", () => {
      this.chosen = this.select.value;
      this.strength.value = this.current?.scale ?? 1;
      this.render();
    });
    // Beim Öffnen neu lesen: eigene Dateien können inzwischen im Ordner liegen
    this.select.addEventListener("focus", () => void this.refresh());
    this.loadButton.addEventListener("click", () => void this.load());
    this.render();
    void this.refresh();
  }

  /** Leer = ohne LoRA */
  get value(): LoraChoice {
    return this.chosen ? { adapter: this.chosen, adapter_scale: this.strength.value } : {};
  }

  set(choice: LoraChoice): void {
    this.chosen = choice.adapter ?? "";
    const scale = choice.adapter_scale ?? 1;
    this.strength.value = Math.max(-MAX_LORA_SCALE, Math.min(MAX_LORA_SCALE, scale));
    this.render();
  }

  refreshTexts(): void {
    this.render();
  }

  private get current(): LoraInfo | undefined {
    return this.data?.loras.find((l) => l.id === this.chosen);
  }

  private async refresh(): Promise<void> {
    try {
      this.show(await this.api.loras());
    } catch {
      // Server gerade nicht erreichbar: die Statusanzeige meldet es
      if (this.data?.loading) this.poll();
    }
  }

  private async load(): Promise<void> {
    this.loadButton.disabled = true;
    try {
      this.show(await this.api.downloadLora(this.chosen));
    } catch (e) {
      void errorDialog(this.t, e);
      this.render();
    }
  }

  private show(data: LoraList): void {
    this.data = data;
    this.render();
    if (data.loading) this.poll();
  }

  private poll(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.refresh(), POLL_MS);
  }

  private name(l: LoraInfo): string {
    return TRANSLATED.has(l.id) && !l.own ? this.t(`lora_${l.id}`) : l.name;
  }

  private render(): void {
    this.renderOptions();
    const l = this.current;
    this.strengthBox.hidden = !this.chosen;
    this.info.textContent = this.status(l);
    this.link.hidden = !l?.page;
    if (l?.page) {
      this.link.href = l.page;
      this.link.textContent = `${l.author} · ${l.license}`;
    }
    this.loadButton.hidden = !l || l.installed;
    this.loadButton.disabled = !!this.data?.loading;
    if (l) this.loadButton.textContent = this.t("lora_load", l.mb);
  }

  /** Nur bei Änderung neu aufbauen: sonst schlösse sich die geöffnete Liste */
  private renderOptions(): void {
    const loras = this.data?.loras ?? [];
    const option = (l: LoraInfo) => {
      const o = new Option(l.supported ? this.name(l) : `${this.name(l)} (${this.t("lora_unsupported")})`, l.id);
      o.disabled = !l.supported;
      return o;
    };
    const group = (label: string, items: LoraInfo[]) => {
      if (!items.length) return [];
      const g = document.createElement("optgroup");
      g.label = label;
      g.append(...items.map(option));
      return [g];
    };
    const nodes: HTMLElement[] = [
      new Option(this.t("lora_none"), ""),
      ...group(this.t("lora_installed"), loras.filter((l) => l.installed)),
      ...group(this.t("lora_available"), loras.filter((l) => !l.installed)),
    ];
    // Aus einem Song oder einer Vorlage, Datei nicht mehr da (oder Liste noch nicht geladen)
    if (this.chosen && !this.current) nodes.push(new Option(this.chosen, this.chosen));
    const next = document.createElement("select");
    next.append(...nodes);
    if (next.innerHTML !== this.select.innerHTML) this.select.replaceChildren(...nodes);
    this.select.value = this.chosen;
  }

  private status(l: LoraInfo | undefined): string {
    const { data } = this;
    if (!this.chosen) return data ? this.t("lora_own", data.dir) : "";
    if (!l) return data ? this.t("lora_gone") : "";
    if (data?.loading?.id === l.id) return this.t("lora_loading", data.loading.done_mb, l.mb);
    if (data?.error?.id === l.id && !l.installed) return `${this.t("error")}: ${data.error.message}`;
    if (!l.model_installed) return this.t("lora_needs_xl");
    if (l.needs_restart) return this.t("lora_restart");
    return l.model ? this.t(l.model === "xl" ? "lora_uses_xl" : "lora_uses_standard") : "";
  }
}
