// Einstellungs-Dialog (Zahnrad): Server-Adressen, Timeout, Sprachmodell, Klangmodell, Spuren-Modell, Demucs, YuE2, LeVo 2, Stable Audio, Ausgabeformat, Song-Ordner.
import type { LmSize, OutputFormat, SetupStatus } from "../../../../shared/api.ts";
import type { ApiClient } from "../../core/api-client.ts";
import { errorDialog } from "../../core/dialogs.ts";
import { byId } from "../../core/dom.ts";
import { setPackagedApp, stemsMissingText } from "../../core/stems-hint.ts";
import type { Translate } from "../../i18n/i18n.ts";

interface SettingsControls extends HTMLFormControlsCollection {
  server_url: HTMLInputElement;
  lm_url: HTMLInputElement;
  timeout_minutes: HTMLInputElement;
  songs_dir: HTMLInputElement;
  lm_size: HTMLSelectElement;
  dit: HTMLSelectElement;
  stem_model: HTMLSelectElement;
  output_format: HTMLSelectElement;
  demucs_device: HTMLSelectElement;
}

const DEFAULT_TIMEOUT = 30;
const LM_HINT: Record<LmSize, string> = { "0.6B": "setup_lm_small", "1.7B": "setup_lm_medium", "4B": "setup_lm_large" };

export class SettingsDialog {
  private readonly api: ApiClient;
  private readonly onOpen: () => void;
  private readonly onSaved: () => void;
  private readonly t: Translate;
  private readonly onSwitchLm: (size: LmSize) => void;
  /** Sprachmodelle und das eingerichtete, Stand beim Öffnen */
  private setup: SetupStatus | undefined;
  private readonly onGetXl: () => void;
  private readonly onGetStems: () => void;
  private readonly onGetXlStems: () => void;
  private readonly onGetDemucs: () => void;
  private readonly onGetYue2: () => void;
  /** Rechnet ein Demucs-Modell als Core ML? Sonst gibt es die Auswahl GPU/CPU nicht. */
  private demucsCoreml = false;
  /** Liegt beim Öffnen ein Spuren-Modell im Ordner? Sonst wird die Auswahl nicht gespeichert. */
  private stemsAvailable = false;
  private readonly dialog = byId<HTMLDialogElement>("settingsDlg");
  private readonly f = byId<HTMLFormElement>("settingsForm").elements as SettingsControls;

  /**
   * @param onOpen   beim Öffnen (z. B. Update-Bereich zurücksetzen)
   * @param onSaved  nach dem Speichern (z. B. Serverstatus neu prüfen)
   * @param onSwitchLm anderes Sprachmodell gespeichert: laden, testen, Modellserver neu starten (über die Einrichtung)
   * @param onGetXl  fertige App: XL-Klangmodell nachladen (über die Einrichtung)
   * @param onGetStems fertige App: Spuren-Modell nachladen (über die Einrichtung)
   * @param onGetXlStems fertige App: XL-Spuren-Modell nachladen (über die Einrichtung)
   * @param onGetDemucs fertige App: Demucs-Modelle nachladen (über die Einrichtung)
   * @param onGetYue2 fertige App: YuE2-Modelle nachladen (über die Einrichtung)
   */
  constructor(api: ApiClient, t: Translate, onOpen: () => void, onSaved: () => void, onSwitchLm: (size: LmSize) => void, onGetXl: () => void, onGetStems: () => void,
    onGetXlStems: () => void, onGetDemucs: () => void, onGetYue2: () => void) {
    this.api = api;
    this.t = t;
    this.onOpen = onOpen;
    this.onSaved = onSaved;
    this.onSwitchLm = onSwitchLm;
    this.onGetXl = onGetXl;
    this.f.lm_size.addEventListener("change", () => this.renderLmHint());
    this.onGetStems = onGetStems;
    this.onGetXlStems = onGetXlStems;
    this.onGetDemucs = onGetDemucs;
    this.onGetYue2 = onGetYue2;
    byId("yue2Get").addEventListener("click", () => {
      this.dialog.close();
      this.onGetYue2();
    });
    byId("demucsGet").addEventListener("click", () => {
      this.dialog.close();
      this.onGetDemucs();
    });
    byId("stemsGet").addEventListener("click", () => {
      this.dialog.close();
      this.onGetStems();
    });
    byId("stemsGetXl").addEventListener("click", () => {
      this.dialog.close();
      this.onGetXlStems();
    });
    byId("ditGetXl").addEventListener("click", () => {
      this.dialog.close();
      this.onGetXl();
    });
    byId("btnSettings").addEventListener("click", () => void this.open());
    this.dialog.addEventListener("close", () => {
      if (this.dialog.returnValue === "save") void this.save();
    });
  }

