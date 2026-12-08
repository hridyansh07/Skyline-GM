// Page text of the legal sources, as the citation check compares it.
//
// Text-layer PDFs are read with PDF.js (unpdf). Scanned pages have no text
// layer; their text comes from macOS Vision OCR cached in .data/rules/ocr by
// `pnpm rules:ocr`, each page read at two scales.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getDocumentProxy } from "unpdf";

export const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
export const RULES_DATA = path.join(REPO_ROOT, ".data/rules");
export const MANIFEST_PATH = path.join(REPO_ROOT, "packages/legal-etl/manifest.json");

export interface ManifestFile {
  id: string;
  local_path: string;
  sha256: string;
  pdf?: { page_count: number; has_text_layer: boolean };
}

export function manifestFiles(): Map<string, ManifestFile> {
  const m = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as { files: ManifestFile[] };
  return new Map(m.files.map((f) => [f.id, f]));
}

// Text as compared: Unicode NFC, Thai presentation forms folded to standard
// code points, sara am written as one code point, quotation marks folded to
// one form, and all whitespace removed (PDF text layers and OCR both break
// Thai lines and words arbitrarily).
// U+F700–U+F71A: positional variants of Thai marks in old PDF fonts.
const PUA_STANDARD =
  "\u0E10\u0E34\u0E35\u0E36\u0E37\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E0D\u0E31\u0E4D\u0E47\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E38\u0E39\u0E3A";
const QUOTES = /[\u201C\u201D\u201E\u2018\u2019'"]/;

// Folds one raw string to the compared form and returns, for each output
// code unit, the index in `raw` it came from (so a match maps back to the source).
export function normalizeWithMap(raw: string): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    let c = raw[i];
    if (/\s/.test(c)) continue;
    const code = c.charCodeAt(0);
    if (code >= 0xf700 && code <= 0xf71a) c = PUA_STANDARD[code - 0xf700];
    else if (QUOTES.test(c)) c = '"';
    else if (c === "\u0E4D") {
      // nikhahit + sara aa (written with any whitespace between) is sara am
      let j = i + 1;
      while (j < raw.length && /\s/.test(raw[j])) j++;
      if (raw[j] === "\u0E32") {
        text += "\u0E33";
        map.push(i);
        i = j;
        continue;
      }
    }
    text += c;
    map.push(i);
  }
  return { text, map };
}

export function normalize(s: string): string {
  return normalizeWithMap(s.normalize("NFC")).text;
}

// The source text between anchors, with line breaks kept and Thai display
// forms folded. `after` moves the search start; `to` ends the excerpt after
// its match, `before` ends it before its match, neither ends it at page end.
export function extract(raw: string, a: { from: string; to?: string; before?: string; after?: string }): string | undefined {
  const src = raw.normalize("NFC");
  const { text, map } = normalizeWithMap(src);
  let at = 0;
  if (a.after) {
    const k = text.indexOf(normalize(a.after));
    if (k < 0) return undefined;
    at = k + normalize(a.after).length;
  }
  const s = text.indexOf(normalize(a.from), at);
  if (s < 0) return undefined;
  let e = text.length;
  if (a.to) {
    const k = text.indexOf(normalize(a.to), s);
    if (k < 0) return undefined;
    e = k + normalize(a.to).length;
  } else if (a.before) {
    const k = text.indexOf(normalize(a.before), s + 1);
    if (k < 0) return undefined;
    e = k;
  }
  const out = src.slice(map[s], map[e - 1] + 1);
  return out
    .replace(/[\uF700-\uF71A]/g, (c) => PUA_STANDARD[c.charCodeAt(0) - 0xf700])
    .replace(/\u0E4D\s*\u0E32/g, "\u0E33")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

// Replaces the source span whose compared form is `find` with `replacement`.
export function replaceNormalized(raw: string, find: string, replacement: string): string | undefined {
  const { text, map } = normalizeWithMap(raw);
  const k = text.indexOf(normalize(find));
  if (k < 0) return undefined;
  return raw.slice(0, map[k]) + replacement + raw.slice(map[k + normalize(find).length - 1] + 1);
}

// Thai digits to ASCII, for searching only (rule text keeps the source's digits).
export function asciiDigits(s: string): string {
  return s.replace(/[\u0E50-\u0E59]/g, (d) => String(d.charCodeAt(0) - 0x0e50));
}

export async function pdfPageTexts(file: string): Promise<string[]> {
  const bytes = readFileSync(file);
  const doc = await getDocumentProxy(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), { verbosity: 0 } as never);
  try {
    const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      pages.push(tc.items.map((it: { str?: string; hasEOL?: boolean }) => (it.str ?? "") + (it.hasEOL ? "\n" : "")).join(""));
      page.cleanup();
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

// Caches each text-layer file's page texts under .data/rules/text/<id>.json.
export async function textLayer(f: ManifestFile): Promise<string[]> {
  const cache = path.join(RULES_DATA, "text", `${f.id}.${f.sha256.slice(0, 12)}.json`);
  if (existsSync(cache)) return JSON.parse(readFileSync(cache, "utf8"));
  const pages = await pdfPageTexts(path.join(REPO_ROOT, f.local_path));
  mkdirSync(path.dirname(cache), { recursive: true });
  writeFileSync(cache, JSON.stringify(pages));
  return pages;
}

// CLI: print one file's pages, raw, to stdout (for reading the law while
// writing rules): tsx src/text.ts <file-id> [page[-page]]
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, range] = process.argv.slice(2);
  const f = manifestFiles().get(id);
  if (!f) throw new Error(`no manifest file ${id}`);
  const pages = await textLayer(f);
  const [a, b] = (range ?? `1-${pages.length}`).split("-").map(Number);
  for (let p = a; p <= (b ?? a); p++) process.stdout.write(`\n=== ${id} p.${p} ===\n${pages[p - 1]}\n`);
}
