// Reads identity facts from a PDF: page count, Info dictionary, whether it has a
// text layer, and the text of page 1 (used to read the gazette citation).
// PDF.js (unpdf) reads files up to 128 MB in memory; larger ones (EIA reports
// of 0.4–2 GB) go to macOS PDFKit, which memory-maps them.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { getDocumentProxy } from "unpdf";
import { DATA_DIR, PKG_DIR } from "./paths.ts";

const PDFKIT_BIN = path.join(DATA_DIR, ".bin", "pdfkit");
const IN_MEMORY_LIMIT = 128 * 1024 * 1024;

// Runs the PDFKit/Vision helper, compiling it on first use.
export function pdfkit(args: string[]): string {
  if (!existsSync(PDFKIT_BIN)) {
    mkdirSync(path.dirname(PDFKIT_BIN), { recursive: true });
    execFileSync("swiftc", ["-O", path.join(PKG_DIR, "src", "pdfkit.swift"), "-o", PDFKIT_BIN], { stdio: "inherit" });
  }
  return execFileSync(PDFKIT_BIN, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

export interface PdfFacts {
  pageCount: number;
  info: Record<string, string>;
  hasTextLayer: boolean;
  textChars: number;
  page1Text: string;
  reader: "pdf.js" | "pdfkit";
}

export async function readPdfFile(file: string): Promise<PdfFacts> {
  if ((await stat(file)).size <= IN_MEMORY_LIMIT) return readPdf(await readFile(file));
  return { ...JSON.parse(pdfkit(["info", file])), reader: "pdfkit" };
}

const INFO_KEYS = ["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate"];

async function readPdf(bytes: Uint8Array, opts: { samplePages?: number } = {}): Promise<PdfFacts> {
  const doc = await getDocumentProxy(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), { verbosity: 0 } as never);
  try {
    const meta = await doc.getMetadata().catch(() => ({ info: {} }));
    const info: Record<string, string> = {};
    for (const k of INFO_KEYS) {
      const v = (meta.info as Record<string, unknown>)[k];
      if (v !== undefined && v !== "") info[k] = String(v);
    }
    // Sample pages spread over the document so a scan with a typed cover is not
    // mistaken for a text document, and vice versa.
    const n = doc.numPages;
    const sample = Math.min(n, opts.samplePages ?? 12);
    const pages = new Set<number>([1, 2, 3].filter((p) => p <= n));
    for (let i = 0; i < sample; i++) pages.add(1 + Math.floor((i * (n - 1)) / Math.max(1, sample - 1)));
    let textChars = 0;
    let pagesWithText = 0;
    let page1Text = "";
    for (const p of [...pages].sort((a, b) => a - b)) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const text = tc.items.map((it: { str?: string; hasEOL?: boolean }) => (it.str !== undefined ? it.str + (it.hasEOL ? "\n" : "") : "")).join("");
      const chars = text.replace(/\s/g, "").length;
      textChars += chars;
      if (chars > 50) pagesWithText++;
      if (p === 1) page1Text = text;
      page.cleanup();
    }
    return { pageCount: n, info, hasTextLayer: pagesWithText > 0, textChars, page1Text, reader: "pdf.js" };
  } finally {
    await doc.destroy();
  }
}
