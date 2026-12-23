// Formular zum Erzeugen: liest die Eingaben, schickt den Auftrag, übernimmt Werte aus Songs und Analysen.
import type { AnalyzeResult, GenerateRequest, GenerationMode, MusicEngineId, PresetValues, Song } from "../../../../shared/api.ts";
import type { ApiClient } from "../../core/api-client.ts";
import { errorDialog } from "../../core/dialogs.ts";
import { byId, restartAnimation, scrollToTop } from "../../core/dom.ts";
import { setPackagedApp } from "../../core/stems-hint.ts";
import { storage } from "../../core/storage.ts";
import type { Translate } from "../../i18n/i18n.ts";
import { CoverLyrics } from "./cover-lyrics.ts";
import { CoverSource } from "./cover-source.ts";
import type { ExampleSong } from "./example-songs.ts";
import { BubbleSlider } from "./bubble-slider.ts";
import { EnginePicker } from "./engine-picker.ts";
import { LoraPicker } from "./lora-picker.ts";
import { LyricsEditor } from "./lyrics-editor.ts";
import { PresetPicker } from "./preset-picker.ts";
import { PromptBlocks } from "./prompt-blocks.ts";
import { SamplingControls } from "./sampling-controls.ts";
import { isThemeId, promptBlock, randomPrompt, randomStyle, randomTitle, setPromptBlock, type DiceOptions, type ThemeId, varyPrompt, varyStyle } from "./random-content.ts";
import { StyleAxisSliders } from "./style-axis-sliders.ts";
import { TrackPicker } from "./track-picker.ts";
import { VoicePicker } from "./voice-picker.ts";
import { StyleChips } from "./style-chips.ts";

interface FormControls extends HTMLFormControlsCollection {
  title: HTMLInputElement;
  prompt: HTMLTextAreaElement;
  style: HTMLTextAreaElement;
  instrumental: HTMLInputElement;
  keep_caption: HTMLInputElement;
  lyrics: HTMLTextAreaElement;
  vocal_language: HTMLSelectElement;
  keyscale: HTMLSelectElement;
  timesignature: HTMLSelectElement;
  seed: HTMLInputElement;
}

export interface GeneratorFormDeps {
  api: ApiClient;
  t: Translate;
  /** Ordner, in dem neue Songs landen (null = unsortiert) */
  targetFolder: () => string | null;
  /** Nach erfolgreichem Auftrag */
  onQueued: () => void;
  /** Begriffe aus den Favoriten; die Würfel greifen öfter zu ihnen */
  preferredTerms: () => ReadonlySet<string>;
}

const DEFAULTS = { duration: 90, inferenceSteps: 50, lmTemperature: 0.85, language: "en" };

/** Felder, die Zufall und Variation unverändert lassen (pro Browser gemerkt). */
type LockableField = "prompt" | "style";
const LOCKS_KEY = "lockedFields";
const THEME_KEY = "diceTheme";
/** So viele Würfelschritte lassen sich mit ↶ zurücknehmen. */
const HISTORY_LIMIT = 30;
/** Felder, die nur ACE-Step nutzt: YuE2 und LeVo 2 wählen Tempo, Tonart und Takt selbst, ohne Sampling wie ACE-Step. */
const ACE_ONLY_FIELDS = ["bpmBox", "stepsBox", "varianceBox", "keyBox", "timesigBox", "samplingBox"] as const;
/** Diese davon nutzen auch Stable Audio und MiniMax-Music3 (sie gehen in den Prompt). */
const PROMPT_FIELDS: readonly string[] = ["bpmBox", "keyBox"];
/** So lange bleibt der Hinweis „Prompt oder Stil fehlt“ stehen, wenn niemand etwas einträgt. */
const HINT_MS = 8000;

interface DiceSnapshot { prompt: string; style: string }

/** Auswahlfeld setzen; unbekannte Werte werden ergänzt (Tonart aus der Analyse) oder fallen auf Auto zurück. */
function setSelect(select: HTMLSelectElement, value: string | null | undefined, addUnknown = false): void {
  let v = value || "";
  if (![...select.options].some((o) => o.value === v)) {
    if (addUnknown) select.add(new Option(v, v));
    else v = "";
  }
  select.value = v;
}

/** Nur echter Text außerhalb von [Strukturmarkern] zählt als Gesang. */
function hasVocals(lyrics: string): boolean {
  return lyrics.replace(/\[[^\]]*\]/g, "").trim().length > 0;
}

