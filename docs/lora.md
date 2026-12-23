# LoRAs für das Klangmodell

Erstellen › **LoRA** lenkt das Klangmodell von ACE-Step auf ein Instrument oder einen Stil. Gilt für ganze Songs, Cover
und Repaint, nicht für „Spur für Spur“ (rechnet mit dem Base-Modell), YuE2 und LeVo 2. Eine LoRA je Song, mehr lädt
acestep.cpp nicht.

## Aufbau

- **Katalog** (`backend/src/domain/lora-catalog.ts`): nur LoRAs mit klarer, freier Lizenz (fünf für
  `acestep-v15-xl-sft`, Akustikgitarre für das Standardmodell), feste
  Revision und SHA-256. Geladen wird nach `models/adapters/<id>/`, dazu eine `adapter_config.json` mit `lora_alpha`:
  ohne sie nähme acestep.cpp alpha = rank, Trance und Ambient (alpha 256, rank 128) liefen dann mit halber Wirkung.
- **Eigene Dateien** in `models/adapters`: eine `.safetensors`-Datei oder ein PEFT-Ordner mit `adapter_model.safetensors`
  und `adapter_config.json`. `infrastructure/lora-files.ts` liest aus dem Dateikopf, ob das Format passt (LoRA, LoKr; kein
  LoHa) und für welches Klangmodell sie ist (Breite 2560 = XL, 2048 = Standard). Base, SFT und Turbo lassen sich so nicht
  unterscheiden: LoRAs für Base oder Turbo laden, klingen mit SFT aber womöglich anders als gedacht.
- **Klangmodell:** Ein Song mit LoRA rechnet mit dem Modell, für das sie trainiert ist, unabhängig von der Einstellung.
- **Triggerwort** (Trance, Ambient): `AceStepEngine.applyLora` setzt es vor die Beschreibung, nur für das Klangmodell; das
  Sprachmodell und die angezeigte Beschreibung bekommen es nicht. Bei eigenen LoRAs gehört es in den Prompt.
- **Neustart:** ace-server liest `--adapters` nur beim Start. Die fertige App startet ihn vor dem Auftrag selbst neu, wenn
  gerade nichts rechnet. In der lokalen Installation sagt die Auswahl, dass SONIQ neu zu starten ist.

## Messung (M2 Pro, XL-SFT Q8, 45 s Musik, gleicher Songplan und Seed, LoRA Gitarre)

| Stärke | Zeit | Unterschied zu Stärke 0 | 250–2000 Hz | 5–12 kHz |
|---|---|---|---|---|
| 0 | 78 s | – | −16,1 dB | −28,9 dB |
| 0,5 | 82 s | −20,8 dB | −15,6 dB | −30,3 dB |
| 1 | 84 s | −14,3 dB | −14,5 dB | −31,9 dB |

Alle 352 Gewichtspaare wurden übernommen. Das Einrechnen dauerte im Test rund 12 s, danach bleibt das Modell mit der
LoRA geladen; ein Wechsel rechnet neu ein. Ob es besser klingt, sagt die Messung nicht.

## Geprüft und nicht aufgenommen (Dezember 2026)

Je ein Song von 30 s mit und ohne LoRA, gleicher Songplan, nach Gehör entschieden. Aufgenommen wurde nur die Akustikgitarre (Stärke 0,6).

- **RyanOnTheInside, 40 Stile für XL Turbo** (Rock, Jazz, Synthwave gehört): klanglich nicht überzeugend, keine Lizenz
  angegeben. Bei Rock war der Text ab Stärke 0,7 nicht mehr zu erkennen, bei 0,3 etwa so gut wie ohne LoRA.
- **Super Eurobeat** (tarn59): Text schon bei 0,3 deutlich schlechter; Tensornamen mit mehrfachem `base_model.model.`, die
  acestep.cpp nicht zuordnet.
- **Lo-Fi** (smoki9999): nicht überzeugend. **German Folk Metal** (smoki9999): ebenso, und laut Autor mit Stücken bekannter
  Bands trainiert.