  async open(): Promise<void> {
    const [s, setup] = await Promise.all([this.api.settings(), this.api.setup()]);
    this.setup = setup;
    this.renderLm(setup);
    this.f.server_url.value = s.server_url;
    this.f.lm_url.value = s.lm_url;
    this.f.timeout_minutes.value = String(s.timeout_minutes);
    this.f.songs_dir.value = s.songs_dir;
    this.f.songs_dir.placeholder = s.songs_dir_default;   // Standard als Platzhalter, leer lassen = Standard
    this.f.dit.value = s.dit;
    this.f.output_format.value = s.output_format;
    this.f.dit.querySelector<HTMLOptionElement>('option[value="xl"]')!.disabled = !s.dit_xl_available;   // XL nur, wenn die Datei da ist
    // Fehlt XL: in der fertigen App ein Knopf zum Nachladen, sonst der Hinweis auf den Installer
    byId("ditHint").hidden = s.dit_xl_available || s.packaged;
    byId("ditGetXl").hidden = s.dit_xl_available || !s.packaged;
    // Spuren-Modell: da, in der fertigen App nachladbar, sonst Hinweis auf den Installer
    setPackagedApp(s.packaged);
    byId("stemsState").textContent = s.stems_available ? this.t("stems_model_ok") : s.packaged ? "" : stemsMissingText(this.t);
    byId("stemsGet").hidden = s.stems_available || !s.packaged;
    // Auswahl Standard/XL, sobald ein Spuren-Modell da ist; XL nur wählbar, wenn seine Datei da ist
    this.stemsAvailable = s.stems_available;
    this.f.stem_model.value = s.stem_model;
    this.f.stem_model.hidden = !s.stems_available;
    this.f.stem_model.querySelector<HTMLOptionElement>('option[value="xl"]')!.disabled = !s.stems_xl_available;
    byId("stemsXlHint").hidden = !s.stems_available || s.stems_xl_available || s.packaged;
    byId("stemsGetXl").hidden = !s.stems_available || s.stems_xl_available || !s.packaged;
    // Demucs: installiert, in der fertigen App nachladbar (wenn die Programme dabei sind), sonst Hinweis auf den Installer.
    // Auf dem Mac gehört das Core-ML-Modell dazu; fehlt nur es, lädt der Knopf es nach.
    const coremlMissing = s.demucs_coreml_supported && !Object.values(s.demucs_coreml).every(Boolean);
    const demucsReady = Object.values(s.demucs).every(Boolean) && !coremlMissing;
    byId("demucsField").hidden = s.packaged && !s.demucs_supported;
    byId("demucsState").textContent = demucsReady ? this.t("stems_model_ok") : s.packaged ? "" : this.t("demucs_missing_install");
    const get = byId("demucsGet");
    get.hidden = demucsReady || !s.packaged;
    get.textContent = this.t(Object.values(s.demucs).every(Boolean) && coremlMissing ? "demucs_get_gpu" : s.demucs_coreml_supported ? "demucs_get_mac" : "demucs_get");
    // GPU oder CPU, sobald ein Modell als Core ML rechnet
    this.demucsCoreml = Object.values(s.demucs_coreml).some(Boolean);
    byId("demucsDeviceRow").hidden = !this.demucsCoreml;
    this.f.demucs_device.value = s.demucs_device;
    // YuE2: eingerichtet, in der fertigen App nachladbar (wenn yue-server dabei ist), sonst Hinweis auf den Installer
    byId("yue2Field").hidden = s.packaged && !s.yue2_supported && !s.yue2_available;
    byId("yue2State").textContent = s.yue2_available ? this.t("yue2_ok") : s.packaged ? this.t("yue2_about") : this.t("yue2_missing_install");
    byId("yue2Get").hidden = s.yue2_available || !s.packaged || !s.yue2_supported;
    // LeVo 2: nur in der lokalen Installation (Lizenz), nie in der fertigen App
    byId("levo2Field").hidden = s.packaged && !s.levo2_available;
    byId("levo2State").textContent = this.t(s.levo2_available ? "levo2_ok" : "levo2_missing_install");
    // Stable Audio: ebenso nur in der lokalen Installation
    byId("stableField").hidden = s.packaged && !s.stable_available;
    byId("stableState").textContent = this.t(s.stable_available ? "stable_ok" : "stable_missing_install");
    // MiniMax-Music3: ebenso
    byId("minimaxField").hidden = s.packaged && !s.minimax_available;
    byId("minimaxState").textContent = this.t(s.minimax_available ? "stable_ok" : "minimax_missing_install");
    this.onOpen();
    this.dialog.showModal();
  }

