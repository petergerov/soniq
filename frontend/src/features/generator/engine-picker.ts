// Engine: ACE-Step, YuE2, LeVo 2 oder Stable Audio. Die Auswahl erscheint nur, wenn neben ACE-Step mindestens eine weitere Engine
// eingerichtet ist (YuE2: Einstellungen › YuE2, LeVo 2 und Stable Audio: install.command); Knöpfe fehlender Engines sind ausgeblendet.
// Die Wahl wird pro Browser gemerkt. YuE2 und LeVo 2 erzeugen nur ganze Songs und wählen Tempo, Tonart und Takt
// selbst, Stable Audio nur Instrumentals: das Formular blendet dann aus, was sie nicht nutzen (siehe GeneratorForm.engineChanged).
import { MUSIC_ENGINES, type MusicEngineId } from "../../../../shared/api.ts";
import { byId } from "../../core/dom.ts";
import { storage } from "../../core/storage.ts";

const ENGINE_KEY = "genEngine";

function engineId(value: string | null | undefined): MusicEngineId {
  return (MUSIC_ENGINES as readonly string[]).includes(value ?? "") ? value as MusicEngineId : "ace";
}

export class EnginePicker {
  private readonly box = byId("engineBox");
  private readonly hints = this.box.querySelectorAll<HTMLElement>("[data-engine-hint]");
  private readonly buttons = this.box.querySelectorAll<HTMLButtonElement>("[data-engine]");
  private readonly onChange: (engine: MusicEngineId) => void;
  private chosen: MusicEngineId = engineId(storage.get(ENGINE_KEY));
  /** Eingerichtete Engines; bis die Einstellungen geladen sind nur ACE-Step (sonst blitzt die Auswahl kurz auf) */
  private available = new Set<MusicEngineId>(["ace"]);

  constructor(onChange: (engine: MusicEngineId) => void) {
    this.onChange = onChange;
    this.buttons.forEach((b) => b.addEventListener("click", () => this.set(engineId(b.dataset.engine))));
    this.render();
  }

  /** Engine für den Auftrag: die gewählte, wenn sie eingerichtet ist, sonst ACE-Step */
  get current(): MusicEngineId {
    return this.available.has(this.chosen) ? this.chosen : "ace";
  }

  /** Ist die Engine eingerichtet? (ACE-Step immer) */
  setAvailable(engine: Exclude<MusicEngineId, "ace">, available: boolean): void {
    if (available) this.available.add(engine);
    else this.available.delete(engine);
    this.render();
  }

  set(engine: MusicEngineId): void {
    this.chosen = engine;
    storage.set(ENGINE_KEY, engine);
    this.render();
  }

  private render(): void {
    const current = this.current;
    this.box.hidden = this.available.size < 2;
    this.hints.forEach((h) => { h.hidden = h.dataset.engineHint !== current; });
    this.buttons.forEach((b) => {
      b.hidden = !this.available.has(engineId(b.dataset.engine));
      b.setAttribute("aria-pressed", String(b.dataset.engine === current));
    });
    this.onChange(current);
  }
}
