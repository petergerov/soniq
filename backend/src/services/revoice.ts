// Neu singen (⋮ › Neu singen mit ACE-Step): ein Song bekommt eine neue Gesangsspur von ACE-Step auf seiner eigenen
// Begleitung, z. B. die Band von LeVo 2 mit der Stimme von ACE-Step. YuE2 und LeVo 2 hören kein Audio, ACE-Step (lego)
// schon: es singt die Lyrics des Songs im Takt der übrigen Spuren (docs/stems.md).
// Ablauf in einem Klick: ohne Spuren trennt Demucs den Song (htdemucs, sonst htdemucs_6s), dann rechnet der Worker
// im selben Auftrag die neue Version der Gesangsspur. Sie wird hörbar, die Originalstimme bleibt als Version 1 im Mixer.
import { type DemucsModel, type SongResultMeta } from "../../../shared/api.ts";
import { AppError } from "../domain/errors.ts";
import type { SongRepository } from "../infrastructure/song-repository.ts";
import type { StemRepository } from "../infrastructure/stem-repository.ts";
import type { ExtractTracks } from "./extract.ts";
import type { StemVersions } from "./stem-versions.ts";
import { sungLineCount } from "./track-by-track.ts";

export interface RevoiceDeps {
  stems: StemRepository;
  songs: SongRepository;
  extract: Pick<ExtractTracks, "enqueue">;
  versions: Pick<StemVersions, "enqueuePending" | "enqueueTrack">;
  /** ACE-Step-Spurmodell (lego) vorhanden */
  stemsAvailable: () => boolean;
  demucsAvailable: (model: DemucsModel) => boolean;
}

const NO_WISHES = { axes: {}, chips: [], text: "" };

export class Revoice {
  private readonly deps: RevoiceDeps;

  constructor(deps: RevoiceDeps) {
    this.deps = deps;
  }

  start(songId: string): void {
    const { stems, songs, extract, versions } = this.deps;
    if (!this.deps.stemsAvailable()) throw new AppError("bad_request", "stems_model_missing");
    const song = songs.find(songId);
    if (!song) throw new AppError("not_found");
    if (song.status !== "done" || !song.file) throw new AppError("bad_request", "song_not_ready");
    const meta = song.result_meta ? JSON.parse(song.result_meta) as SongResultMeta : null;
    if (!sungLineCount(meta?.lyrics || song.lyrics)) throw new AppError("bad_request", "add_track_no_lyrics");
    const own = stems.forSong(songId).filter((s) => s.status !== "error");
    if (!own.length) {
      const model = (["demucs_ft", "demucs_6s"] as const).find((m) => this.deps.demucsAvailable(m));
      if (!model) throw new AppError("bad_request", "demucs_missing");
      extract.enqueue(songId, { separator: model });
      versions.enqueuePending(songId, "vocals", NO_WISHES);
    } else if (own.some((s) => s.track === "vocals")) {
      versions.enqueuePending(songId, "vocals", NO_WISHES);
    } else {
      versions.enqueueTrack(songId, "vocals", NO_WISHES, 1);
    }
  }
}