  private renderLm(s: SetupStatus): void {
    const { t } = this;
    const select = this.f.lm_size;
    select.replaceChildren(...s.lm_options.map((o) => {
      const parts = [`${o.size} – ${t(LM_HINT[o.size])}`];
      if (o.size === s.recommended_lm) parts.push(t("setup_recommended"));
      if (!o.present) parts.push(t("lm_download", (o.mb / 1000).toFixed(1)));
      return new Option(parts.join(" · "), o.size);
    }));
    select.value = s.current_lm ?? "";
    select.disabled = !s.lm_switchable;
    this.renderLmHint();
  }

  /** Was beim Speichern passiert, sobald ein anderes Sprachmodell gewählt ist. */
  private renderLmHint(): void {
    const s = this.setup;
    if (!s) return;
    const hint = byId("lmHint");
    const changed = !!this.f.lm_size.value && this.f.lm_size.value !== s.current_lm;
    hint.hidden = s.lm_switchable && !changed;
    hint.textContent = this.t(s.lm_switchable ? "lm_switch_note" : "lm_switch_install");
  }

  private async save(): Promise<void> {
    const lm = this.f.lm_size.value as LmSize | "";
    try {
      await this.api.saveSettings({
        server_url: this.f.server_url.value.trim(),
        lm_url: this.f.lm_url.value.trim(),
        timeout_minutes: Number(this.f.timeout_minutes.value) || DEFAULT_TIMEOUT,
        songs_dir: this.f.songs_dir.value.trim(),
        dit: this.f.dit.value === "xl" ? "xl" : "standard",
        ...(this.stemsAvailable ? { stem_model: this.f.stem_model.value === "xl" ? "xl" : "standard" } : {}),
        output_format: this.f.output_format.value as OutputFormat,   // Optionen im HTML, der Server prüft den Wert
        ...(this.demucsCoreml ? { demucs_device: this.f.demucs_device.value === "cpu" ? "cpu" as const : "gpu" as const } : {}),
      });
      this.onSaved();
      if (lm && this.setup?.lm_switchable && lm !== this.setup.current_lm) this.onSwitchLm(lm);
    } catch (err) {
      await errorDialog(this.t, err);
      void this.open();   // Eingaben korrigieren lassen
    }
  }
}
