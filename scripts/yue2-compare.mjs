#!/usr/bin/env node
// Prototyp YuE2 (Branch prototype/yue2): dieselben eingebauten Vorlagen in YuE2 und ACE-Step erzeugen, Zeiten messen
// und eine Seite zum Vergleichen (index.html) schreiben.
//
//   node scripts/yue2-compare.mjs [--presets tulsa_shuffle,retro_soul] [--duration 60] [--seed 42]
//        [--yue http://127.0.0.1:8087] [--soniq http://127.0.0.1:8793] [--no-ace] [--out tmp/yue2-compare]
//
// YuE2: yue-server von start (install --yue2) auf Port 8087. ACE-Step: eine laufende SONIQ-Instanz (dieselbe Pipeline wie
// in der App: Beschreibung + Stil, Lyrics, BPM, Tonart, Takt; Ergebnis aus der Bibliothek). Ohne --soniq nur YuE2.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");
const { EXAMPLE_SONGS } = await import(join(ROOT, "frontend/src/features/generator/example-songs.ts"));

const args = parseArgs(process.argv.slice(2));
const PRESETS = (args.presets ?? "tulsa_shuffle,retro_soul,folk_ballad,arena_rock").split(",").map((s) => s.trim());
const DURATION = args.duration ? Number(args.duration) : null;
const SEED = Number(args.seed ?? 42);
const YUE = args.yue ?? "http://127.0.0.1:8087";
const SONIQ = args["no-ace"] ? null : (args.soniq ?? "http://127.0.0.1:8793");
const OUT = resolve(ROOT, args.out ?? "tmp/yue2-compare");
const LANG = { en: "English", de: "German", es: "Spanish", fr: "French", it: "Italian", ja: "Japanese", zh: "Chinese" };

mkdirSync(OUT, { recursive: true });
const results = [];
for (const id of PRESETS) {
  const ex = EXAMPLE_SONGS.find((e) => e.id === id);
  if (!ex) { console.error(`unknown preset ${id}`); process.exit(2); }
  const duration = DURATION ?? ex.values.duration;
  const row = { id, title: ex.title, duration, style: ex.values.style, instrumental: ex.values.vocals !== "song" };
  console.log(`\n== ${id} "${ex.title}", ${duration} s`);
  row.yue = await runYue(ex, duration).catch((e) => ({ error: String(e.message ?? e) }));
  report("YuE2", row.yue);
  if (SONIQ) {
    row.ace = await runAce(ex, duration).catch((e) => ({ error: String(e.message ?? e) }));
    report("ACE ", row.ace);
  }
  results.push(row);
  writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 2));
  writeFileSync(join(OUT, "index.html"), page(results));
}
console.log(`\n${join(OUT, "index.html")}`);

// --- YuE2 -------------------------------------------------------------------------------------------------------

/** Stil-Tags wie in den Beispielen von yue2.cpp (Komma-Liste, Sprache als Tag); Abschnittsmarken groß geschrieben. */
function yueRequest(ex, duration) {
  const instrumental = ex.values.vocals !== "song";
  const tags = [ex.values.style, instrumental ? "instrumental" : LANG[ex.values.vocal_language] ?? "English"];
  const lyrics = instrumental ? "" : ex.lyrics.replace(/\[([a-z][a-z -]*)\]/g, (_, t) => `[${t.replace(/\b[a-z]/g, (c) => c.toUpperCase())}]`);
  return {
    style: tags.join(", "), lyrics, cot: "full", duration,
    lm_seed: SEED, seed: SEED, output_format: "mp3", mp3_bitrate: 192,
  };
}

async function runYue(ex, duration) {
  const body = yueRequest(ex, duration);
  const t0 = Date.now();
  const { id } = await json(`${YUE}/synth`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  for (;;) {
    await sleep(2000);
    const s = await json(`${YUE}/job?id=${id}`);
    if (s.status === "done") break;
    if (s.status !== "running") throw new Error(`YuE2 job ${s.status}: ${s.error ?? ""}`);
  }
  const seconds = (Date.now() - t0) / 1000;
  const res = await fetch(`${YUE}/job?id=${id}&result=1`);
  if (!res.ok) throw new Error(`YuE2 result HTTP ${res.status}`);
  const parts = multipart(Buffer.from(await res.arrayBuffer()), res.headers.get("content-type") ?? "");
  const replay = JSON.parse(parts.find((p) => p.type.includes("json")).body.toString("utf8"));
  const audio = parts.find((p) => p.type.startsWith("audio/")).body;
  const file = `${ex.id}-yue2.mp3`;
  writeFileSync(join(OUT, file), audio);
  if (replay.abc) writeFileSync(join(OUT, `${ex.id}-yue2.abc`), replay.abc);
  const length = (replay.semantic_tokens ?? "").split(",").filter(Boolean).length / 25;   // 25 Codes pro Sekunde
  return { file, seconds, length: length || null, abc: replay.abc ?? "", request: body };
}

/** multipart/mixed in Teile zerlegen (Binärdaten, daher auf Buffer-Ebene). */
function multipart(buf, contentType) {
  const boundary = /boundary="?([^";]+)"?/.exec(contentType)?.[1] ?? "yue2-batch-boundary";
  const sep = Buffer.from(`--${boundary}`);
  const parts = [];
  let pos = buf.indexOf(sep);
  while (pos !== -1) {
    const start = pos + sep.length;
    if (buf.subarray(start, start + 2).toString() === "--") break;
    const next = buf.indexOf(sep, start);
    const chunk = buf.subarray(start, next === -1 ? buf.length : next);
    const headEnd = chunk.indexOf("\r\n\r\n");
    const head = chunk.subarray(0, headEnd).toString("utf8");
    let body = chunk.subarray(headEnd + 4);
    if (body.subarray(-2).toString() === "\r\n") body = body.subarray(0, -2);
    parts.push({ type: (/content-type:\s*([^\r\n]+)/i.exec(head)?.[1] ?? "").toLowerCase(), body });
    pos = next;
  }
  return parts;
}

