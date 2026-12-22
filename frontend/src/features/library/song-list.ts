// Songliste der Bibliothek: zeichnet die Zeilen und setzt Klicks in Befehle um.
import { extractPreset, type DemucsModel, type ExtractCount, type ExtractRequest, type MidiSource, type Separator, type Song, type Stem, type StemTrack } from "../../../../shared/api.ts";
import { confirmDialog, errorDialog } from "../../core/dialogs.ts";
import { byId, closest, labelIconButtons, PressGuard, setHtml } from "../../core/dom.ts";
import { formatDuration } from "../../core/format.ts";
import type { Translate } from "../../i18n/i18n.ts";
import type { LibraryStore } from "./library-store.ts";
import { MoveMenu } from "./move-menu.ts";
import type { PlayedSongs } from "./played-songs.ts";
import { SongDrag } from "./song-drag.ts";
import { demucsReadable, renderSongRow } from "./song-row.ts";

/** Was die Liste vom Player wissen muss. */
export interface PlaybackState {
  readonly currentId: string | null;
  isPlaying(): boolean;
}

export interface SongListDeps {
  store: LibraryStore;
  played: PlayedSongs;
  playback: PlaybackState;
  drag: SongDrag;
  t: Translate;
  play: (song: Song) => void;
  reuse: (song: Song) => void;
  /** Stil von a, Szene von b ins Formular */
  cross: (a: Song, b: Song) => void;
  extractStems: (songId: string, request: ExtractRequest) => Promise<Stem[]>;
  cancelExtract: (songId: string) => Promise<Stem[]>;
  deleteAllStems: (songId: string) => Promise<Stem[]>;
  /** Abschnitt neu erzeugen (Dialog mit Wellenform) */
  repaint: (song: Song) => void;
  /** Song als Original eines Covers ins Formular */
  cover: (song: Song) => void;
  /** Mixer öffnen (Waveforms, Mute, Solo, Versionen, Downloads) */
  openMixer: (song: Song) => void;
  /** Neu singen mit ACE-Step (Demucs trennt vorher, falls nötig) */
  revoice: (songId: string) => Promise<Stem[]>;
  /** Neue Band mit ACE-Step (Demucs trennt vorher in 6 Spuren) */
  reband: (songId: string) => Promise<Stem[]>;
  /** MIDI aus dem Mix oder den Spuren schreiben lassen (MuScriptor) */
  midi: (songId: string, source: MidiSource) => Promise<{ blob: Blob; name: string }>;
}

const DEFAULT_EXTRACT_COUNT: ExtractCount = 4;

export class SongList {
  private readonly deps: SongListDeps;
  private readonly root = byId("library");
  private readonly press = new PressGuard(this.root);
  private readonly moveMenu = new MoveMenu();
  /** Songs, deren generierte Lyrics gerade aufgeklappt sind */
  private readonly openLyrics = new Set<string>();
  /** Song, dessen Titel gerade bearbeitet wird */
  private editingId: string | null = null;
  /** Kreuzen: zuerst gewählter Song (A) */
  private crossFrom: string | null = null;
  /** Songs mit aufgeklappter Stem Separation */
  private readonly openExtract = new Set<string>();
  /** Gewählte Stem-Anzahl zum Herauslösen mit ACE-Step, je Song */
  private readonly extractCounts = new Map<string, ExtractCount>();
  /** Gewähltes Trennverfahren, je Song */
  private readonly extractSeparators = new Map<string, Separator>();
  /** Song-ID mit offenem ⋮-Menü */
  private menuOpenId: string | null = null;
  /** Untermenü Download im offenen ⋮-Menü aufgeklappt */
  private downloadOpen = false;
  /** Songs, deren MIDI gerade geschrieben wird: Beginn (ms) */
  private readonly midiBusy = new Map<string, number>();
  /** Takt der Zeitanzeige, solange ein MIDI geschrieben wird */
  private midiTimer: number | undefined;

  constructor(deps: SongListDeps) {
    this.deps = deps;
    this.bindEvents();
  }

  /** Neu zeichnen, außer beim Umbenennen (Feld verlöre den Fokus) oder Ziehen. */
  refresh(): void {
    if (!this.editingId && !this.deps.drag.active) this.render();
  }

