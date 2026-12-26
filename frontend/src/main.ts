// Einstieg und Composition Root der Oberfläche: erzeugt alle Bausteine und verbindet sie.
import type { Song } from "../../shared/api.ts";
import "./styles/style.css";
import { ApiClient } from "./core/api-client.ts";
import { setServerDecoder } from "./features/analyze/audio-converter.ts";
import { errorDialog } from "./core/dialogs.ts";
import { byId, enableKeyboardButtons } from "./core/dom.ts";
import { formatDuration } from "./core/format.ts";
import { InfoTips } from "./core/info-tips.ts";
import { Router } from "./core/router.ts";
import { setPackagedApp } from "./core/stems-hint.ts";
import { Dropzone } from "./features/analyze/dropzone.ts";
import { GeneratorForm } from "./features/generator/generator-form.ts";
import { RepaintDialog } from "./features/repaint/repaint-dialog.ts";
import { ReplaceView } from "./features/replace/replace-view.ts";
import { FolderBar } from "./features/library/folder-bar.ts";
import { LibraryHeader } from "./features/library/library-header.ts";
import { LibraryStore } from "./features/library/library-store.ts";
import { PlayedSongs } from "./features/library/played-songs.ts";
import { SongDrag } from "./features/library/song-drag.ts";
import { SongList } from "./features/library/song-list.ts";
import { MixerView } from "./features/mixer/mixer-view.ts";
import { AudioEngine } from "./features/player/audio-engine.ts";
import { AudioPlayer, type PlayOptions } from "./features/player/audio-player.ts";
import { ServerControl } from "./features/settings/server-control.ts";
import { SettingsDialog } from "./features/settings/settings-dialog.ts";
import { UpdatePanel } from "./features/settings/update-panel.ts";
import { SetupDialog } from "./features/setup/setup-dialog.ts";
import { bindKeyboardShortcuts } from "./features/shortcuts/keyboard-shortcuts.ts";
import { HealthIndicator } from "./features/status/health-indicator.ts";
import { Notifier } from "./features/status/notifier.ts";
import { I18n } from "./i18n/i18n.ts";

const i18n = new I18n();
const { t } = i18n;
i18n.apply();
i18n.bindSelect(byId<HTMLSelectElement>("uiLang"));
enableKeyboardButtons();
// ⓘ neben jeder Beschriftung mit Erklärung (nach dem Übersetzen: leere Erklärungen bekommen keinen Knopf)
const infoTips = new InfoTips(t);
infoTips.attach();

const api = new ApiClient(() => i18n.lang);
// Formate, die der Browser nicht dekodiert (ALAC, AIFF, CAF in Chrome), liest beim Hochladen der Server
setServerDecoder((file) => api.decodeAudio(file));
const router = new Router();
const store = new LibraryStore(api);
const played = new PlayedSongs();
const drag = new SongDrag();

// Generator
const form = new GeneratorForm({
  api, t, targetFolder: () => store.targetFolder, onQueued: () => void store.refresh(), preferredTerms: () => store.favoriteTerms,
});
new Dropzone({
  api, t, onAnalysis: (result) => form.applyAnalysis(result), onCover: (file, analysis) => form.coverFile(file, analysis),
  aceBusy: () => store.aceBusy, refreshQueue: () => store.refresh(),
});
const replace = new ReplaceView({
  api, t, targetFolder: () => store.targetFolder, onQueued: () => { void store.refresh(); router.go("library"); },
  demucs: () => store.demucs,
});
void api.settings().then((s) => {
  setPackagedApp(s.packaged);
  store.stemsAvailable = s.stems_available;
  store.demucs = s.demucs;
  store.demucsMp3 = s.demucs_mp3;
  store.appleAudio = s.apple_audio;
  store.midiAvailable = s.midi_available ?? false;
  replace.setAvailable(s.stems_available);
}, () => {});

