// Vertrag zwischen Frontend und Backend: Form aller JSON-Daten der HTTP-API.
// Nur Typen (keine Laufzeit-Werte), damit beide Seiten sie ohne Build einbinden können.

export type SongStatus = "queued" | "running" | "done" | "error" | "cancelled";

/** Diffusions-Verfahren des Klangmodells (acestep.cpp src/solvers) */
export const SOLVERS = ["euler", "sde", "dpm3m", "stork4"] as const;
export type Solver = (typeof SOLVERS)[number];

/**
 * Feineinstellungen der Erzeugung (Erweitert › Sampling). Ein fehlendes Feld heißt Vorgabe des Modellservers
 * (SAMPLING_DEFAULTS); gespeichert werden nur abweichende Werte.
 */
export interface Sampling {
  /** Classifier-Free Guidance des Sprachmodells beim Planen der Audio-Codes (1 = aus) */
  lm_cfg_scale?: number;
  /** Nucleus-Sampling des Sprachmodells (1 = aus) */
  lm_top_p?: number;
  /** Top-K des Sprachmodells (0 = aus) */
  lm_top_k?: number;
  /** Was das Sprachmodell vermeiden soll (Gegenbeschreibung für CFG) */
  lm_negative_prompt?: string;
  solver?: Solver;
}

export const SAMPLING_DEFAULTS: Required<Sampling> = { lm_cfg_scale: 2.0, lm_top_p: 0.9, lm_top_k: 0, lm_negative_prompt: "", solver: "euler" };

/** LoRA für das Klangmodell; ohne `adapter` keine. Der Name ist der des Modellservers (Datei oder Ordner in models/adapters). */
export interface LoraChoice {
  adapter?: string;
  /** Stärke, negativ = Gegenrichtung (manche LoRAs sind Regler mit zwei Seiten) */
  adapter_scale?: number;
}

export const MAX_LORA_SCALE = 2;

export interface LoraInfo {
  id: string;
  name: string;
  /** Eigene Datei des Nutzers (nicht aus dem Katalog) */
  own: boolean;
  installed: boolean;
  mb: number;
  /** Empfohlene Stärke */
  scale: number;
  /** Klangmodell, für das sie trainiert ist (damit rechnet der Song dann); null = nicht erkennbar */
  model: DitModel | null;
  /** Dieses Klangmodell ist installiert */
  model_installed: boolean;
  /** acestep.cpp kann das Format laden (LoRA, LoKr) */
  supported: boolean;
  /** Liegt bereit, aber der laufende Modellserver kennt sie noch nicht (nur lokale Installation) */
  needs_restart: boolean;
  author?: string;
  license?: string;
  page?: string;
}

/** GET /api/loras */
export interface LoraList {
  /** Ordner für eigene Dateien */
  dir: string;
  loras: LoraInfo[];
  loading: { id: string; done_mb: number } | null;
  error: { id: string; message: string } | null;
}

/**
 * Engine eines Songs: ACE-Step 1.5 (acestep.cpp, alle Funktionen), YuE2 (yue2.cpp, nur ganze Songs; schreibt erst
 * eine Partitur und singt sie dann, Tempo, Tonart und Takt wählt es selbst), LeVo 2 (LeVo2.cpp, nur ganze Songs,
 * warmer Band-Klang, sehr langsam; Lizenz nur für Forschung und privat, darum nur über den Installer) oder Stable Audio 3
 * Medium ("stable", audio.cpp, sehr schnell, nur Instrumentals; bei Songs mit Gesang singt ACE-Step über die Band; nur
 * über den Installer) oder MiniMax-Music3 ("minimax", audio.cpp, nur ganze Songs, sehr langsam; nur über den Installer).
 */
export const MUSIC_ENGINES = ["ace", "yue2", "levo2", "stable", "minimax"] as const;
export type MusicEngineId = (typeof MUSIC_ENGINES)[number];