export class GeneratorForm {
  private readonly deps: GeneratorFormDeps;
  private readonly form: HTMLFormElement;
  private readonly f: FormControls;
  private readonly button: HTMLButtonElement;
  /** Hinweis über dem Generieren-Knopf, wenn Prompt und Stil leer sind */
  private readonly hint: HTMLElement;
  private hintTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly styleChips: StyleChips;
  private readonly styleAxes: StyleAxisSliders;
  private readonly voice: VoicePicker;
  private readonly trackPicker: TrackPicker;
  private readonly coverSource: CoverSource;
  private readonly coverLyrics: CoverLyrics;
  private readonly sampling: SamplingControls;
  private readonly lora: LoraPicker;
  private readonly lyrics: LyricsEditor;
  private readonly sliders: Record<"duration" | "bpm" | "steps" | "temperature" | "variants", BubbleSlider>;
  private readonly engine: EnginePicker;
  private readonly locked = new Set<LockableField>(storage.getJson<LockableField[]>(LOCKS_KEY, []));
  /** Prompt und Stil vor jedem Würfeln, für ↶ */
  private readonly history: DiceSnapshot[] = [];
  private readonly undoButton: HTMLButtonElement;
  private readonly themeSelect: HTMLSelectElement;
  private readonly blocks: PromptBlocks;
  private readonly similarButton: HTMLButtonElement;
  private readonly presets: PresetPicker;
  /** Letzte Analyse, für „Ähnlich, aber anders“ */
  private lastAnalysis: AnalyzeResult | null = null;
  /** YuE2 covert (Modelle für die Partitur liegen bereit) */
  private yue2Cover = false;
  /** Spuren-Modell von ACE-Step da? */
  private stemsAvailable = false;

  constructor(deps: GeneratorFormDeps) {
    this.deps = deps;
    this.form = byId<HTMLFormElement>("genForm");
    this.f = this.form.elements as FormControls;
    this.button = byId<HTMLButtonElement>("genBtn");
    this.hint = byId("genHint");
    this.undoButton = byId<HTMLButtonElement>("undoBtn");
    this.themeSelect = byId<HTMLSelectElement>("themeSelect");
    const savedTheme = storage.get(THEME_KEY);
    this.themeSelect.value = isThemeId(savedTheme) ? savedTheme : "all";
    this.blocks = new PromptBlocks({ field: this.f.prompt, root: this.form.querySelector(".blocks")!, dice: () => this.dice, beforeChange: () => this.remember() });
    this.similarButton = byId<HTMLButtonElement>("similarBtn");
    this.styleChips = new StyleChips(this.f.style, byId("tagChips"));
    this.styleAxes = new StyleAxisSliders(this.f.style, this.form.querySelector(".axes")!, () => this.remember());
    this.voice = new VoicePicker(this.f.style, byId("voiceBox"), () => this.remember());
    this.lyrics = new LyricsEditor({ instrumental: this.f.instrumental, lyrics: this.f.lyrics }, deps.t);
    this.coverSource = new CoverSource({ api: deps.api, t: deps.t, onChange: () => this.coverLyrics?.refresh() });
    this.coverLyrics = new CoverLyrics({
      api: deps.api, t: deps.t, lyrics: this.lyrics, source: () => this.coverSource.source, onLanguage: (lang) => this.setLanguage(lang),
    });
    this.lyrics.onChange = () => this.coverLyrics.refresh();
    this.sampling = new SamplingControls(deps.t);
    this.lora = new LoraPicker({ api: deps.api, t: deps.t });
    // Nach dem Lyrics-Editor: die Spurauswahl fragt ihn, ob "Instrumental" gewählt ist
    this.trackPicker = new TrackPicker({ t: deps.t, instrumental: () => this.lyrics.instrumental, onModeChange: (mode) => this.modeChanged(mode) });
    // Spur für Spur geht nur mit dem Spuren-Modell; die Einstellungen sagen, ob es da ist
    void deps.api.settings().then((s) => {
      setPackagedApp(s.packaged);
      this.setStemsAvailable(s.stems_available);
      this.coverLyrics.setAvailable(s.speech_available ?? false);
      this.setEnginesAvailable(s.yue2_available, s.levo2_available, s.yue2_cover ?? false, s.stable_available ?? false, s.minimax_available ?? false);
    }, () => {});
    const slider = (name: string, onChange?: () => void) => new BubbleSlider(this.form.querySelector(`input[name="${name}"]`)!.closest<HTMLElement>(".slider")!, onChange);
    this.sliders = {
      duration: slider("duration"),
      bpm: slider("bpm"),
      steps: slider("inference_steps"),
      temperature: slider("lm_temperature"),
      variants: slider("variants", () => this.updateButton()),
    };
    // Nach Spurauswahl und Reglern: der Wechsel der Engine blendet Felder aus und setzt die Erzeugung zurück
    this.engine = new EnginePicker((engine) => this.engineChanged(engine));
    this.bindDice();
    this.bindSubmit();
    this.updateButton();
    this.presets = new PresetPicker({
      api: deps.api, t: deps.t, read: () => this.presetValues(), apply: (v) => this.applyPreset(v), applyExample: (e) => this.applyExample(e),
    });
  }