// --- ACE-Step über SONIQ ----------------------------------------------------------------------------------------

async function runAce(ex, duration) {
  const instrumental = ex.values.vocals !== "song";
  const body = {
    title: `${ex.title} (ACE)`, prompt: ex.prompt, style: ex.values.style, lyrics: instrumental ? "" : ex.lyrics,
    instrumental, duration, bpm: ex.values.bpm ?? 0, keyscale: ex.values.keyscale ?? "", timesignature: ex.values.timesignature ?? "",
    vocal_language: instrumental ? "" : ex.values.vocal_language, seed: SEED, variants: 1,
  };
  const t0 = Date.now();
  const { ids } = await json(`${SONIQ}/api/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let song;
  for (;;) {
    await sleep(2000);
    song = await json(`${SONIQ}/api/songs/${ids[0]}`);
    if (song.status === "done") break;
    if (song.status === "failed" || song.status === "cancelled") throw new Error(`ACE ${song.status}: ${song.message ?? ""}`);
  }
  // Rechenzeit ohne Warteschlange, wenn die Bibliothek sie kennt
  const seconds = song.started_at && song.finished_at
    ? (Date.parse(song.finished_at) - Date.parse(song.started_at)) / 1000 : (Date.now() - t0) / 1000;
  const res = await fetch(`${SONIQ}/api/songs/${ids[0]}/audio`);
  if (!res.ok) throw new Error(`ACE audio HTTP ${res.status}`);
  const ext = (res.headers.get("content-type") ?? "").includes("mpeg") ? "mp3" : "wav";
  const file = `${ex.id}-ace.${ext}`;
  writeFileSync(join(OUT, file), Buffer.from(await res.arrayBuffer()));
  return { file, seconds, length: song.result_meta?.duration ?? duration, caption: song.caption };
}

// --- Ausgabe ----------------------------------------------------------------------------------------------------

function report(name, r) {
  if (r.error) console.log(`  ${name}  failed: ${r.error}`);
  else console.log(`  ${name}  ${r.seconds.toFixed(0)} s for ${r.length?.toFixed(0) ?? "?"} s audio${r.length ? ` (${(r.seconds / r.length).toFixed(2)}x real time)` : ""}  ${r.file}`);
}

function cell(r) {
  if (!r) return "<td>–</td>";
  if (r.error) return `<td class="err">${esc(r.error)}</td>`;
  const rtf = r.length ? ` · ${(r.seconds / r.length).toFixed(2)}× Echtzeit` : "";
  return `<td><audio controls preload="none" src="${esc(r.file)}"></audio><div class="m">${r.seconds.toFixed(0)} s Rechenzeit · ${r.length?.toFixed(0) ?? "?"} s Audio${rtf}</div>`
    + (r.abc ? `<details><summary>Partitur (ABC)</summary><pre>${esc(r.abc)}</pre></details>` : "") + "</td>";
}

function page(rows) {
  return `<!DOCTYPE html><html lang="de"><meta charset="utf-8"><title>YuE2 vs. ACE-Step</title>
<style>body{font:15px system-ui;margin:2rem;background:#111;color:#eee}table{border-collapse:collapse;width:100%}
td,th{border-top:1px solid #333;padding:.8rem;vertical-align:top;text-align:left}audio{width:100%}.m{color:#999;font-size:13px;margin-top:.3rem}
.err{color:#f77}pre{white-space:pre-wrap;font-size:12px;max-height:20rem;overflow:auto;background:#1b1b1b;padding:.5rem}small{color:#999}</style>
<h1>YuE2 vs. ACE-Step 1.5</h1><p><small>Seed ${SEED}. YuE2: yue2.cpp, YuE2-3B Q8_0, cot full. ACE-Step: SONIQ-Pipeline mit den Einstellungen der Testinstanz.
Blind hören: Spalten erst nach dem Hören vergleichen.</small></p>
<table><tr><th>Vorlage</th><th>YuE2</th><th>ACE-Step</th></tr>
${rows.map((r) => `<tr><td><b>${esc(r.title)}</b><br><small>${esc(r.id)} · ${r.duration} s${r.instrumental ? " · instrumental" : ""}<br>${esc(r.style)}</small></td>${cell(r.yue)}${cell(r.ace)}</tr>`).join("\n")}
</table></html>`;
}

// --- Hilfen -----------------------------------------------------------------------------------------------------

async function json(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${url} HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)$/.exec(argv[i]);
    if (!m) continue;
    if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) out[m[1]] = true;
    else out[m[1]] = argv[++i];
  }
  return out;
}