/** Parameter, mit denen ein Song erzeugt wurde (so an den Modellserver geschickt). */
export interface SongParams extends Sampling, LoraChoice {
  prompt?: string;
  style?: string;
  caption: string;
  lyrics: string;
  duration: number;
  bpm: number;
  keyscale: string;
  timesignature: string;
  vocal_language: string;
  seed: number;
  inference_steps: number;
  lm_temperature?: number | null;
  use_cot_caption?: boolean;
  /** "tracks" = Spur für Spur (nur noch in alten Songs); "replace" / "accompany" = hochgeladene Datei (newfeatures.md C) */
  mode?: GenerationMode;
  /** Bei mode "tracks" / "replace" / "accompany": die neuen Spuren, in Reihenfolge "Rhythmus zuerst" */
  tracks?: StemTrack[];
  /** Bei mode "replace": herausgelöste Spuren, die bleiben */
  keepers?: StemTrack[];
  /** Bei replace/accompany: Dateiname der hochgeladenen Vorlage */
  source?: string;
  /** Bei mode "repaint": dieser Abschnitt (Sekunden) von Song song_id wird neu erzeugt, der Rest bleibt */
  repaint?: RepaintRegion;
  /** Bei mode "cover": diese Vorlage im neuen Stil */
  cover?: CoverSettings;
  /** Engine; fehlt = ACE-Step (alle Songs vor YuE2) */
  engine?: MusicEngineId;
}

export type GenerationMode = "full" | "tracks" | "replace" | "accompany" | "repaint" | "cover";

/** Audio als Vorlage: ein Song der Bibliothek oder eine hochgeladene Datei (POST /api/uploads). */
export interface AudioRef {
  song_id?: string;
  upload?: string;
  /** Titel bzw. Dateiname, für die Anzeige */
  name: string;
  /** Sekunden (0 = unbekannt) */
  duration: number;
}

/** Cover: Stufe 1 = frei nachgespielt … COVER_LEVELS = nah am Original */
export interface CoverSettings {
  source: AudioRef;
  closeness: number;
}

export const COVER_LEVELS = 5;
/** Vorgabe der Nähe zum Original */
export const DEFAULT_COVER_CLOSENESS = 2;

export interface RepaintRegion {
  song_id: string;
  start: number;
  end: number;
}

/** POST /api/songs/:id/repaint: Abschnitt start–end neu erzeugen, als neue Version(en) in der Gruppe des Songs. */
export interface RepaintRequest {
  start: number;
  end: number;
  /** Beschreibung; fehlt = die des Songs */
  caption?: string;
  /** Lyrics des ganzen Songs; fehlt = die des Songs */
  lyrics?: string;
  /** Anzahl Versionen mit verschiedenen Seeds (1–3) */
  count?: number;
}

/** Kürzester Abschnitt, den Repaint neu erzeugt (Sekunden) */
export const MIN_REPAINT_SECONDS = 2;
export type StemIntent = "replace" | "accompany";

/** Vom Modell ergänzte Werte. */
export interface SongResultMeta {
  bpm?: number | null;
  duration?: number | null;
  keyscale?: string | null;
  timesignature?: string | null;
  vocal_language?: string | null;
  lyrics?: string | null;
  caption?: string | null;
  /** YuE2: Partitur (ABC-Notation), die das Modell vor dem Singen geschrieben hat */
  abc?: string | null;
}

export interface Song {
  id: string;
  group_id: string;
  created_at: string;
  finished_at: string | null;
  status: SongStatus;
  message: string | null;
  title: string | null;
  caption: string;
  lyrics: string | null;
  seed: number;
  params: SongParams;
  result_meta: SongResultMeta | null;
  engine: string | null;
  file: string | null;
  favorite: boolean;
  folder_id: string | null;
  /** Ausgeblendet (Fehlversuch); erscheint nur, wenn die Bibliothek Ausgeblendete zeigt */
  hidden: boolean;
  /** Beginn der Rechenzeit (ältere Songs: null) */
  started_at: string | null;
  /** Anzahl fertiger Einzelspuren (herausgelöst, ersetzt …) */
  stems: number;
  /** Wartende oder laufende Einzelspuren (z. B. Herauslösen auf einem fertigen Song) */
  stems_pending: number;
  /** Versionen desselben Prompts heißen A, B, C … ("" bei Einzelstücken). */
  letter: string;
  url: string | null;
  /** Hochgeladene Vorlage (Ersetzen/Begleiten), sonst null */
  source_url: string | null;
}

export interface GenerateRequest extends Sampling, LoraChoice {
  prompt?: string;
  style?: string;
  caption?: string;
  lyrics?: string;
  instrumental?: boolean;
  keep_caption?: boolean;
  title?: string;
  duration?: number;
  bpm?: number;
  keyscale?: string;
  timesignature?: string;
  vocal_language?: string;
  seed?: number;
  variants?: number;
  inference_steps?: number;
  lm_temperature?: number | null;
  mode?: "full" | "cover";
  /** Bei mode "cover" */
  cover?: CoverSettings;
  /** Fehlt = ACE-Step; "stable", "minimax", YuE2 und LeVo 2 nur mit mode "full", "stable" mit Gesang braucht das Spuren-Modell (siehe SettingsView.yue2_available, levo2_available) */
  engine?: MusicEngineId;
  group_id?: string | null;
  folder_id?: string | null;
}