  /** Alles außer Idee, Titel, Lyrics und Seed, für eine Vorlage. */
  presetValues(): PresetValues {
    const bpm = this.sliders.bpm;
    return {
      style: this.f.style.value,
      vocals: this.lyrics.instrumental ? "instrumental" : "song",
      vocal_language: this.f.vocal_language.value,
      duration: this.sliders.duration.value,
      bpm: bpm.value <= bpm.min ? 0 : bpm.value,
      keyscale: this.f.keyscale.value,
      timesignature: this.f.timesignature.value,
      inference_steps: this.sliders.steps.value,
      lm_temperature: this.sliders.temperature.value,
      variants: this.sliders.variants.value,
      theme: this.theme,
      ...this.sampling.value,
      ...this.lora.value,
    };
  }

  /** Vorlage laden; Idee, Titel, eigene Lyrics und Seed bleiben. */
  applyPreset(v: PresetValues): void {
    this.remember();
    this.f.style.value = v.style;
    if (v.vocals === "instrumental") this.lyrics.setInstrumental();
    else this.lyrics.setSong();
    if ([...this.f.vocal_language.options].some((o) => o.value === v.vocal_language)) this.f.vocal_language.value = v.vocal_language;
    this.sliders.duration.value = v.duration;
    this.sliders.bpm.value = v.bpm || this.sliders.bpm.min;
    this.sliders.steps.value = v.inference_steps;
    this.sliders.temperature.value = v.lm_temperature;
    this.sliders.variants.value = v.variants;
    this.sampling.set(v);   // ältere Vorlagen ohne Sampling: Vorgaben
    this.lora.set(v);
    setSelect(this.f.keyscale, v.keyscale, true);
    setSelect(this.f.timesignature, v.timesignature);
    if (isThemeId(v.theme)) {
      this.themeSelect.value = v.theme;
      storage.set(THEME_KEY, v.theme);
    }
    this.syncStyle();
    this.blocks.sync();
    this.updateButton();
  }

  /**
   * Beispiel-Song: seine Einstellungen wie eine Vorlage, dazu Titel, Prompt und Lyrics. Iterationen, Varianz,
   * Versionen und Würfel-Thema bleiben, ↶ bringt Prompt und Stil zurück. Ein Cover endet hier (Beispiele sind neue Songs).
   */
  applyExample(example: ExampleSong): void {
    this.applyPreset({ ...this.presetValues(), ...example.values });
    if (this.trackPicker.current === "cover") this.trackPicker.setMode("full");
    this.f.title.value = example.title;
    this.f.prompt.value = example.prompt;
    if (example.values.vocals === "song") this.lyrics.setOwn(example.lyrics);
    this.blocks.sync();
  }

  /** Zufall: Prompt und Stil neu würfeln, gesperrte Felder bleiben. */
  random(): void {
    this.rollBoth(() => randomPrompt(this.dice), (_, withVocals) => randomStyle(withVocals, this.dice), byId("randomBtn"));
  }

  /** Variation: Prompt und Stil leicht abwandeln, gesperrte Felder bleiben. */
  vary(): void {
    this.rollBoth((text) => varyPrompt(text, this.dice), (text, withVocals) => varyStyle(text, withVocals, this.dice), byId("varyBtn"));
  }

  /** Letzten Würfelschritt zurücknehmen. */
  undo(): void {
    const last = this.history.pop();
    if (!last) return;
    this.f.prompt.value = last.prompt;
    this.f.style.value = last.style;
    this.syncStyle();
    this.blocks.sync();
    this.updateUndo();
  }