// Bibliothek + Player
const header = new LibraryHeader(store, i18n);
const folderBar = new FolderBar(store, drag, t);
// Player und Liste kennen sich gegenseitig: der Player meldet Zustandswechsel, die Liste zeigt sie an
let songList: SongList;
const playSong = (song: Song, options?: PlayOptions) => {
  if (played.mark(song.id)) songList.render();
  player.play(song, options).catch((e: Error) => errorDialog(t, e));
};
// Eine Wiedergabe für Player und Mixer: der Wechsel zwischen beiden blendet an derselben Stelle über
const engine = new AudioEngine();
const player = new AudioPlayer({
  t, engine,
  onStateChange: () => songList.render(),
  // Versionen desselben Prompts in der aktuellen Ansicht, in Buchstabenfolge
  versionsOf: (song) => store.songs.filter((s) => s.group_id === song.group_id && s.status === "done" && s.url)
    .sort((a, b) => a.letter.localeCompare(b.letter)),
  onVersionPick: (song) => playSong(song, { keepPosition: true }),
});
const mixer = new MixerView({
  api, t, engine, findSong: (id) => store.find(id), back: () => router.go("library"),
  stemsAvailable: () => store.stemsAvailable, appleAudio: () => store.appleAudio,
});
const repaint = new RepaintDialog({
  api, t, engine, playFrom: (song, at) => playSong(song, { at }), onQueued: () => void store.refresh(),
});
songList = new SongList({
  store, played, playback: player, drag, t, play: playSong, // Übernehmen und Kreuzen füllen das Formular: dafür auf die Seite „Erzeugen“ wechseln
  reuse: (song) => { form.fill(song); router.go("generate"); },
  cross: (a, b) => { form.cross(a, b); router.go("generate"); },
  extractStems: (songId, request) => api.extractStems(songId, request),
  cancelExtract: (songId) => api.cancelExtract(songId),
  deleteAllStems: (songId) => api.deleteAllStems(songId),
  openMixer: (song) => router.go("mixer", song.id),
  revoice: (songId) => api.revoice(songId),
  reband: (songId) => api.reband(songId),
  midi: (songId, source) => api.songMidi(songId, source),
  repaint: (song) => repaint.open(song),
  cover: (song) => { form.coverOf(song); router.go("generate"); },
});
router.onChange((state) => {
  if (state.route === "mixer" && state.songId) void mixer.open(state.songId).catch((e: Error) => errorDialog(t, e));
  else void leaveMixer().catch((e: Error) => errorDialog(t, e));
});

/**
 * Mixer verlassen: Lief er (oder zeigt der Player ohnehin diesen Song), spielt der Player den Song an derselben
 * Stelle weiter; die Spuren klingen, bis er geladen ist. Sonst kehrt der Player zu seinem eigenen Song zurück.
 */
async function leaveMixer(): Promise<void> {
  const songId = mixer.close();
  if (!songId || engine.sceneKey !== `mixer:${songId}`) return;
  if (engine.playing || player.currentId === songId) {
    const song = store.find(songId) ?? await api.song(songId);
    if (song.url) return player.takeOver(song);
  }
  engine.clear();
  await player.restore();
}
if (router.current === "mixer" && router.songId) void mixer.open(router.songId).catch((e: Error) => errorDialog(t, e));
bindKeyboardShortcuts({
  form, playback: player, songs: () => store.songs, play: playSong, nextVersion: () => player.nextVersion(),
  formVisible: () => router.current === "generate",
});
// Laufende und wartende Songs als Zahl am Reiter „Bibliothek“; Meldung, wenn einer fertig ist
const libBadge = byId("libBadge");
const notifier = new Notifier(api, t, () => router.go("library"));
store.onChange(() => {
  notifier.observe(store.runningIds);
  libBadge.hidden = store.activeCount === 0;
  libBadge.textContent = String(store.activeCount);
  const last = Math.max(0, ...Object.values(store.estimates));
  libBadge.title = last ? t("eta_all", formatDuration(last)) : "";
  player.renderVersions();
  folderBar.refresh();
  songList.refresh();
  header.render();
});

// Einstellungen + Status
const health = new HealthIndicator(api, t, (h) => {
  if (h.synth_compute) {
    store.synthCompute = h.synth_compute;
    songList.refresh();
  }
});
// Fertige App ohne Modelle: Einrichtung zeigen
const setup = new SetupDialog(api, t, () => {
  void health.check();
  refreshStemsAvailable();
});

/** Nach einer Einrichtung (z. B. Spuren-Modell nachgeladen): Spur-Funktionen ohne Neuladen der Seite freigeben. */
function refreshStemsAvailable(): void {
  void api.settings().then((s) => {
    setPackagedApp(s.packaged);
    store.stemsAvailable = s.stems_available;
    store.demucs = s.demucs;
    store.demucsMp3 = s.demucs_mp3;
    store.appleAudio = s.apple_audio;
    store.midiAvailable = s.midi_available ?? false;
    replace.setAvailable(s.stems_available);
    form.setStemsAvailable(s.stems_available);
    form.setEnginesAvailable(s.yue2_available, s.levo2_available, s.yue2_cover ?? false, s.stable_available ?? false, s.minimax_available ?? false);
    songList.render();
  }, () => {});
}
const updates = new UpdatePanel(api, t);
// Fertige App: beim Start still nach einem neuen Release sehen und dann das Zahnrad markieren
void setup.check().then(async (packaged) => {
  if (!packaged || !(await updates.hasNewRelease())) return;
  const gear = byId("btnSettings");
  gear.classList.add("has-update");
  gear.title = t("upd_badge");
});
new SettingsDialog(api, t, () => updates.reset(), () => void health.check(), (lm) => void setup.switchLm(lm), () => void setup.addXl(), () => void setup.addStems(), () => void setup.addXlStems(),
  () => void setup.addDemucs(), () => void setup.addYue2());
new ServerControl(api, t, () => store.stopPolling(), () => void store.refresh());

i18n.onChange(() => {
  infoTips.refreshTexts();
  form.refreshTexts();
  replace.refreshTexts();
  songList.render();
  folderBar.render();
  header.render();
  player.refreshTexts();
  mixer.refreshTexts();
  notifier.render();
  updates.reset();
  void health.check();
  setup.refreshTexts();
});

health.start();
void store.refresh();