/** Antwort von POST /api/lyrics/recognize; leer, wenn niemand (verständlich) singt */
export interface RecognizedLyrics {
  lyrics: string;
  /** Sprachcode wie "en" */
  language: string;
}

export interface GenerateResponse {
  group_id: string;
  ids: string[];
}

export interface SongPatch {
  favorite?: boolean;
  hidden?: boolean;
  title?: string;
  /** null/"" = unsortiert. Nur ausgewertet, wenn mitgeschickt. */
  folder_id?: string | null;
}

/** Einstellungen einer Vorlage: alles außer Idee (Prompt), Titel, Lyrics und Seed. */
export interface PresetValues extends Sampling, LoraChoice {
  style: string;
  /** Gesang: "instrumental" oder "song" (Lyrics schreibt dann das Modell, sofern keine eigenen da sind) */
  vocals: "instrumental" | "song";
  vocal_language: string;
  duration: number;
  /** 0 = Auto */
  bpm: number;
  keyscale: string;
  timesignature: string;
  inference_steps: number;
  lm_temperature: number;
  variants: number;
  /** Würfel-Thema ("all", "film" …) */
  theme: string;
}

export interface Preset {
  name: string;
  values: PresetValues;
}

/** Spurnamen, die ACE-Step für Einzelspuren kennt (lego, extract, complete), in der Reihenfolge "Rhythmus zuerst". */
export const STEM_TRACKS = [
  "drums", "percussion", "bass", "guitar", "keyboard", "synth", "strings", "brass", "woodwinds", "fx", "vocals", "backing_vocals",
] as const;
/**
 * Restspur von Demucs: alles, was nicht Drums, Bass, Gesang (bzw. Gitarre, Klavier) ist. ACE-Step kennt sie nicht,
 * daher steht sie nicht in STEM_TRACKS (keine neue Version).
 */
export const OTHER_TRACK = "other";
export type StemTrack = (typeof STEM_TRACKS)[number] | typeof OTHER_TRACK;

/**
 * Stem Separation: Demucs (eigenes Trennmodell, demucs.cpp) oder ACE-Step (extract je Spur).
 * demucs_ft = htdemucs_ft, vier nachtrainierte Modelle, beste Qualität; demucs_6s = htdemucs_6s mit Gitarre und Klavier.
 */
export const SEPARATORS = ["demucs_ft", "demucs_6s", "ace"] as const;
export type Separator = (typeof SEPARATORS)[number];
export type DemucsModel = Exclude<Separator, "ace">;

/** Spuren der Demucs-Modelle in der Reihenfolge des Mixers (Klavier landet auf "keyboard") */
export const DEMUCS_TRACKS: Record<DemucsModel, readonly StemTrack[]> = {
  demucs_ft: ["drums", "bass", "vocals", "other"],
  demucs_6s: ["drums", "bass", "guitar", "keyboard", "vocals", "other"],
};

/** POST /api/songs/:id/stems: ACE-Step mit gewählten Spuren, oder ein Demucs-Modell (seine Spuren stehen fest). */
export type ExtractRequest = { separator: "ace"; tracks: StemTrack[] } | { separator: DemucsModel };

/** Spuren, die der Text nahelegt (Stil/Beschreibung), für die Vorauswahl beim Herauslösen. */
const TRACK_HINTS: readonly [RegExp, StemTrack][] = [
  [/backing\s*vocal|harmony|harmon|chor(?:us)?|choir/i, "backing_vocals"],
  [/vocal|gesang|sing(?:er|ing)?|voice|stimme/i, "vocals"],
  [/drum|schlagzeug|\bbeat\b|kit/i, "drums"],
  [/percussion|shaker|conga|bongo|tambour/i, "percussion"],
  [/\bbass\b/i, "bass"],
  [/guitar|gitarre/i, "guitar"],
  [/piano|keyboard|\bkeys\b|klav/i, "keyboard"],
  [/synth/i, "synth"],
  [/string|streich|violin|cello|orchestra/i, "strings"],
  [/brass|trumpet|horn|posaune|trombone|bläser/i, "brass"],
  [/woodwind|sax|flute|clarinet|holzbl/i, "woodwinds"],
  [/\bfx\b|effect|effekt/i, "fx"],
];