  /** Zwei Songs kreuzen: Stil von A, Szene von B (ohne erkannte Szene: der ganze Prompt von B). */
  cross(a: Song, b: Song): void {
    this.remember();
    const promptA = a.params.prompt ?? "";
    const promptB = b.params.prompt ?? b.params.caption;
    const sceneB = promptBlock(promptB, "scene");
    this.f.style.value = a.params.style || a.params.caption;   // ohne Stil: die ganze Beschreibung von A
    this.f.prompt.value = sceneB && promptA ? setPromptBlock(promptA, "scene", sceneB) : promptB;
    this.f.title.value = randomTitle();
    this.syncStyle();
    this.blocks.sync();
    scrollToTop();
  }

  /** Wie ein Klick auf Generieren (Tastenkürzel). */
  submit(): void {
    this.form.requestSubmit();
  }

  /** YuE2, LeVo 2, Stable Audio bzw. MiniMax-Music3 sind (jetzt) eingerichtet oder nicht, YuE2 covert oder nicht: die Engine-Auswahl anpassen. */
  setEnginesAvailable(yue2: boolean, levo2: boolean, yue2Cover: boolean, stable: boolean, minimax: boolean): void {
    this.yue2Cover = yue2Cover;
    this.engine.setAvailable("yue2", yue2);
    this.engine.setAvailable("levo2", levo2);
    this.engine.setAvailable("stable", stable);
    this.engine.setAvailable("minimax", minimax);
  }

  /** Spuren-Modell ist (jetzt) da bzw. fehlt: "Spur für Spur" und Gesang zu Stable Audio freigeben oder sperren. */
  setStemsAvailable(available: boolean): void {
    this.stemsAvailable = available;
    this.trackPicker.setAvailable(available);
    this.updateFields();
  }

  /** Texte neu setzen (nach Sprachwechsel). */
  refreshTexts(): void {
    Object.values(this.sliders).forEach((s) => s.update());
    this.presets.refreshTexts();
    this.trackPicker.refreshTexts();
    this.coverSource.refreshTexts();
    this.coverLyrics.refresh();
    this.sampling.refreshTexts();
    this.lora.refreshTexts();
    this.lyrics.sync();
    this.updateButton();
    if (!this.hint.hidden) this.hint.textContent = this.deps.t("need_prompt");
  }

  /** Einstellungen eines vorhandenen Songs übernehmen ("wiederverwenden"). */
  fill(song: Song): void {
    const p = song.params;
    this.f.title.value = song.title || "";
    this.f.style.value = p.style ?? p.caption;   // ältere Songs haben nur einen Text
    this.f.prompt.value = p.prompt ?? "";
    this.syncStyle();
    this.blocks.sync();
    this.f.keep_caption.checked = true;          // Prompt wörtlich ist fest die Vorgabe
    this.lyrics.load(p.lyrics || "");
    this.engine.set(p.engine ?? "ace");
    this.coverSource.apply(p);
    this.trackPicker.apply(p);
    this.sliders.duration.value = p.duration || DEFAULTS.duration;
    this.sliders.bpm.value = p.bpm || this.sliders.bpm.min;
    this.sliders.steps.value = p.inference_steps || DEFAULTS.inferenceSteps;
    this.sliders.temperature.value = p.lm_temperature ?? DEFAULTS.lmTemperature;   // ältere Songs liefen mit der Modell-Vorgabe
    this.sliders.variants.value = 1;
    this.sampling.set(p);
    this.lora.set(p);
    this.updateButton();
    setSelect(this.f.keyscale, p.keyscale, true);
    setSelect(this.f.timesignature, p.timesignature);
    this.f.vocal_language.value = p.vocal_language || DEFAULTS.language;
    this.f.seed.value = "";   // neuer Seed: mit dem alten käme bei gleichen Einstellungen derselbe Song (Spur für Spur bitgenau)
    byId<HTMLDetailsElement>("advBox").open = true;
    scrollToTop();
  }

