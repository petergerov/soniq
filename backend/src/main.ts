// Einstieg und Composition Root: hier (und nur hier) werden alle Bausteine erzeugt und verbunden.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig, type AppConfig } from "./config/app-config.ts";
import { DIT_MODELS, effectiveStemModel, STEM_MODELS, type MusicEngineFactory } from "./domain/music-engine.ts";
import { HttpServer } from "./http/http-server.ts";
import { registerFolderRoutes } from "./http/routes/folder-routes.ts";
import { registerLoraRoutes } from "./http/routes/lora-routes.ts";
import { registerPresetRoutes } from "./http/routes/preset-routes.ts";
import { registerSetupRoutes } from "./http/routes/setup-routes.ts";
import { registerStemRoutes } from "./http/routes/stem-routes.ts";
import { Revoice } from "./services/revoice.ts";
import { registerSongRoutes } from "./http/routes/song-routes.ts";
import { registerSystemRoutes } from "./http/routes/system-routes.ts";
import { Router } from "./http/router.ts";
import { StaticFiles } from "./http/static-files.ts";
import { AceStepEngine } from "./infrastructure/ace-step-engine.ts";
import { Yue2Engine } from "./infrastructure/yue2-engine.ts";
import { Yue2Install } from "./infrastructure/yue2-install.ts";
import { Levo2Engine } from "./infrastructure/levo2-engine.ts";
import { Levo2Install } from "./infrastructure/levo2-install.ts";
import { MinimaxEngine } from "./infrastructure/minimax-engine.ts";
import { MinimaxInstall } from "./infrastructure/minimax-install.ts";
import { StableAudioEngine } from "./infrastructure/stable-audio-engine.ts";
import { SpeechRecognizer } from "./infrastructure/speech-recognizer.ts";
import { StableAudioInstall } from "./infrastructure/stable-audio-install.ts";
import { Muscriptor } from "./infrastructure/muscriptor.ts";
import { AppleAudio } from "./infrastructure/apple-audio.ts";
import { AudioDecoder } from "./infrastructure/audio-decoder.ts";
import { DemucsSeparator } from "./infrastructure/demucs-separator.ts";
import { Database } from "./infrastructure/database.ts";
import { EngineConf } from "./infrastructure/engine-conf.ts";
import { EngineSupervisor } from "./infrastructure/engine-supervisor.ts";
import { loadCatalog } from "./infrastructure/model-catalog.ts";
import { LoraFiles } from "./infrastructure/lora-files.ts";
import { buildFrontendIfStale } from "./infrastructure/frontend-build.ts";
import { FolderRepository } from "./infrastructure/folder-repository.ts";
import { PresetRepository } from "./infrastructure/preset-repository.ts";
import { Git } from "./infrastructure/git.ts";
import { createKeepAwake } from "./infrastructure/keep-awake.ts";
import { createProcessLauncher } from "./infrastructure/process-launcher.ts";
import { SettingsRepository } from "./infrastructure/settings-repository.ts";
import { SongRepository } from "./infrastructure/song-repository.ts";
import { SongStorage } from "./infrastructure/song-storage.ts";
import { StemRepository } from "./infrastructure/stem-repository.ts";
import { AnalysisService } from "./services/analysis-service.ts";
import { FolderService } from "./services/folder-service.ts";
import { LoraService } from "./services/lora-service.ts";
import { PresetService } from "./services/preset-service.ts";
import { SetupService } from "./services/setup-service.ts";
import { ExtractTracks } from "./services/extract.ts";
import { ReplaceAccompany } from "./services/replace-accompany.ts";
import { StableVocals } from "./services/stable-vocals.ts";
import { StemService } from "./services/stem-service.ts";
import { MidiService } from "./services/midi-service.ts";
import { StemVersions } from "./services/stem-versions.ts";
import { GenerationService } from "./services/generation-service.ts";
import { GenerationWorker } from "./services/generation-worker.ts";
import { SourceAudio } from "./services/source-audio.ts";
import { LibraryService } from "./services/library-service.ts";
import { SettingsService } from "./services/settings-service.ts";
import { SystemService } from "./services/system-service.ts";
import { UpdateService } from "./services/update-service.ts";

