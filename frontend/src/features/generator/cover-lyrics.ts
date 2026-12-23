// Lyrics beim Cover: warnt, wenn keine da sind (dann erfindet das Modell einen neuen Text), und liest sie auf Wunsch aus
// dem Original (Spracherkennung von macOS, nur in der lokalen Mac-Installation).
import type { AudioRef } from "../../../../shared/api.ts";
import type { ApiClient } from "../../core/api-client.ts";
import { byId } from "../../core/dom.ts";
import type { Translate } from "../../i18n/i18n.ts";
import type { LyricsEditor } from "./lyrics-editor.ts";

export interface CoverLyricsDeps {
  api: ApiClient;
  t: Translate;
  lyrics: LyricsEditor;
  /** Original des Covers; null, wenn gerade kein Cover gewählt ist */
  source: () => AudioRef | null;
  /** Erkannte Sprache */
  onLanguage: (language: string) => void;
}

type State = "" | "busy" | "found" | "none";

export class CoverLyrics {
  private readonly deps: CoverLyricsDeps;
  private readonly box = byId("coverLyrics");
  private readonly text = byId("coverLyricsText");
  private readonly button = byId<HTMLButtonElement>("coverLyricsBtn");
  private available = false;
  private state: State = "";
  /** Zu welchem Original und Text der Zustand gehört; bei einem anderen gilt er nicht mehr */
  private stateKey = "";

  constructor(deps: CoverLyricsDeps) {
    this.deps = deps;
    this.button.addEventListener("click", () => void this.detect());
  }

  setAvailable(available: boolean): void {
    this.available = available;
    this.refresh();
  }

  /** Text des Originals ins Lyrics-Feld übernehmen. true = Text gefunden. */
  async detect(): Promise<boolean> {
    const source = this.deps.source();
    if (!this.available || !source || this.state === "busy") return false;
    const before = this.deps.lyrics.text;
    this.set("busy");
    const found = await this.deps.api.recognizeLyrics(source).catch(() => null);
    // Inzwischen anderes Original oder selbst etwas eingetragen: nichts überschreiben
    if (key(this.deps.source()) !== key(source) || this.deps.lyrics.text !== before) {
      this.set("");
      return false;
    }
    if (found?.lyrics) {
      this.deps.lyrics.setOwn(found.lyrics);
      this.deps.onLanguage(found.language);
    }
    this.set(found?.lyrics ? "found" : "none");
    return !!found?.lyrics;
  }

  refresh(): void {
    const { t, lyrics } = this.deps;
    const source = this.deps.source();
    const instrumental = lyrics.instrumental, empty = !lyrics.text.trim();
    if (this.state !== "busy" && this.stateKey !== this.currentKey()) this.state = "";
    const busy = this.state === "busy";
    const message = busy ? t("cover_lyrics_busy")
      : this.state === "found" ? t("cover_lyrics_found")
        : instrumental || !empty ? ""
          : [this.state === "none" ? t("cover_lyrics_none") : "", t("cover_lyrics_empty")].filter(Boolean).join(" ");
    this.text.textContent = message;
    this.button.hidden = !this.available || instrumental || !empty || busy;
    this.box.hidden = !source || !message;
  }

  private set(state: State): void {
    this.state = state;
    this.stateKey = this.currentKey();
    this.refresh();
  }

  private currentKey(): string {
    return `${key(this.deps.source())}\n${this.deps.lyrics.text}`;
  }
}

function key(ref: AudioRef | null): string {
  return ref ? ref.song_id ?? ref.upload ?? "" : "";
}