  /**
   * Cover eines Songs der Bibliothek: Original und seine Lyrics übernehmen; Prompt und Stil bleiben für den neuen
   * Stil. Tempo, Tonart und Takt auf Auto: dann nimmt der Server die des Originals.
   */
  coverOf(song: Song): void {
    const lyrics = song.result_meta?.lyrics || song.lyrics || "";
    this.lyrics.load(lyrics);
    const lang = song.result_meta?.vocal_language || song.params.vocal_language;
    if (lang && [...this.f.vocal_language.options].some((o) => o.value === lang)) this.f.vocal_language.value = lang;
    const name = song.title || song.caption.slice(0, 40);
    this.useCoverEngine();
    this.coverSource.set({ song_id: song.id, name, duration: song.result_meta?.duration || song.params.duration || 0 });
    this.trackPicker.setMode("cover");
    this.f.title.value = this.deps.t("cover_title", name);
    this.sliders.bpm.value = this.sliders.bpm.min;
    setSelect(this.f.keyscale, "");
    setSelect(this.f.timesignature, "");
    scrollToTop();
  }

  /**
   * Datei aus „Song als Vorlage“ als Original. Aus der Analyse (falls da) Tempo, Tonart, Takt und die gesungenen
   * Lyrics: das Cover singt den Text nach. Prompt und Stil bleiben für den neuen Stil.
   */
  async coverFile(file: File, r: AnalyzeResult | null): Promise<boolean> {
    this.useCoverEngine();
    this.trackPicker.setMode("cover");
    const source = await this.coverSource.upload(file);
    if (!source) return false;
    const instrumental = this.lyrics.instrumental;
    this.f.title.value = this.deps.t("cover_title", source.name);
    if (r) {
      this.sliders.bpm.value = r.bpm || this.sliders.bpm.min;
      setSelect(this.f.keyscale, r.keyscale, true);
      setSelect(this.f.timesignature, String(r.timesignature || ""));
    }
    // Text: zuerst die Spracherkennung, sie hört genauer als die Analyse des Musikmodells; ohne sie die Analyse
    this.lyrics.setAutomatic();
    if (await this.coverLyrics.detect()) return true;
    if (r && hasVocals(r.lyrics || "")) this.lyrics.setOwn(r.lyrics);
    else if (r || instrumental) this.lyrics.setInstrumental();
    return true;
  }

  /** Ergebnis der Song-Analyse als Vorschlag übernehmen. */
  applyAnalysis(r: AnalyzeResult): void {
    this.lastAnalysis = r;
    this.similarButton.hidden = false;
    this.remember();
    this.f.prompt.value = r.caption || "";
    this.f.style.value = "";
    this.applyAnalysisMusic(r);
    scrollToTop();
  }

  /** „Ähnlich, aber anders“: Tempo, Tonart, Länge und Beschreibung der letzten Analyse, dazu ein neu gewürfelter Stil. */
  similar(): void {
    const r = this.lastAnalysis;
    if (!r) return;
    this.remember();
    if (!this.locked.has("prompt")) this.f.prompt.value = r.caption || "";
    this.applyAnalysisMusic(r);
    if (!this.locked.has("style")) this.f.style.value = randomStyle(!this.lyrics.instrumental, this.dice);
    this.syncStyle();
    restartAnimation(this.similarButton, "roll");
  }

  /** Alles aus der Analyse außer Prompt und Stil. */
  private applyAnalysisMusic(r: AnalyzeResult): void {
    this.syncStyle();
    this.blocks.sync();
    this.f.title.value = randomTitle();
    if (hasVocals(r.lyrics || "")) {
      // Nicht den transkribierten Text übernehmen, sondern wie beim Lyrics-Würfel das Modell selbst schreiben lassen
      this.lyrics.setAutomatic();
      const lang = (r.vocal_language || "").toLowerCase();
      if ([...this.f.vocal_language.options].some((o) => o.value === lang)) this.f.vocal_language.value = lang;
    } else {
      this.lyrics.setInstrumental();
    }
    if (r.bpm) this.sliders.bpm.value = r.bpm;
    if (r.duration) {
      const d = this.sliders.duration;
      d.value = Math.min(d.max, Math.max(d.min, Math.round(r.duration / 5) * 5));
    }
    setSelect(this.f.keyscale, r.keyscale, true);
    setSelect(this.f.timesignature, String(r.timesignature || ""));
  }

  /** Sprache der Lyrics, wenn das Formular sie kennt */
  private setLanguage(language: string): void {
    if ([...this.f.vocal_language.options].some((o) => o.value === language)) this.f.vocal_language.value = language;
  }

  /** Kann die Engine covern? ACE-Step immer, YuE2 mit den Modellen für die Partitur, LeVo 2 nicht. */
  private covers(engine: MusicEngineId): boolean {
    return engine === "ace" || (engine === "yue2" && this.yue2Cover);
  }

