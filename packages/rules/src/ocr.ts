// OCR cache for scanned gazette pages, which have no text layer.
//
//   tsx src/ocr.ts <file-id> [from-to]
//
// Each page is rendered by macOS PDFKit and read by Vision (accurate level,
// th-TH + en-US, language correction off) at two scales, 2x and 3x. Both
// readings are cached in .data/rules/ocr/<file-id>.<sha12>/p<N>.json with the
// method. The citation check accepts rule text from a scanned page only when
// both readings contain it, or when a disagreement between them was settled by
// viewing the page image (recorded in packages/rules/data/ocr-adjudications.json).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { REPO_ROOT, RULES_DATA, manifestFiles, type ManifestFile } from "./text.ts";

const PDFKIT_BIN = path.join(REPO_ROOT, ".data/legal/.bin/pdfkit");
const PDFKIT_SRC = path.join(REPO_ROOT, "packages/legal-etl/src/pdfkit.swift");
export const OCR_SCALES = [2, 3];
export const OCR_METHOD =
  "macOS Vision VNRecognizeTextRequest, accuracy level accurate, languages th-TH and en-US, language correction off; full page rendered by PDFKit at 2x and at 3x";

export interface OcrPage {
  file: string;
  sha256: string;
  page: number;
  method: string;
  readings: { scale: number; text: string }[];
}

export function ocrDir(f: ManifestFile): string {
  return path.join(RULES_DATA, "ocr", `${f.id}.${f.sha256.slice(0, 12)}`);
}

export function readOcrPage(f: ManifestFile, page: number): OcrPage | undefined {
  const p = path.join(ocrDir(f), `p${page}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as OcrPage) : undefined;
}

function ocrPage(f: ManifestFile, page: number): OcrPage {
  if (!existsSync(PDFKIT_BIN)) {
    mkdirSync(path.dirname(PDFKIT_BIN), { recursive: true });
    execFileSync("swiftc", ["-O", PDFKIT_SRC, "-o", PDFKIT_BIN], { stdio: "inherit" });
  }
  const out = execFileSync(PDFKIT_BIN, ["ocr", path.join(REPO_ROOT, f.local_path), String(page), "1.0", OCR_SCALES.join(",")], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const readings: OcrPage["readings"] = [];
  for (const line of out.split("\n")) {
    const [scale, k, text] = line.split("\t");
    if (k === "1") readings.push({ scale: Number(scale), text: text.split(" | ").join("\n") });
  }
  return { file: f.id, sha256: f.sha256, page, method: OCR_METHOD, readings };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, range] = process.argv.slice(2);
  const f = manifestFiles().get(id);
  if (!f) throw new Error(`no manifest file ${id}`);
  const actual = createHash("sha256")
    .update(readFileSync(path.join(REPO_ROOT, f.local_path)))
    .digest("hex");
  if (actual !== f.sha256) throw new Error(`${id}: sha256 ${actual} does not match the manifest`);
  const n = f.pdf?.page_count ?? 1;
  const [a, b] = (range ?? `1-${n}`).split("-").map(Number);
  mkdirSync(ocrDir(f), { recursive: true });
  for (let p = a; p <= (b ?? a); p++) {
    if (readOcrPage(f, p)) continue;
    const r = ocrPage(f, p);
    writeFileSync(path.join(ocrDir(f), `p${p}.json`), JSON.stringify(r, null, 1));
    process.stdout.write(`${id} p.${p}: ${r.readings.map((x) => `${x.scale}x ${x.text.length} chars`).join(", ")}\n`);
  }
}