  render(): void {
    // Während eines Klicks nicht: sonst verschwindet der Knopf unter dem Zeiger (nachholen, außer beim Ziehen)
    if (this.press.defer(() => { if (!this.deps.drag.active) this.render(); })) return;
    const { store, t, played, playback } = this.deps;
    const songs = store.songs;
    if (!songs.length) {
      setHtml(this.root, `<div class="empty">${t("empty")}</div>`);
      return;
    }
    const html = songs.map((s, i) => renderSongRow(s, {
      t,
      isCurrent: s.id === playback.currentId,
      isPlaying: s.id === playback.currentId && playback.isPlaying(),
      wasPlayed: played.has(s.id),
      lyricsOpen: this.openLyrics.has(s.id),
      editing: s.id === this.editingId,
      hasFolders: store.hasFolders,
      startsGroup: i > 0 && songs[i - 1]!.group_id !== s.group_id,
      crossing: !this.crossFrom ? null : s.id === this.crossFrom ? "from" : "pick",
      eta: store.estimates[s.id],
      extractOpen: this.openExtract.has(s.id),
      stemsAvailable: store.stemsAvailable,
      extractCount: this.extractCount(s),
      extractSeparator: this.separatorFor(s),
      demucs: store.demucs,
      demucsMp3: store.demucsMp3,
      appleAudio: store.appleAudio,
      synthCompute: store.synthCompute,
      menuOpen: s.id === this.menuOpenId,
      downloadOpen: s.id === this.menuOpenId && this.downloadOpen,
      midiAvailable: store.midiAvailable,
      midiStatus: this.midiBusy.has(s.id) ? t("midi_busy", formatDuration((Date.now() - this.midiBusy.get(s.id)!) / 1000)) : null,
    })).join("");
    if (setHtml(this.root, html)) labelIconButtons(this.root);
    this.root.classList.toggle("crossing", !!this.crossFrom);
  }

  private closeMenu(): void {
    if (!this.menuOpenId) return;
    this.menuOpenId = null;
    this.downloadOpen = false;
    this.render();
  }

  private async handleAction(action: string, song: Song, button: HTMLElement): Promise<void> {
    const { store, t } = this.deps;
    const fromMenu = !!button.closest(".song-menu");
    if (action === "menu") {
      this.menuOpenId = this.menuOpenId === song.id ? null : song.id;
      this.downloadOpen = false;
      return this.render();
    }
    // Download › klappt die Formate auf, das Menü bleibt offen
    if (action === "dl-sub") {
      this.downloadOpen = !this.downloadOpen;
      return this.render();
    }
    // Menüpunkt gewählt → schließen, dann Aktion
    if (fromMenu && this.menuOpenId) this.menuOpenId = null;
    switch (action) {
      case "play": return this.deps.play(song);
      case "reuse": return this.deps.reuse(song);
      case "cross": return this.cross(song);
      case "rename": return this.startRename(song.id);
      case "move": return this.openMoveMenu(button, song);
      case "lyrics":
        if (!this.openLyrics.delete(song.id)) this.openLyrics.add(song.id);
        return this.render();
      case "extract":
        if (!this.openExtract.delete(song.id)) this.openExtract.add(song.id);
        return this.render();
      case "stems-del-all": {
        const ok = await confirmDialog({
          title: t("stems_del_all"),
          message: t("stems_del_all_q"),
          confirmLabel: t("stems_del_all"),
          cancelLabel: t("cancel"),
          danger: true,
        });
        if (!ok) return;
        await this.deps.deleteAllStems(song.id);
        await this.deps.store.refresh();
        return;
      }
      case "extract-count": {
        const n = Number(button.dataset.count);
        if (n !== 2 && n !== 4 && n !== 6 || song.stems_pending > 0) return;
        this.extractCounts.set(song.id, n);
        return this.render();
      }
      case "extract-sep": {
        const sep = button.dataset.sep as Separator;
        if (song.stems_pending > 0 || !this.separatorUsable(song, sep)) return;
        this.extractSeparators.set(song.id, sep);
        return this.render();
      }
      case "extract-go": {
        const sep = this.separatorFor(song);
        const request: ExtractRequest = sep === "ace" ? { separator: "ace", tracks: this.tracksForExtract(song) } : { separator: sep };
        await this.deps.extractStems(song.id, request);
        await this.deps.store.refresh();
        return;
      }
      case "extract-cancel":
        await this.deps.cancelExtract(song.id);
        await this.deps.store.refresh();
        return;
      case "mixer":
        return this.deps.openMixer(song);
      case "revoice":
      case "reband":
        await (action === "revoice" ? this.deps.revoice(song.id) : this.deps.reband(song.id));
        await this.deps.store.refresh();
        return this.deps.openMixer(song);
      case "repaint":
        return this.deps.repaint(song);
      case "cover":
        return this.deps.cover(song);
      case "download":
        return; // <a href> lädt selbst; Menü ist schon zu
      case "midi":
        return this.exportMidi(song, "tracks");
      case "midi-mix":
        return this.exportMidi(song, "mix");
      case "fav": return store.toggleFavorite(song);
      case "hide": return store.toggleHidden(song);
      case "retry": return store.retry(song.id);
      case "more": return store.generateAnother(song);
      case "del": {
        const active = song.status === "queued" || song.status === "running";
        if (!active && !(await confirmDialog({ title: t("del_q"), confirmLabel: t("del"), cancelLabel: t("cancel"), danger: true }))) return;
        return store.remove(song.id);
      }
    }
  }