  /** Cover: die gewählte Engine, wenn sie covert, sonst ACE-Step */
  private useCoverEngine(): void {
    if (!this.covers(this.engine.current)) this.engine.set("ace");
  }

  /**
   * YuE2 und LeVo 2: ganze Songs (YuE2 auch Cover), ohne die Felder, die nur ACE-Step nutzt. Bei einem Cover mit YuE2
   * bleibt das Tempo: es geht in die Partitur der Vorlage.
   */
  private engineChanged(engine: MusicEngineId): void {
    const mode = this.trackPicker.current;
    if (engine !== "ace" && (mode === "tracks" || (mode === "cover" && !this.covers(engine)))) this.trackPicker.setMode("full");
    else this.updateFields();
  }

  /** Cover: Länge kommt vom Original */
  private modeChanged(mode: GenerationMode): void {
    this.coverSource.setMode(mode);
    byId("lengthBox").hidden = mode === "cover";
    this.updateFields();
  }

  /** Felder und Erzeugungsarten passend zu Engine und Erzeugung zeigen */
  private updateFields(): void {
    // Vor dem Aufbau der Engine-Auswahl (die Spurauswahl meldet sich schon im Konstruktor)
    const engine = this.engine?.current ?? "ace";
    const other = engine !== "ace";
    const cover = this.trackPicker?.current === "cover";
    byId("genModeBox").hidden = other && !this.covers(engine);
    document.querySelector<HTMLElement>('[data-genmode="tracks"]')!.hidden = other;
    for (const id of ACE_ONLY_FIELDS) byId(id).hidden = other && !(id === "bpmBox" && cover) && !((engine === "stable" || engine === "minimax") && PROMPT_FIELDS.includes(id));
    byId("loraBox").hidden = other || this.trackPicker?.current === "tracks";   // Spuren rechnet ein anderes Modell
    this.lyrics?.setVocalsAvailable(engine !== "stable" || this.stemsAvailable);   // zu Stable Audio singt das Spuren-Modell von ACE-Step
    byId("coverEngineHint").hidden = engine !== "yue2" || !cover;
  }

  private read(): GenerateRequest {
    const instrumental = this.lyrics.instrumental;
    const seed = this.f.seed.value.trim();
    const bpm = this.sliders.bpm;
    return {
      folder_id: this.deps.targetFolder(),
      title: this.f.title.value,
      prompt: this.f.prompt.value,
      style: this.f.style.value,
      lyrics: this.lyrics.text,
      instrumental,
      keep_caption: this.f.keep_caption.checked,
      duration: this.sliders.duration.value,
      bpm: bpm.value <= bpm.min ? 0 : bpm.value,
      keyscale: this.f.keyscale.value,
      timesignature: this.f.timesignature.value,
      vocal_language: instrumental ? "" : this.f.vocal_language.value || DEFAULTS.language,
      seed: seed === "" ? -1 : Number(seed),
      variants: this.sliders.variants.value,
      inference_steps: this.sliders.steps.value,
      lm_temperature: this.sliders.temperature.value,
      engine: this.engine.current,
      ...this.trackPicker.request,
      ...this.coverSource.request(),
      ...this.sampling.value,
      ...(byId("loraBox").hidden ? {} : this.lora.value),
    };
  }

  private updateButton(): void {
    const n = this.sliders.variants.value;
    this.button.textContent = n > 1 ? this.deps.t("generate_n", n) : this.deps.t("generate");
  }

  private bindDice(): void {
    const roll = (buttonId: string, field: HTMLInputElement | HTMLTextAreaElement, generate: () => string, after?: () => void) =>
      byId(buttonId).addEventListener("click", (e) => {
        if (field !== this.f.title) this.remember();
        field.value = generate();
        restartAnimation(e.currentTarget as HTMLElement, "roll");
        after?.();
      });
    roll("diceBtn", this.f.prompt, () => randomPrompt(this.dice), () => this.blocks.sync());
    roll("titleDice", this.f.title, () => randomTitle());
    roll("styleDice", this.f.style, () => randomStyle(!this.lyrics.instrumental, this.dice), () => this.syncStyle());
    this.themeSelect.addEventListener("change", () => {
      storage.set(THEME_KEY, this.theme);
      this.blocks.sync();
    });
    this.similarButton.addEventListener("click", () => this.similar());
    byId("randomBtn").addEventListener("click", () => this.random());
    byId("varyBtn").addEventListener("click", () => this.vary());
    this.undoButton.addEventListener("click", () => this.undo());
    this.updateUndo();
    this.form.querySelectorAll<HTMLButtonElement>("button[data-lock]").forEach((button) => {
      const field = button.dataset.lock as LockableField;
      button.setAttribute("aria-pressed", String(this.locked.has(field)));
      button.addEventListener("click", () => {
        if (!this.locked.delete(field)) this.locked.add(field);
        button.setAttribute("aria-pressed", String(this.locked.has(field)));
        storage.setJson(LOCKS_KEY, [...this.locked]);
      });
    });
  }

