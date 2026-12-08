// Citation check for the committed rule bundle.
//
//   tsx src/check-citations.ts [bundle.json]
//
// For every source file: the local file's sha256 equals the manifest's and the
// bundle's. For every excerpt of every rule: its Thai text occurs on the cited
// page, compared after normalize() (whitespace, Thai display forms, quotes):
//   - text-layer excerpts against a fresh PDF.js read of the page;
//   - OCR excerpts against BOTH cached Vision readings (2x and 3x), so no
//     excerpt rests on a single ML reading.
// A reading may differ from the excerpt only by the excerpt's adjudications
// (each tried both ways). Each adjudicated form needs two independent reads
// supporting it, counted from: the rendered page image named in its evidence
// (the file must exist), an OCR scale that reads it, the text layer, and the
// ASA consolidated copy's text layer when that copy tells the two forms apart.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Bundle, Excerpt } from "../../engine/src/types.ts";
import { OCR_METHOD, readOcrPage } from "./ocr.ts";
import { REPO_ROOT, manifestFiles, normalize, pdfPageTexts, type ManifestFile } from "./text.ts";

const bundlePath = process.argv[2] ?? path.join(REPO_ROOT, "packages/rules/bundle/bkk-2556-bma2569-p3.json");
const bundle = JSON.parse(readFileSync(bundlePath, "utf8")) as Bundle;
const files = manifestFiles();

// Consolidated ASA copies used as an extra, independent text-layer read.
const ASA: Record<string, string> = {
  mr33: "asa-mr33-upd69",
  mr50: "asa-mr33-upd69",
  mr55: "asa-mr55-upd68",
  mr68: "asa-mr55-upd68",
  "bma-bco-2544": "asa-bb44-03",
};

let failures = 0;
const fail = (msg: string) => {
  failures++;
  process.stdout.write(`FAIL ${msg}\n`);
};

// ---- 1. Hashes ----
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
const hashed = new Map<string, string>();
const needed = new Set([...bundle.sources.map((s) => s.file), ...bundle.rules.flatMap((r) => r.thai.map((t) => t.file)), ...Object.values(ASA)]);
for (const id of [...needed].sort()) {
  const f = files.get(id);
  if (!f) {
    fail(`${id}: not in the manifest`);
    continue;
  }
  const actual = sha(path.join(REPO_ROOT, f.local_path));
  hashed.set(id, actual);
  const inBundle = bundle.sources.find((s) => s.file === id)?.sha256;
  const ok = actual === f.sha256 && (inBundle === undefined || inBundle === f.sha256);
  if (!ok) fail(`${id}: sha256 ${actual} manifest ${f.sha256} bundle ${inBundle}`);
  process.stdout.write(`hash ${ok ? "ok  " : "BAD "} ${id.padEnd(20)} ${actual.slice(0, 16)}… ${f.local_path}\n`);
}

// ---- 2. Excerpts ----
const layerCache = new Map<string, string[]>();
async function layer(f: ManifestFile): Promise<string[]> {
  if (!layerCache.has(f.id)) layerCache.set(f.id, await pdfPageTexts(path.join(REPO_ROOT, f.local_path)));
  return layerCache.get(f.id)!;
}

// Every way of undoing a subset of the adjudications.
function variants(e: Excerpt): string[] {
  const adj = e.adjudications ?? [];
  const out: string[] = [];
  for (let mask = 0; mask < 1 << adj.length; mask++) {
    let t = normalize(e.text);
    for (const [i, a] of adj.entries()) if (mask & (1 << i)) t = t.replace(normalize(a.text), normalize(a.ocr));
    out.push(t);
  }
  return out;
}

// Coarse fold for comparing with ASA copies, whose fonts lose some marks.
const TH = "๐๑๒๓๔๕๖๗๘๙";
const fold = (s: string) =>
  normalize(s.split("\u0000").join(""))
    .replace(/[๐-๙]/g, (d) => String(TH.indexOf(d)))
    .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E"]/g, "");

let excerpts = 0;
let found = 0;
const byRead = { "text-layer": 0, ocr: 0 };
for (const r of bundle.rules) {
  for (const e of r.thai) {
    excerpts++;
    const f = files.get(e.file)!;
    const where = `${r.id} ← ${e.file} p.${e.page}`;
    if (e.sha256 !== f.sha256 || hashed.get(f.id) !== f.sha256) {
      fail(`${where}: excerpt sha256 does not match the file`);
      continue;
    }
    const vs = variants(e);
    let ok: boolean;
    let how: string;
    if (e.read === "text-layer") {
      const page = normalize((await layer(f))[e.page - 1] ?? "");
      ok = vs.some((v) => page.includes(v));
      how = "text layer";
    } else {
      const o = readOcrPage(f, e.page);
      if (!o || o.sha256 !== f.sha256 || o.method !== OCR_METHOD) {
        fail(`${where}: no OCR cache for this file version and method`);
        continue;
      }
      const hits = o.readings.map((x) => ({ scale: x.scale, hit: vs.some((v) => normalize(x.text).includes(v)) }));
      ok = hits.length >= 2 && hits.every((h) => h.hit);
      how = `OCR ${hits.map((h) => `${h.scale}x ${h.hit ? "found" : "MISSING"}`).join(", ")}`;
    }
    for (const a of e.adjudications ?? []) {
      const supports: string[] = [];
      const img = a.evidence.match(/\.data\/rules\/img\/\S+\.png/)?.[0];
      if (img && existsSync(path.join(REPO_ROOT, img))) supports.push("page image");
      const o = readOcrPage(f, e.page);
      for (const x of o?.readings ?? []) if (normalize(x.text).includes(normalize(a.text))) supports.push(`OCR ${x.scale}x`);
      if (f.pdf?.has_text_layer && normalize((await layer(f))[e.page - 1]).includes(normalize(a.text))) supports.push("text layer");
      const asa = ASA[e.file] && files.get(ASA[e.file]);
      if (asa) {
        const t = fold((await layer(asa)).join("\n"));
        if (t.includes(fold(a.text)) && !t.includes(fold(a.ocr))) supports.push(`ASA copy ${asa.id}`);
      }
      const good = supports.length >= 2;
      if (!good) fail(`${where}: adjudication '${a.ocr}' → '${a.text}' has ${supports.length} independent read(s)`);
      process.stdout.write(`  adjudication ${good ? "ok  " : "BAD "} ${where}: '${a.ocr}' → '${a.text}' supported by ${supports.join(", ") || "nothing"}\n`);
    }
    if (ok) {
      found++;
      byRead[e.read]++;
    } else fail(`${where}: text not found (${how})`);
    process.stdout.write(`excerpt ${ok ? "ok  " : "BAD "} ${where.padEnd(52)} ${how}\n`);
  }
}

process.stdout.write(
  `\n${bundle.id}@${bundle.version}: ${bundle.rules.length} rules, ${found}/${excerpts} excerpts found (${byRead["text-layer"]} text layer, ${byRead.ocr} OCR at both scales), ` +
    `${[...hashed].filter(([id, h]) => files.get(id)?.sha256 === h).length}/${hashed.size} file hashes match.\nOCR method: ${OCR_METHOD}\n` +
    (failures ? `${failures} FAILURE(S)\n` : "PASS\n"),
);
process.exit(failures ? 1 : 0);
