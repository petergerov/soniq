// Typisierter Zugriff auf die HTTP-API des Backends. Einzige Stelle, die fetch() für /api benutzt.
import type { AnalyzeResult, AudioRef, ErrorBody, ExtractRequest, FolderOverview, GenerateRequest, GenerateResponse, HealthInfo, LmSize, LoraList, MidiSource, NewVersionRequest, Preset, PresetValues, QueueInfo, RecognizedLyrics, RepaintRequest, SetupRequest, SetupStatus, Stem, StemIntent, StemTrack, Settings, SettingsView, Song, SongPatch, UpdateCheck, UpdateStatus } from "../../../shared/api.ts";

export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface SongListQuery {
  search: string;
  favoritesOnly: boolean;
  folder: string;
  /** Ausgeblendete Songs mitliefern */
  showHidden: boolean;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class ApiClient {
  /** Liefert die aktuelle Sprache: Meldungen des Servers kommen in dieser Sprache zurück (Header X-Lang). */
  private readonly lang: () => string;

  constructor(lang: () => string) {
    this.lang = lang;
  }

  generate(req: GenerateRequest): Promise<GenerateResponse> { return this.send("POST", "/api/generate", req); }

  songs(q: SongListQuery): Promise<Song[]> {
    const params = new URLSearchParams({ q: q.search, favorites: String(q.favoritesOnly), folder: q.folder, hidden: String(q.showHidden) });
    return this.send("GET", `/api/songs?${params}`);
  }

  song(id: string): Promise<Song> { return this.send("GET", `/api/songs/${id}`); }
  stems(songId: string): Promise<Stem[]> { return this.send("GET", `/api/songs/${songId}/stems`); }
  extractStems(songId: string, request: ExtractRequest): Promise<Stem[]> {
    return this.send("POST", `/api/songs/${songId}/stems`, request);
  }
  cancelExtract(songId: string): Promise<Stem[]> { return this.send("POST", `/api/songs/${songId}/stems/cancel`); }
  deleteAllStems(songId: string): Promise<Stem[]> { return this.send("DELETE", `/api/songs/${songId}/stems`); }
  deleteStem(stemId: string): Promise<Stem[]> { return this.send("DELETE", `/api/stems/${stemId}`); }
  /** Neue Version(en) einer Spur einreihen; die alte bleibt erhalten. */
  createVersions(stemId: string, request: NewVersionRequest): Promise<Stem[]> { return this.send("POST", `/api/stems/${stemId}/versions`, request); }
  /** Neue Spur für einen Song mit Spuren (Mixer › + Spur); sie hört alle Spuren in ihrer gewählten Version. */
  /** Neu singen: Demucs trennt (falls nötig), ACE-Step singt die Lyrics neu auf der Begleitung */
  revoice(songId: string): Promise<Stem[]> { return this.send("POST", `/api/songs/${songId}/revoice`); }
  /** Neue Band: Demucs trennt in 6 Spuren, ACE-Step spielt die Instrumente neu zum Gesang */
  reband(songId: string): Promise<Stem[]> { return this.send("POST", `/api/songs/${songId}/reband`); }
  addTrack(songId: string, request: NewVersionRequest & { track: StemTrack }): Promise<Stem[]> { return this.send("POST", `/api/songs/${songId}/stems/add`, request); }
  /** Diese Version ihrer Spur hörbar machen (Mixer, Mix-Download, ZIP). */
  activateStem(stemId: string): Promise<Stem[]> { return this.send("PUT", `/api/stems/${stemId}/active`); }
  /** Mix nach Reglerstellung als WAV: Kanal-ID (Spur oder Vorlage) → Lautstärke 0…1, fehlende Kanäle sind stumm. */
  /** Mix der Spuren; `format` = Apple-Format (macOS), sonst WAV */
  async mixdown(songId: string, gains: ReadonlyMap<string, number>, format = ""): Promise<{ blob: Blob; filename: string }> {
    const list = [...gains].map(([id, gain]) => `${id}:${Math.round(gain * 1000) / 1000}`).join(",");
    const query = `gains=${encodeURIComponent(list)}${format ? `&format=${encodeURIComponent(format)}` : ""}`;
    const r = await fetch(`/api/songs/${songId}/mix?${query}`, { headers: { "X-Lang": this.lang() } });
    if (!r.ok) throw await this.error(r);
    const name = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get("content-disposition") ?? "")?.[1];
    return { blob: await r.blob(), filename: name ? decodeURIComponent(name) : "mix.wav" };
  }
  uploadStems(file: File, request: {
    intent: StemIntent; tracks: StemTrack[]; keepers?: StemTrack[]; title?: string; caption: string; lyrics?: string;
    duration?: number; bpm?: number; keyscale?: string; timesignature?: string; vocal_language?: string; seed?: number;
    folder_id?: string | null;
  }): Promise<GenerateResponse> {
    const body = new FormData();
    body.append("audio", file);
    body.append("request", JSON.stringify(request));
    return this.send("POST", "/api/stems/upload", body);
  }
  updateSong(id: string, patch: SongPatch): Promise<Song> { return this.send("PATCH", `/api/songs/${id}`, patch); }
  /** Abschnitt neu erzeugen: neue Version(en) in der Gruppe des Songs */
  repaint(songId: string, request: RepaintRequest): Promise<GenerateResponse> { return this.send("POST", `/api/songs/${songId}/repaint`, request); }
  retrySong(id: string): Promise<Song> { return this.send("POST", `/api/songs/${id}/retry`); }
  deleteSong(id: string): Promise<{ cancelled?: true; deleted?: true }> { return this.send("DELETE", `/api/songs/${id}`); }

  presets(): Promise<Preset[]> { return this.send("GET", "/api/presets"); }
  savePreset(name: string, values: PresetValues): Promise<Preset[]> { return this.send("PUT", `/api/presets/${encodeURIComponent(name)}`, values); }
  deletePreset(name: string): Promise<Preset[]> { return this.send("DELETE", `/api/presets/${encodeURIComponent(name)}`); }

  loras(): Promise<LoraList> { return this.send("GET", "/api/loras"); }
  downloadLora(id: string): Promise<LoraList> { return this.send("POST", `/api/loras/${encodeURIComponent(id)}/download`); }

  setup(): Promise<SetupStatus> { return this.send("GET", "/api/setup"); }
  startSetup(request: SetupRequest): Promise<SetupStatus> { return this.send("POST", "/api/setup", request); }
  switchLm(lm: LmSize): Promise<SetupStatus> { return this.send("POST", "/api/setup/lm", { lm }); }
  addXl(): Promise<SetupStatus> { return this.send("POST", "/api/setup/xl"); }
  addStems(): Promise<SetupStatus> { return this.send("POST", "/api/setup/stems"); }
  addXlStems(): Promise<SetupStatus> { return this.send("POST", "/api/setup/stems-xl"); }
  addDemucs(): Promise<SetupStatus> { return this.send("POST", "/api/setup/demucs"); }
  addYue2(): Promise<SetupStatus> { return this.send("POST", "/api/setup/yue2"); }
  /** Datei, die der Browser nicht dekodiert (ALAC, AIFF … in Chrome), vom Server als WAV lesen lassen */
  async decodeAudio(file: File): Promise<ArrayBuffer> {
    const body = new FormData();
    body.append("audio", file, file.name);
    const r = await fetch("/api/audio/decode", { method: "POST", body, headers: { "X-Lang": this.lang() } });
    if (!r.ok) throw await this.error(r);
    return r.arrayBuffer();
  }
  cancelSetup(): Promise<SetupStatus> { return this.send("POST", "/api/setup/cancel"); }

  folders(): Promise<FolderOverview> { return this.send("GET", "/api/folders"); }
  createFolder(name: string): Promise<{ id: string; name: string }> { return this.send("POST", "/api/folders", { name }); }
  renameFolder(id: string, name: string): Promise<{ id: string; name: string }> { return this.send("PATCH", `/api/folders/${id}`, { name }); }
  deleteFolder(id: string): Promise<{ deleted: true }> { return this.send("DELETE", `/api/folders/${id}`); }
  downloadUrl(folder: string): string { return `/api/download?folder=${encodeURIComponent(folder)}`; }

  queue(): Promise<QueueInfo> { return this.send("GET", "/api/queue"); }
  health(): Promise<HealthInfo> { return this.send("GET", "/api/health"); }
  settings(): Promise<SettingsView> { return this.send("GET", "/api/settings"); }
  saveSettings(values: Partial<Settings>): Promise<Settings> { return this.send("PUT", "/api/settings", values); }
  shutdown(): Promise<{ ok: true; packaged?: boolean }> { return this.send("POST", "/api/shutdown"); }
  checkUpdate(): Promise<UpdateCheck> { return this.send("GET", "/api/update/check"); }
  applyUpdate(): Promise<{ ok: true } & UpdateStatus> { return this.send("POST", "/api/update/apply"); }

  /** Vorlage für Cover oder Klang-Referenz ablegen (WAV oder MP3) */
  uploadAudio(file: File): Promise<AudioRef> {
    const body = new FormData();
    body.append("audio", file);
    return this.send("POST", "/api/uploads", body);
  }

  /** Text eines Originals erkennen (nur mit speech_available) */
  recognizeLyrics(source: AudioRef): Promise<RecognizedLyrics> {
    return this.send("POST", "/api/lyrics/recognize", { source });
  }

  analyze(file: File): Promise<AnalyzeResult> {
    const body = new FormData();
    body.append("audio", file);
    return this.send("POST", "/api/analyze", body);
  }

  /** MIDI aus dem Mix oder den Spuren eines Songs (MuScriptor; dauert beim ersten Mal) */
  async songMidi(id: string, source: MidiSource): Promise<{ blob: Blob; name: string }> {
    const r = await fetch(`/api/songs/${encodeURIComponent(id)}/midi?source=${source}`, { headers: { "X-Lang": this.lang() } });
    if (!r.ok) throw await this.error(r);
    const disposition = r.headers.get("content-disposition") ?? "";
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    return { blob: await r.blob(), name: encoded ? decodeURIComponent(encoded) : "song.mid" };
  }

  /** Antwortet der Server? (ohne Fehlermeldung, z. B. während eines Neustarts) */
  async isReachable(): Promise<boolean> {
    try {
      return (await fetch("/api/queue", { cache: "no-store" })).ok;
    } catch {
      return false;
    }
  }

  private async send<T>(method: Method, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { "X-Lang": this.lang() };
    let payload: BodyInit | undefined;
    // Bei FormData setzt der Browser Content-Type samt Boundary selbst
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const r = await fetch(path, { method, headers, body: payload });
    if (!r.ok) throw await this.error(r);
    return (await r.json()) as T;
  }

  private async error(r: Response): Promise<ApiError> {
    const err = (await r.json().catch(() => ({}))) as Partial<ErrorBody>;
    return new ApiError(r.status, typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail) || r.statusText);
  }
}