export function tracksFromText(text: string): StemTrack[] {
  return TRACK_HINTS.filter(([re]) => re.test(text)).map(([, track]) => track);
}

/** Stem Separation: Anzahl statt einzelner Spurennamen. */
export const EXTRACT_COUNTS = [2, 4, 6] as const;
export type ExtractCount = (typeof EXTRACT_COUNTS)[number];

const EXTRACT_VOCAL: Record<ExtractCount, readonly StemTrack[]> = {
  2: ["drums", "vocals"],
  4: ["drums", "bass", "guitar", "vocals"],
  6: ["drums", "bass", "guitar", "keyboard", "vocals", "backing_vocals"],
};

const EXTRACT_INSTRUMENTAL: Record<ExtractCount, readonly StemTrack[]> = {
  2: ["drums", "bass"],
  4: ["drums", "bass", "guitar", "keyboard"],
  6: ["drums", "percussion", "bass", "guitar", "keyboard", "synth"],
};

/** Feste Spur-Sets für 2 / 4 / 6 Stems (ohne manuelle Spurwahl). */
export function extractPreset(count: ExtractCount, instrumental: boolean): StemTrack[] {
  return [...(instrumental ? EXTRACT_INSTRUMENTAL : EXTRACT_VOCAL)[count]];
}
/**
 * generated = erzeugt (Stable Audio mit Gesang; früher Spur für Spur), extracted = aus dem Song herausgelöst, replacement / accompaniment = zu einer
 * hochgeladenen Datei, version = im Mixer neu erzeugte Version einer vorhandenen Spur (die alte bleibt erhalten)
 */
export type StemKind = "generated" | "extracted" | "replacement" | "accompaniment" | "version";
export type StemStatus = "queued" | "running" | "done" | "error";
/** Kanal der hochgeladenen Vorlage im Mixer (Schlüssel neben den Spur-IDs in GET /api/songs/:id/mix?gains=…) */
export const SOURCE_CHANNEL = "source";

export interface Stem {
  id: string;
  song_id: string;
  track: StemTrack;
  kind: StemKind;
  status: StemStatus;
  position: number;
  message: string | null;
  url: string | null;
  /** 1 = die ursprüngliche Spur, ab 2 die neu erzeugten Versionen derselben Spur */
  version: number;
  /** Diese Version ist im Mix, im Mixer und im ZIP zu hören (je Spur genau eine) */
  active: boolean;
  /** Wünsche, mit denen eine Version erzeugt wurde (nur kind "version") */
  recipe: StemRecipe | null;
}

/** Wünsche für eine neue Version einer Spur (Mixer › Neue Version), siehe shared/track-variation.ts */
export interface VersionRecipe {
  /** Regler −2…+2 je Achse; fehlende Achsen stehen auf 0 */
  axes: Partial<Record<VariationAxis, number>>;
  /** gewählte Schnellwahl-Knöpfe (IDs aus chipsFor) */
  chips: string[];
  /** Freitext, wird wörtlich in die Caption übernommen */
  text: string;
}

export interface StemRecipe extends VersionRecipe {
  /** Caption, die an die Engine ging */
  caption: string;
  /** Seed dieser Version (fehlt bei Versionen, die vor dem Speichern des Seeds entstanden sind) */
  seed?: number;
  /**
   * Neue Band mit ACE-Step: Kennung des Durchgangs. Eine solche Version hört nur den Gesang und die schon fertigen
   * Spuren desselben Durchgangs; die Restspur von Demucs (alte Band) bleibt danach draußen und im Mixer stumm.
   */
  band?: string;
}

export interface NewVersionRequest extends VersionRecipe {
  /** Anzahl Versionen mit verschiedenen Seeds (1–3) */
  count: number;
  /** Seed der ersten Version, weitere zählen hoch; fehlt = zufällig */
  seed?: number;
}

export const VARIATION_AXES = ["intensity", "body", "character", "density", "room"] as const;
export type VariationAxis = (typeof VARIATION_AXES)[number];

/**
 * Je Spur die Version, die zu hören ist: die aktive fertige, sonst die erste fertige. Reihenfolge wie die erste
 * Version jeder Spur; Spuren ohne fertige Version fehlen.
 */
export function activeTakes<T extends { track: string; status: string; active: boolean | number }>(stems: readonly T[]): T[] {
  const byTrack = new Map<string, T>();
  for (const s of stems) {
    if (s.status !== "done") continue;
    const current = byTrack.get(s.track);
    if (!current || (s.active && !current.active)) byTrack.set(s.track, s);
  }
  return [...byTrack.values()];
}