  /** MIDI schreiben lassen und herunterladen; die Zeile zeigt solange die Zeit. Fehler zeigt handleAction. */
  private async exportMidi(song: Song, source: MidiSource): Promise<void> {
    if (this.midiBusy.has(song.id)) return;
    this.midiBusy.set(song.id, Date.now());
    this.midiTimer ??= window.setInterval(() => this.refresh(), 1000);
    this.refresh();
    try {
      const { blob, name } = await this.deps.midi(song.id, source);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      this.midiBusy.delete(song.id);
      if (!this.midiBusy.size) {
        window.clearInterval(this.midiTimer);
        this.midiTimer = undefined;
      }
      this.refresh();
    }
  }

  /** Gewähltes Verfahren, sonst das beste verfügbare: Demucs 4 Stems, Demucs 6 Stems, ACE-Step. */
  private separatorFor(song: Song): Separator {
    const chosen = this.extractSeparators.get(song.id);
    if (chosen && this.separatorUsable(song, chosen)) return chosen;
    return (["demucs_ft", "demucs_6s"] as const).find((m) => this.separatorUsable(song, m)) ?? "ace";
  }

  /** Demucs braucht sein Modell und einen lesbaren Song (WAV, MP3 mit Decoder), ACE-Step das Spuren-Modell. */
  private separatorUsable(song: Song, sep: Separator): boolean {
    if (sep === "ace") return this.deps.store.stemsAvailable;
    return this.deps.store.demucs[sep as DemucsModel] && demucsReadable(song.file, this.deps.store.demucsMp3);
  }

  private extractCount(song: Song): ExtractCount {
    return this.extractCounts.get(song.id) ?? DEFAULT_EXTRACT_COUNT;
  }

  /** Herauslösen wird nur ohne fertige Spuren angeboten, das feste Set passt also immer ganz. */
  private tracksForExtract(song: Song): StemTrack[] {
    const instrumental = !song.lyrics || song.lyrics === "[Instrumental]";
    return extractPreset(this.extractCount(song), instrumental);
  }

  /** Erster Klick wählt A, zweiter Klick auf einen anderen Song kreuzt; nochmal A (oder Escape) bricht ab. */
  private cross(song: Song): void {
    const a = this.crossFrom ? this.deps.store.find(this.crossFrom) : undefined;
    this.crossFrom = !a ? song.id : null;
    if (a && a.id !== song.id) this.deps.cross(a, song);
    this.render();
  }

  private startRename(id: string): void {
    this.editingId = id;
    this.render();
    const input = this.root.querySelector<HTMLInputElement>(`.t-edit[data-id="${CSS.escape(id)}"]`);
    input?.focus();
    input?.select();
  }

  private async commitRename(input: HTMLInputElement): Promise<void> {
    const id = input.dataset.id!;
    if (this.editingId !== id) return;   // per Escape schon abgebrochen
    this.editingId = null;
    await this.deps.store.rename(id, input.value.trim()).catch((e: Error) => errorDialog(this.deps.t, e));
  }

  private openMoveMenu(button: HTMLElement, song: Song): void {
    const { store, t } = this.deps;
    const current = song.folder_id || "none";
    const items = [{ id: "none", label: t("f_none") }, ...store.folders.folders.map((f) => ({ id: f.id, label: f.name }))]
      .map((i) => ({ ...i, selected: i.id === current }));
    this.moveMenu.open(button, items, (folder) => void store.move(song.id, folder).catch((e: Error) => errorDialog(this.deps.t, e)));
  }

  private bindEvents(): void {
    const { root } = this;
    root.addEventListener("click", (e) => {
      const button = closest<HTMLElement>(e.target, "[data-a]");
      const id = button?.closest<HTMLElement>(".song")?.dataset.id;
      const song = id ? this.deps.store.find(id) : undefined;
      if (!button || !song) return;
      this.handleAction(button.dataset.a!, song, button).catch((err: Error) => void errorDialog(this.deps.t, err));
    });
    // Text in den Lyrics soll markierbar bleiben, Knöpfe sollen klicken statt ziehen
    root.addEventListener("mousedown", (e) => {
      const row = closest<HTMLElement>(e.target, ".song");
      if (row) row.draggable = this.deps.store.hasFolders && !closest(e.target, ".lyr, .t-edit, button, a");
    });
    root.addEventListener("dragstart", (e) => {
      const row = closest<HTMLElement>(e.target, ".song");
      if (row) this.deps.drag.start(e, row.dataset.id!);
    });
    root.addEventListener("focusout", (e) => {
      const input = closest<HTMLInputElement>(e.target, ".t-edit");
      if (input) void this.commitRename(input);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!this.menuOpenId) return;
      if (closest(e.target, ".song-menu-wrap.open")) return;
      this.closeMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (this.menuOpenId) {
        this.closeMenu();
        return;
      }
      if (!this.crossFrom) return;
      this.crossFrom = null;
      this.render();
    });
    root.addEventListener("keydown", (e) => {
      const input = closest<HTMLInputElement>(e.target, ".t-edit");
      if (!input) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        this.editingId = null;
        this.render();
      }
    });
  }
}