  private rollBoth(prompt: (text: string) => string, style: (text: string, withVocals: boolean) => string, button: HTMLElement): void {
    if (this.locked.has("prompt") && this.locked.has("style")) return;
    this.remember();
    if (!this.locked.has("prompt")) this.f.prompt.value = prompt(this.f.prompt.value);
    if (!this.locked.has("style")) this.f.style.value = style(this.f.style.value, !this.lyrics.instrumental);
    this.syncStyle();
    this.blocks.sync();
    restartAnimation(button, "roll");
  }

  /** Stand vor dem Würfeln merken; gleiche Stände hintereinander nur einmal. */
  private remember(): void {
    const snap = { prompt: this.f.prompt.value, style: this.f.style.value };
    const last = this.history.at(-1);
    if (last && last.prompt === snap.prompt && last.style === snap.style) return;
    this.history.push(snap);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.updateUndo();
  }

  /** Stil-Karten und Stil-Regler an den Stil-Text anpassen. */
  private syncStyle(): void {
    this.clearMissingDescription(false);
    this.styleChips.sync();
    this.styleAxes.sync();
    this.voice.sync();
  }

  /** Thema und Vorlieben aus den Favoriten für alle Würfel. */
  private get dice(): DiceOptions {
    return { theme: this.theme, prefer: this.deps.preferredTerms() };
  }

  private get theme(): ThemeId {
    return isThemeId(this.themeSelect.value) ? this.themeSelect.value : "all";
  }

  private updateUndo(): void {
    this.undoButton.disabled = this.history.length === 0;
  }

  private hasDescription(): boolean {
    return Boolean(this.f.prompt.value.trim() || this.f.style.value.trim());
  }

  /** Prompt und Stil leer: sichtbar sagen, warum nichts startet, und zum Prompt scrollen (er liegt oft außer Sicht). */
  private showMissingDescription(): void {
    this.hint.textContent = this.deps.t("need_prompt");
    this.hint.hidden = true;
    void this.hint.offsetWidth;   // Wackeln auch beim zweiten Klick
    this.hint.hidden = false;
    for (const field of [this.f.prompt, this.f.style]) field.setAttribute("aria-invalid", "true");
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.f.prompt.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
    this.f.prompt.focus({ preventScroll: true });
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.clearMissingDescription(true), HINT_MS);
  }

  /** Hinweis und Markierung entfernen: immer (force) oder nur, wenn inzwischen Prompt oder Stil Text haben. */
  private clearMissingDescription(force: boolean): void {
    if (this.hint.hidden || (!force && !this.hasDescription())) return;
    clearTimeout(this.hintTimer);
    this.hint.hidden = true;
    for (const field of [this.f.prompt, this.f.style]) field.removeAttribute("aria-invalid");
  }

  private bindSubmit(): void {
    this.form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!this.hasDescription()) {
        this.showMissingDescription();
        return;
      }
      if (this.button.disabled) return;
      if (this.trackPicker.current === "cover" && !this.coverSource.source) {
        void errorDialog(this.deps.t, new Error(this.deps.t("cover_need_source")));
        return;
      }
      this.button.disabled = true;
      try {
        await this.deps.api.generate(this.read());
        this.deps.onQueued();
      } catch (err) {
        void errorDialog(this.deps.t, err);
      }
      setTimeout(() => { this.button.disabled = false; }, 600);
    });
    // Hinweis weg, sobald Prompt oder Stil Text haben: Tippen, Würfel, Bausteine, Stil-Karten
    const recheck = () => setTimeout(() => this.clearMissingDescription(false));
    this.form.addEventListener("input", recheck);
    this.form.addEventListener("click", recheck);
    // Enter in einem Eingabefeld soll nicht versehentlich generieren
    this.form.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault();
    });
  }
}