export interface Folder {
  id: string;
  name: string;
  count: number;
}

export interface FolderOverview {
  folders: Folder[];
  all: number;
  none: number;
}

export interface QueueInfo {
  running: { id: string; status: SongStatus; message: string | null; caption: string }[];
  queued: number;
  library: { count: number; bytes: number };
  /** Geschätzte Sekunden, bis ein laufender oder wartender Song fertig ist (fehlt, solange es keine Erfahrungswerte gibt) */
  estimates: Record<string, number>;
  /** Herauslösen auf fertigen Songs (zählen zur Warteschlange, der Song bleibt "done") */
  stem_jobs: number;
  /** ACE-Step rechnet gerade (Song oder Spuren): eine Analyse teilt sich den Modellserver damit und dauert länger */
  ace_busy?: boolean;
}

export type DitModel = "standard" | "xl";

/** Spuren-Modell (lego, extract, complete): "standard" = Base mit 2 Mrd. Parametern, "xl" = XL-Base mit 4 Mrd. */
export type StemModel = "standard" | "xl";

/** Dateiformat der erzeugten Songs. */
export type OutputFormat = "wav16" | "wav24" | "wav32" | "mp3-320" | "mp3-192" | "mp3-128";

/** Apple-Formate zum Herunterladen (Songs, Spuren, Mix): ALAC und AAC 256 kbit/s als .m4a, AIFF. Nur macOS (afconvert). */
export const EXPORT_FORMATS = ["alac", "aac", "aiff"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** Demucs als Core ML (macOS): GPU (schneller) oder CPU (genauer) */
export type DemucsDevice = "gpu" | "cpu";

export interface Settings {
  server_url: string;
  lm_url: string;
  lm_model: string;
  poll_interval: number;
  timeout_minutes: number;
  dit: DitModel;
  stem_model: StemModel;
  output_format: OutputFormat;
  songs_dir: string;
  demucs_device: DemucsDevice;
  /** yue-server (YuE2) */
  yue_url: string;
}

export interface SettingsView extends Settings {
  songs_dir_default: string;
  dit_xl_available: boolean;
  /** Spuren-Modell (Base) liegt im Modellordner: Herauslösen, Ersetzen, neue Spuren möglich */
  stems_available: boolean;
  /** XL-Spuren-Modell liegt im Modellordner (in den Einstellungen wählbar) */
  stems_xl_available: boolean;
  /** Demucs-Modelle samt Programm installiert (Stem Separation) */
  demucs: Record<DemucsModel, boolean>;
  /** Programme von demucs.cpp vorhanden (dann lassen sich die Demucs-Modelle laden) */
  demucs_supported: boolean;
  /** Demucs-Modelle, die als Core ML rechnen (macOS: Programm und Modell da); dann gilt demucs_device */
  demucs_coreml: Record<DemucsModel, boolean>;
  /** Core-ML-Programm vorhanden (macOS): das Core-ML-Modell lässt sich laden */
  demucs_coreml_supported: boolean;
  /** Demucs trennt auch MP3-Songs (der Server dekodiert sie mit mp3-codec bzw. afconvert) */
  demucs_mp3: boolean;
  /** macOS: Herunterladen in Apple-Formaten (EXPORT_FORMATS) und Lesen von ALAC, AIFF, CAF, FLAC beim Hochladen */
  apple_audio: boolean;
  /** Fertige App: XL lässt sich über die Einrichtung nachladen statt über den Installer */
  packaged: boolean;
  /** YuE2-Modelle liegen im Modellordner: die Engine YuE2 ist wählbar */
  yue2_available: boolean;
  /** Dazu Transkriptor und MERT: YuE2 covert auch (Erzeugung: Cover) */
  yue2_cover?: boolean;
  /** yue-server ist gebaut bzw. liegt der App bei (dann lassen sich die YuE2-Modelle laden) */
  yue2_supported: boolean;
  /** LeVo 2 ist eingerichtet (levo-cli, levo-render und Modelle, nur über den Installer): die Engine ist wählbar */
  levo2_available: boolean;
  /** Stable Audio 3 ist eingerichtet (audiocpp_cli mit stable_audio und Modell, nur über den Installer) */
  stable_available?: boolean;
  /** MiniMax-Music3 ist eingerichtet (audiocpp_cli mit minimax_music3 und Modell, nur über den Installer) */
  minimax_available?: boolean;
  /** MIDI-Export eingerichtet (MuScriptor über den Installer): ⋮ › Download › MIDI aus dem Mix, bei Songs mit Spuren auch daraus */
  midi_available?: boolean;
  /** Lyrics eines Originals lassen sich erkennen (Spracherkennung von macOS, nur lokale Installation) */
  speech_available?: boolean;
}

export interface AnalyzeResult {
  caption: string;
  lyrics: string;
  bpm: number;
  keyscale: string;
  timesignature: string;
  vocal_language: string;
  duration: number;
}

/** Synthese-Backend aus dem ace-server-Log (Stem Separation / DiT). */
export type SynthComputeMode = "gpu" | "cpu" | "unknown";
export interface SynthCompute {
  mode: SynthComputeMode;
  /** Rohname z. B. MTL0, CUDA0, CPU */
  device: string;
  /** Kurzlabel z. B. Metal, CUDA, Vulkan, CPU */
  kind: string;
}

export interface HealthInfo {
  ok: boolean;
  error?: string;
  health?: unknown;
  props?: { models?: Record<string, string[]> } & Record<string, unknown>;
  /** CPU oder GPU des Synth-Servers (für Stem Separation) */
  synth_compute?: SynthCompute;
  /** yue-server antwortet (nur, wenn die YuE2-Modelle da sind) */
  yue2?: boolean;
}

export interface UpdateStatus {
  current: string;
  latest: string;
  behind: number;
  ahead: number;
  changes: string[];
  dirty: boolean;
  needs_install: boolean;
  nogit?: boolean;
  /** Fertige App: Update kommt als neue DMG (download_url), nicht per git */
  packaged?: boolean;
  download_url?: string;
}

export type UpdateCheck = ({ ok: true } & UpdateStatus) | { ok: false; error: string };

/** Größe des Sprachmodells (plant Struktur, Tempo, Tonart; größer = bessere Songs, mehr Speicher) */
export type LmSize = "0.6B" | "1.7B" | "4B";

/** Einrichtung der fertigen App: Modelle laden, Grafikchip testen, Modellserver starten. */
export interface SetupStatus {
  /** Läuft als fertige App (MG_PACKAGED) */
  packaged: boolean;
  /** Fertige App, deren Einrichtung fehlt oder unvollständig ist (dann zeigt die Oberfläche die Einrichtung) */
  needed: boolean;
  /** verifying = vorhandene Dateien per Prüfsumme kontrollieren (file, done_mb, total_mb wie beim Download) */
  phase: "idle" | "verifying" | "downloading" | "testing" | "starting" | "done" | "error";
  ram_gb: number;
  free_gb: number;
  recommended_lm: LmSize;
  /** Eingerichtetes Sprachmodell; null = noch keins (oder eine eigene Datei) */
  current_lm: LmSize | null;
  /** Einstellungen › Sprachmodell: SONIQ kann es selbst laden und den Modellserver neu starten (App, Paket, Mac-Projektordner) */
  lm_switchable: boolean;
  lm_options: { size: LmSize; mb: number; present: boolean }[];
  xl: { mb: number; present: boolean };
  /** Spuren-Modell (Base): Herauslösen, Ersetzen, neue Spuren */
  stems: { mb: number; present: boolean };
  /** XL-Spuren-Modell (XL-Base), nur über Einstellungen › Spuren-Modell nachladbar */
  stems_xl: { mb: number; present: boolean };
  /** Demucs-Modelle (htdemucs_ft und htdemucs_6s) für die Stem Separation; supported = Programme sind dabei */
  demucs: { mb: number; present: boolean; supported: boolean };
  /** YuE2 (zweite Engine): Modelle und ob yue-server dabei ist */
  yue2: { mb: number; present: boolean; supported: boolean };
  /** Noch fehlende feste Dateien (VAE, Text-Embedding, Klangmodell) in MB */
  base_mb: number;
  /** Datei, die gerade geladen wird */
  file: string;
  done_mb: number;
  total_mb: number;
  /** Fehlermeldung bei phase "error" */
  error: string;
}

export interface SetupRequest {
  lm: LmSize;
  xl: boolean;
  /** Spuren-Modell mitladen */
  stems?: boolean;
  /** XL-Spuren-Modell mitladen */
  stems_xl?: boolean;
}

export interface ErrorBody {
  detail: string;
}

/** Woraus der MIDI-Export die Noten liest: fertiger Song oder die hörbaren Spuren des Mixers */
export type MidiSource = "mix" | "tracks";
