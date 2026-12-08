// Builds the committed rule bundle from spec.ts: copies each excerpt's Thai
// text out of its source page (text layer, or the 3x OCR reading), applies
// the recorded fixes, and stamps the manifest sha256.
//
//   tsx src/build.ts   → packages/rules/bundle/<id>.json and its SHA-256 pin
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Bundle, Excerpt, Rule } from "../../engine/src/types.ts";
import { readOcrPage } from "./ocr.ts";
import { AMENDMENT_REVIEW, BUNDLE_META, RULES, type ExcerptSpec } from "./spec.ts";
import { REPO_ROOT, extract, manifestFiles, normalize, replaceNormalized, textLayer, type ManifestFile } from "./text.ts";

export const BUNDLE_DIR = path.join(REPO_ROOT, "packages/rules/bundle");
const files = manifestFiles();

export async function pageText(f: ManifestFile, page: number, read: "text-layer" | "ocr", scale = 3): Promise<string> {
  if (read === "text-layer") return (await textLayer(f))[page - 1];
  const o = readOcrPage(f, page);
  if (!o) throw new Error(`${f.id} p.${page}: no OCR cache; run: pnpm rules:ocr ${f.id} ${page}-${page}`);
  if (o.sha256 !== f.sha256) throw new Error(`${f.id} p.${page}: OCR cache is for another version of the file`);
  return o.readings.find((r) => r.scale === scale)!.text;
}

export function readKind(f: ManifestFile, e: ExcerptSpec): "text-layer" | "ocr" {
  return e.read ?? (f.pdf?.has_text_layer ? "text-layer" : "ocr");
}

const printed = (s: string) => s.match(/หน้า\s*([๐-๙]+)/)?.[1];

async function excerpt(ruleId: string, e: ExcerptSpec): Promise<Excerpt> {
  const f = files.get(e.file);
  if (!f) throw new Error(`${ruleId}: no manifest file ${e.file}`);
  const read = readKind(f, e);
  const raw = await pageText(f, e.page, read);
  let text = extract(raw, e);
  if (!text)
    throw new Error(
      `${ruleId}: anchors not found in ${e.file} p.${e.page} (${read}): ${JSON.stringify({ from: e.from, to: e.to, before: e.before, after: e.after })}`,
    );
  for (const fx of e.fix ?? []) {
    const next = replaceNormalized(text, fx.ocr, fx.text);
    // A fix for a misreading at the other scale finds its corrected form already here.
    if (next === undefined && !normalize(text).includes(normalize(fx.text))) throw new Error(`${ruleId}: fix '${fx.ocr}' not found in ${e.file} p.${e.page}`);
    text = next ?? text;
  }
  const pp = printed(raw);
  return {
    file: f.id,
    sha256: f.sha256,
    page: e.page,
    ...(pp ? { printedPage: pp } : {}),
    text,
    read,
    ...(e.fix?.length ? { adjudications: e.fix } : {}),
  };
}

export async function build(): Promise<Bundle> {
  const rules: Rule[] = [];
  for (const s of RULES) {
    const thai: Excerpt[] = [];
    for (const e of s.excerpts) thai.push(await excerpt(s.id, e));
    rules.push({
      id: s.id,
      layer: s.layer,
      title: s.title,
      applies: s.applies ?? {},
      constraint: s.constraint,
      citation: s.citation,
      thai,
      gloss: { en: s.gloss, authoritative: false },
      ...(s.notes ? { notes: s.notes } : {}),
    });
  }
  const ids = new Set<string>();
  for (const r of rules) {
    if (ids.has(r.id)) throw new Error(`duplicate rule id ${r.id}`);
    ids.add(r.id);
  }
  const used = new Set(rules.flatMap((r) => r.thai.map((t) => t.file)));
  const sources = [...files.values()]
    .filter((f) => used.has(f.id) || AMENDMENT_REVIEW.some((a) => a.file === f.id))
    .map((f) => ({ file: f.id, sha256: f.sha256, role: used.has(f.id) ? "cited" : "reviewed for amendments" }));
  return { ...BUNDLE_META, sources, amendmentReview: AMENDMENT_REVIEW, rules };
}

if (process.argv[1]?.endsWith("build.ts")) {
  const b = await build();
  mkdirSync(BUNDLE_DIR, { recursive: true });
  const out = path.join(BUNDLE_DIR, `${b.id}.json`);
  const json = JSON.stringify(b, null, 1) + "\n";
  writeFileSync(out, json);
  writeFileSync(`${out}.sha256`, createHash("sha256").update(json).digest("hex") + "\n");
  process.stdout.write(
    `${b.rules.length} rules, ${b.rules.reduce((n, r) => n + r.thai.length, 0)} excerpts from ${b.sources.filter((s) => s.role === "cited").length} files → ${path.relative(REPO_ROOT, out)}\n`,
  );
}
