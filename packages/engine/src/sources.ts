// Finds a quoted value on its cited page of a manifest PDF (dev scripts only;
// Node, reads .data). Scanned pages are read from the OCR cache, and a quote
// counts only when both OCR scales contain it; other pages use the PDF text
// layer, read by PDFKit because the EIA reports are 0.4–2 GB.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { readOcrPage } from "../../rules/src/ocr.ts";
import { REPO_ROOT, manifestFiles, normalize } from "../../rules/src/text.ts";

export interface Cite {
  file: string; // manifest file id
  page: number; // PDF page
  quote: string; // text that must appear on that page
}

const files = manifestFiles();
const PDFPAGE = path.join(REPO_ROOT, ".data/rules/.bin/pdfpage");
const pageCache = new Map<string, { how: string; texts: string[] }>();

function readings(file: string, page: number): { how: string; texts: string[] } {
  const key = `${file}#${page}`;
  const f = files.get(file);
  if (!f) throw new Error(`no manifest file ${file}`);
  if (!pageCache.has(key)) {
    const o = readOcrPage(f, page);
    if (o) pageCache.set(key, { how: "OCR 2x+3x", texts: o.readings.map((r) => r.text) });
    else {
      if (!existsSync(PDFPAGE)) {
        mkdirSync(path.dirname(PDFPAGE), { recursive: true });
        execFileSync("swiftc", ["-O", path.join(REPO_ROOT, "packages/rules/src/pdfpage.swift"), "-o", PDFPAGE], { stdio: "inherit" });
      }
      const text = execFileSync(PDFPAGE, ["text", path.join(REPO_ROOT, f.local_path), String(page)], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 1 << 26,
      });
      pageCache.set(key, { how: "text layer", texts: [text] });
    }
  }
  return pageCache.get(key)!;
}

export function findQuote(c: Cite): { ok: boolean; how: string } {
  const r = readings(c.file, c.page);
  return { ok: r.texts.every((t) => normalize(t).includes(normalize(c.quote))), how: r.how };
}
