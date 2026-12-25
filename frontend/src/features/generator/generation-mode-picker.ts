// Erzeugung: "Ganzer Song | Cover". Nicht gemerkt: nach dem Neuladen fehlt dem Cover sein Original.
import type { GenerationMode, SongParams } from "../../../../shared/api.ts";

type Mode = Extract<GenerationMode, "full" | "cover">;

export class GenerationModePicker {
  private readonly buttons = document.querySelectorAll<HTMLButtonElement>("[data-genmode]");
  private readonly onChange: (mode: Mode) => void;
  private mode: Mode = "full";

  /** @param onChange Erzeugung gewechselt (Cover zeigt seine Vorlage, blendet die Länge aus …) */
  constructor(onChange: (mode: Mode) => void) {
    this.onChange = onChange;
    this.buttons.forEach((b) => b.addEventListener("click", () => this.setMode(b.dataset.genmode === "cover" ? "cover" : "full")));
    this.setMode("full");
  }

  get current(): Mode {
    return this.mode;
  }

  /** "Wiederverwenden": Erzeugung eines Songs übernehmen; alles außer Cover wird ein ganzer Song. */
  apply(params: SongParams): void {
    this.setMode(params.mode === "cover" ? "cover" : "full");
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    this.buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.genmode === mode)));
    this.onChange(mode);
  }
}