const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`);

/** Reste abgebrochener Downloads der Python-Version (mg-*.zip) entfernen. */
async function removeLeftovers(dataDir: string): Promise<void> {
  const names = await readdir(dataDir).catch(() => [] as string[]);
  await Promise.all(names.filter((n) => /^mg-.*\.zip$/.test(n)).map((n) => rm(join(dataDir, n), { force: true })));
}

/** macOS: Symbole der Start-Dateien erneuern (Git/ZIP setzen sie zurück). */
function refreshMacIcons(config: AppConfig): void {
  if (config.platform !== "darwin") return;
  spawn("bash", [join(config.root, "scripts", "symbole.sh")], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

/** Windows: Verknüpfungen "Music Generator ON/OFF" aus der Zeit vor der Umbenennung durch "SONIQ Start/Stop" ersetzen. */
function migrateWindowsShortcuts(config: AppConfig): void {
  if (config.platform !== "win32" || !existsSync(join(config.root, "Music Generator ON.lnk"))) return;
  spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(config.root, "scripts", "shortcuts.ps1")], { stdio: "ignore", detached: true })
    .on("error", () => {}).unref();
}

async function main(): Promise<void> {
  const config = loadConfig();

  // Infrastruktur
  const db = new Database(config.dbPath);
  db.migrate();
  const songs = new SongRepository(db);
  const folders = new FolderRepository(db);
  const presets = new PresetService(new PresetRepository(db));
  const engineConf = new EngineConf(config.engineConfPath);
  const settings = new SettingsRepository(db, engineConf, config);
  const storage = new SongStorage(config.defaultSongsDir, () => settings.get().songs_dir);
  const modelInstalled = (file: string) => existsSync(join(config.modelsDir, file));
  // Fehlt das gewählte Spuren-Modell, aber das andere liegt im Ordner, rechnen die Spuren mit dem anderen
  const engineFactory: MusicEngineFactory = (s) => new AceStepEngine({ ...s, stem_model: effectiveStemModel(s.stem_model, modelInstalled) }, (id) => loras.lookup(id));
  const launcher = createProcessLauncher(config.platform);
  const catalog = loadCatalog(config.root);
  // Zweite Engine YuE2: nur ganze Songs, eigener Server (yue-server), Modelle im Modellordner unter yue2/
  const yue2 = new Yue2Install(config.yueBin, config.yueModelsDir, catalog.yue2.files, catalog.yue2.coverFiles);
  const yue2Factory: MusicEngineFactory = (s) => new Yue2Engine(s);
  // Dritte Engine LeVo 2: nur ganze Songs, kein Server (levo-cli und levo-render je Song), nur über install.command
  const levo2 = new Levo2Install(config.levoBinDir, config.levoModelsDir, catalog.levo2.files);
  const levo2Factory: MusicEngineFactory = (s) => new Levo2Engine(s, {
    install: levo2, tmpDir: join(config.dataDir, "tmp"), codecBin: config.codecBin, platform: config.platform,
  });

  // Vierte Engine Stable Audio 3: Instrumentals (Gesang singt ACE-Step darüber, services/stable-vocals.ts), kein Server (audiocpp_cli je Song), nur über install.command
  const stableAudio = new StableAudioInstall(config.stableAudioBin, config.stableAudioModelsDir, catalog.stableAudio.files);
  const stableAudioFactory: MusicEngineFactory = (s) => new StableAudioEngine(s, {
    install: stableAudio, tmpDir: join(config.dataDir, "tmp"), codecBin: config.codecBin, platform: config.platform,
  });

  // Fünfte Engine MiniMax-Music3: nur ganze Songs, ebenfalls audiocpp_cli je Song, nur über install.command
  const minimax = new MinimaxInstall(config.minimaxBin, config.minimaxModelsDir, catalog.minimax.files);
  const minimaxFactory: MusicEngineFactory = (s) => new MinimaxEngine(s, {
    install: minimax, tmpDir: join(config.dataDir, "tmp"), codecBin: config.codecBin, platform: config.platform,
  });

  // Services
  const stems = new StemRepository(db);
  const stemService = new StemService({ stems, songs, storage });
  // MIDI-Export: MuScriptor (audio.cpp) aus dem Mix oder je Spur, nur über install.command
  const muscriptor = new Muscriptor(config.muscriptorBin, config.muscriptorModelsDir, catalog.muscriptor.files, join(config.dataDir, "tmp"), config.platform);
  const stemsAvailable = () => Object.values(STEM_MODELS).some(modelInstalled);
  const demucs = new DemucsSeparator({
    binDir: config.demucsBinDir, modelsDir: config.modelsDir, tmpDir: join(config.dataDir, "tmp"), log, device: () => settings.get().demucs_device,
  });
  // MP3-Songs für Demucs: mp3-codec von acestep.cpp, in der fertigen Mac-App afconvert
  const decoder = new AudioDecoder({ codecBin: config.codecBin, tmpDir: join(config.dataDir, "tmp"), platform: config.platform });
  const midi = new MidiService({
    songs, stems, storage, muscriptor, decoder, tmpDir: join(config.dataDir, "tmp"), cacheDir: join(config.dataDir, "midi-cache"),
  });
  // Apple-Formate (ALAC, AAC, AIFF) beim Herunterladen, nur macOS (afconvert)
  const apple = new AppleAudio(config.platform, join(config.dataDir, "tmp"));
  const extract = new ExtractTracks({ stems, songs, storage, stemsAvailable, demucs, decoder });
  const versions = new StemVersions({ stems, songs, storage, stemsAvailable });
  const revoice = new Revoice({ stems, songs, extract, versions, stemsAvailable, demucsAvailable: (m) => demucs.available(m) });
  const replaceAccompany = new ReplaceAccompany({ stems, storage, removeStems: (id) => stemService.removeForSong(id), demucs, decoder });
  const stableVocals = new StableVocals({ stems, storage, removeStems: (id) => stemService.removeForSong(id) });
  const speech = new SpeechRecognizer(config.speechBin, join(config.dataDir, "tmp"));
  const sources = new SourceAudio({ songs, storage, speech });
  void sources.removeUnused().catch((e: Error) => log(`Uploads aufräumen: ${e.message}`));
  const worker = new GenerationWorker({
    songs, settings, storage, engineFactory, yue2Factory, levo2Factory, stableAudioFactory, minimaxFactory, stableVocals, keepAwake: createKeepAwake(config.platform),
    extract, replaceAccompany, versions, sources, nextStemJobSongId: () => stems.nextStemJobSongId(), log,
  });
  // Fertige App: Modellserver startet das Backend selbst, die Einrichtung lädt Modelle und testet den Grafikchip
  const engine = new EngineSupervisor({
    bin: config.engineBin, modelsDir: config.modelsDir, adaptersDir: config.adaptersDir, dataDir: config.dataDir,
    synthPort: config.synthPort, lmPort: config.lmPort, engineConf, yue2, yuePort: config.yuePort, external: !config.packaged, log,
  });
  const songsBusy = () => songs.countActive() > 0 || stems.pendingStemJobs().length > 0;
  const loras = new LoraService({
    files: new LoraFiles(config.adaptersDir), ditInstalled: (model) => modelInstalled(DIT_MODELS[model]), serverUrl: () => settings.get().server_url,
    busy: songsBusy,
    restartEngine: config.packaged ? async () => { await engine.start(engineConf.get().mode || "single"); } : undefined, log,
  });
  const generation = new GenerationService({
    loras, songs, folders, storage, jobs: worker, removeStems: (id) => stemService.removeForSong(id), stemsAvailable, sources,
    yue2Available: () => yue2.available(), yue2CoverAvailable: () => yue2.coverAvailable(), levo2Available: () => levo2.available(),
    stableAudioAvailable: () => stableAudio.available(), minimaxAvailable: () => minimax.available(),
  });
  const library = new LibraryService({
    songs, folders, storage, stemCounts: () => stems.counts(), pendingStemJobs: () => stems.pendingStemJobs(),
  });
  const folderService = new FolderService(folders, songs);
  const settingsService = new SettingsService({
    settings, songs, storage, modelsDir: config.modelsDir, packaged: config.packaged,
    demucsAvailable: () => demucs.availability(), demucsSupported: () => demucs.supported(), demucsCoreml: () => demucs.coremlAvailability(),
    demucsCoremlSupported: () => demucs.coremlSupported(), demucsMp3: () => decoder.canDecode("song.mp3"), appleAudio: () => apple.available(), yue2, levo2,
    midiAvailable: () => midi.available(), stableAudioAvailable: () => stableAudio.available(),
    minimaxAvailable: () => minimax.available(), speechAvailable: () => speech.available(),
  });
  const analysis = new AnalysisService(settings, engineFactory);
  const system = new SystemService({
    root: config.root, dataDir: config.dataDir, platform: config.platform, packaged: config.packaged,
    settings, engineFactory, yue2Factory, yue2Available: () => yue2.available(), launcher,
  });
  const setup = new SetupService({
    packaged: config.packaged, catalog, modelsDir: config.modelsDir, engineConf, engine, synthPort: config.synthPort,
    demucsSupported: () => demucs.supported(), demucsCoremlSupported: () => demucs.coremlSupported(), yue2,
    canRestartEngine: config.packaged || config.platform === "darwin", songsBusy,
    onLmChanged: () => { settings.save({ lm_model: engineConf.get().lmFile }); }, log,
  });
  const updates = new UpdateService({
    root: config.root, platform: config.platform, packaged: config.packaged, appVersion: config.appVersion, git: new Git(config.root), songs, launcher, port: config.port,
    serverCommand: [process.execPath, ...process.execArgv, config.entryFile, "--port", String(config.port)],
  });

  // HTTP
  const router = new Router();
  registerSongRoutes(router, generation, library, sources, { apple, decoder });
  registerFolderRoutes(router, folderService, library);
  registerPresetRoutes(router, presets);
  registerLoraRoutes(router, loras);
  registerSetupRoutes(router, setup);
  registerStemRoutes(router, { stems: stemService, extract, versions, generation, jobs: worker, apple, revoice, midi });
  registerSystemRoutes(router, { settings: settingsService, analysis, system, updates });
  const server = new HttpServer(router, new StaticFiles(config.frontendDir), log);

  // Start
  songs.requeueInterrupted();
  await removeLeftovers(config.dataDir);
  if (!config.packaged) {
    refreshMacIcons(config);
    migrateWindowsShortcuts(config);
  }
  await server.listen(config.port, config.host);
  const where = config.host === "0.0.0.0" || config.host === "::" ? `Port ${config.port}` : `http://${config.host}:${config.port}`;
  log(`SONIQ läuft auf ${where}`);
  // Die fertige App bringt Oberfläche, Symbole und Verknüpfungen selbst mit
  if (!config.packaged) buildFrontendIfStale(config.root, config.dataDir, log);
  if (config.packaged) void setup.startEngineIfReady();
  const working = worker.run();
  worker.wake();

  const shutdown = async () => {
    worker.stop();
    await server.close();
    if (config.packaged) await engine.stop();   // Projektordner: stop.command beendet die Modellserver
    await working.catch(() => {});
    db.close();
    process.exit(0);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
