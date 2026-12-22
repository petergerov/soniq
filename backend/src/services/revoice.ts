// Eine Hälfte eines Songs von ACE-Step neu, die andere bleibt (docs/stems.md). YuE2 und LeVo 2 hören kein Audio,
// ACE-Step (lego) schon: es spielt oder singt im Takt der übrigen Spuren.
// - Neu singen (⋮ › Neu singen mit ACE-Step): neue Gesangsspur auf der eigenen Begleitung, z. B. LeVo-2-Band mit der
//   Stimme von ACE-Step. Ohne Spuren trennt Demucs den Song (htdemucs, sonst htdemucs_6s), dann rechnet der Worker im
//   selben Auftrag die neue Version. Die Originalstimme bleibt als Version 1 im Mixer.
// - Neue Band (⋮ › Neue Band mit ACE-Step): neue Drums, Bass, Gitarre und Keyboard zum eigenen Gesang, z. B. YuE2-Stimme
//   mit ACE-Step-Band. Demucs trennt in 6 Spuren (htdemucs_6s; vorhandene Spuren bleiben), dann je Instrument eine neue
//   Version, Rhythmus zuerst. Jede hört nur den Gesang und die schon fertigen neuen Spuren (StemRecipe.band), damit
//   ACE-Step nicht die alte Band nachspielt; Instrumente, die im Song kaum vorkommen, fallen weg. Die Restspur (alte
//   Band) bleibt im Mixer stumm.
import { OTHER_TRACK, type DemucsModel, type SongResultMeta, type StemTrack } from "../../../shared/api.ts";
import { AppError } from "../domain/errors.ts";
import { newId } from "../domain/ids.ts";
import { VOCAL_TRACKS } from "../domain/stem.ts";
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

  /** Neu singen: neue Gesangsspur von ACE-Step */
  start(songId: string): void {
    const { stems, extract, versions } = this.deps;
    this.check(songId);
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

  /** Neue Band: neue Instrumente von ACE-Step zum Gesang des Songs */
  reband(songId: string): void {
    const { stems, extract, versions } = this.deps;
    this.check(songId);
    if (!this.deps.demucsAvailable("demucs_6s")) throw new AppError("bad_request", "demucs_missing");
    try {
      extract.enqueue(songId, { separator: "demucs_6s" });   // fügt nur fehlende Spuren hinzu (z. B. Gitarre, Keyboard)
    } catch (e) {
      if (!(e instanceof AppError && e.messageKey === "no_new_tracks")) throw e;
    }
    const own = stems.forSong(songId).filter((s) => s.status !== "error" && s.kind !== "version");
    const band = own.map((s) => s.track as StemTrack).filter((t, i, all) => all.indexOf(t) === i && t !== OTHER_TRACK && !VOCAL_TRACKS.includes(t));
    if (!own.some((s) => VOCAL_TRACKS.includes(s.track as StemTrack)) || !band.length) throw new AppError("bad_request", "add_track_no_stems");
    const id = newId();
    for (const track of band) versions.enqueuePending(songId, track, { ...NO_WISHES, band: id });
  }

  /** Spurmodell da, Song fertig und mit gesungenen Lyrics */
  private check(songId: string): void {
    if (!this.deps.stemsAvailable()) throw new AppError("bad_request", "stems_model_missing");
    const song = this.deps.songs.find(songId);
    if (!song) throw new AppError("not_found");
    if (song.status !== "done" || !song.file) throw new AppError("bad_request", "song_not_ready");
    const meta = song.result_meta ? JSON.parse(song.result_meta) as SongResultMeta : null;
    if (!sungLineCount(meta?.lyrics || song.lyrics)) throw new AppError("bad_request", "add_track_no_lyrics");
  }
}
