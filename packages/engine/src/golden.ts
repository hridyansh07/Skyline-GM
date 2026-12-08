// Golden fixtures: the three approved reference buildings and negative cases
// derived from them, run through the engine against the committed bundle.
//
//   tsx src/golden.ts [--no-sources]
//
// 1. Every quoted source value (inputs and expectations) is found on its EIA
//    PDF page: the text layer, or both cached OCR readings for scanned pages.
// 2. Positive fixtures: no check fails, and each expected limit matches within
//    its stated tolerance.
// 3. Negative fixtures: the named rule fails.
// Expectations marked `gap` are consultant figures the engine does not
// reproduce; they are reported, never tuned, and do not count as passes.
// This is a dev script (Node, reads .data); the engine itself stays pure.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { readOcrPage } from "../../rules/src/ocr.ts";
import { REPO_ROOT, manifestFiles, normalize } from "../../rules/src/text.ts";
import { evaluate } from "./evaluate.ts";
import type { Building, Bundle, Limits, Options, Plot, Result } from "./types.ts";

interface Cite {
  file: string; // manifest file id of the EIA report
  page: number; // PDF page
  quote: string; // text that must appear on that page
}
interface Expect {
  quantity: string; // a Limits key, "heightLimitAt:<distance>", or "check:<ruleId>:<field>"
  rule: string;
  expected: number;
  tol: number;
  cite: Cite[];
  derived?: string; // how the expected value follows from the quoted figures, when not printed as such
  gap?: string; // consultant figure the engine does not reproduce, and why
}
interface Fixture {
  id: string;
  kind: "positive" | "negative";
  description: string;
  extends?: string;
  plot: Plot;
  building: Building;
  options?: Options; // evaluate() options, e.g. the green-area basis the consultant used
  inputs?: { field: string; cite: Cite[]; note?: string }[];
  expect?: Expect[];
  failsOn?: string; // negative: the rule that must fail
}

const GOLDEN_DIR = path.join(REPO_ROOT, "packages/engine/golden");
const bundle = JSON.parse(readFileSync(path.join(REPO_ROOT, "packages/rules/bundle/bkk-2556-bma2569-p3.json"), "utf8")) as Bundle;
const checkSources = !process.argv.includes("--no-sources");

// ---- fixtures, with `extends` deep-merged (arrays replace) ----
const raw = new Map<string, Fixture>();
for (const f of readdirSync(GOLDEN_DIR).filter((x) => x.endsWith(".json")).sort()) {
  const fx = JSON.parse(readFileSync(path.join(GOLDEN_DIR, f), "utf8")) as Fixture;
  raw.set(fx.id, fx);
}
const merge = (a: unknown, b: unknown): unknown => {
  if (b === undefined) return a;
  if (Array.isArray(b) || typeof b !== "object" || b === null || typeof a !== "object" || a === null || Array.isArray(a)) return b;
  const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
  for (const [k, v] of Object.entries(b)) out[k] = merge(out[k], v);
  return out;
};
function resolve(id: string): Fixture {
  const f = raw.get(id)!;
  if (!f.extends) return f;
  const base = resolve(f.extends);
  return { ...f, plot: merge(base.plot, f.plot) as Plot, building: merge(base.building, f.building) as Building, options: merge(base.options, f.options) as Options | undefined, inputs: [...(base.inputs ?? []), ...(f.inputs ?? [])] };
}
const fixtures = [...raw.keys()].map(resolve).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "positive" ? -1 : 1));

// ---- 1. source quotes ----
const files = manifestFiles();
const PDFPAGE = path.join(REPO_ROOT, ".data/rules/.bin/pdfpage");
if (checkSources && !existsSync(PDFPAGE)) {
  mkdirSync(path.dirname(PDFPAGE), { recursive: true });
  execFileSync("swiftc", ["-O", path.join(REPO_ROOT, "packages/rules/src/pdfpage.swift"), "-o", PDFPAGE], { stdio: "inherit" });
}
const pageCache = new Map<string, string[]>();
function readings(file: string, page: number): { how: string; texts: string[] } {
  const key = `${file}#${page}`;
  const f = files.get(file);
  if (!f) throw new Error(`no manifest file ${file}`);
  if (!pageCache.has(key)) {
    const o = readOcrPage(f, page);
    if (o) pageCache.set(key, o.readings.map((r) => r.text));
    else pageCache.set(key, [execFileSync(PDFPAGE, ["text", path.join(REPO_ROOT, f.local_path), String(page)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 })]);
  }
  const texts = pageCache.get(key)!;
  return { how: readOcrPage(f, page) ? "OCR 2x+3x" : "text layer", texts };
}
let quoteFails = 0;
let quotes = 0;
const seen = new Set<string>();
if (checkSources) {
  for (const fx of fixtures) {
    const cites = [...(fx.inputs ?? []).flatMap((i) => i.cite), ...(fx.expect ?? []).flatMap((e) => e.cite)];
    for (const c of cites) {
      const key = `${c.file}#${c.page}#${c.quote}`;
      if (seen.has(key)) continue;
      seen.add(key);
      quotes++;
      const r = readings(c.file, c.page);
      const ok = r.texts.every((t) => normalize(t).includes(normalize(c.quote)));
      if (!ok) {
        quoteFails++;
        process.stdout.write(`SOURCE MISSING  ${c.file} pdf ${c.page} (${r.how}): "${c.quote}"\n`);
      }
    }
  }
  process.stdout.write(`Source quotes: ${quotes - quoteFails}/${quotes} found on their cited EIA pages\n\n`);
}

// ---- 2/3. engine runs ----
function quantity(res: Result, q: string): number | undefined {
  if (q.startsWith("heightLimitAt:")) return res.limits.heightLimitAt.find((h) => h.distance === Number(q.split(":")[1]))?.limit;
  if (q.startsWith("check:")) {
    const [, rule, field] = q.split(":");
    const c = res.checks.find((x) => x.ruleId === rule && x[field as "required"] !== undefined);
    return c?.[field as "required" | "actual"];
  }
  const parts = q.split(".");
  let v: unknown = res.limits;
  for (const p of parts) v = (v as Record<string, unknown>)?.[p];
  return typeof v === "number" ? v : undefined;
}

const rows: string[][] = [];
let pass = 0;
let fail = 0;
let gaps = 0;
const fmt = (x: number | undefined) => (x === undefined ? "—" : Number.isInteger(x) ? String(x) : String(Math.round(x * 10000) / 10000));
for (const fx of fixtures) {
  const res = evaluate(fx.plot, fx.building, bundle, fx.options);
  const fails = res.checks.filter((c) => c.status === "fail");
  if (fx.kind === "positive") {
    const ok = fails.length === 0;
    ok ? pass++ : fail++;
    rows.push([fx.id, "all checks", "no fail", fails.length ? `fails: ${[...new Set(fails.map((c) => c.ruleId))].join(", ")}` : `0 fail, ${res.checks.filter((c) => c.status === "warning").length} warning`, ok ? "PASS" : "FAIL"]);
  } else {
    const hit = fails.some((c) => c.ruleId === fx.failsOn);
    hit ? pass++ : fail++;
    const others = [...new Set(fails.map((c) => c.ruleId))].filter((r) => r !== fx.failsOn);
    rows.push([fx.id, fx.failsOn!, "fail", hit ? `fail${others.length ? ` (also: ${others.join(", ")})` : ""}` : `no fail on it; fails: ${others.join(", ") || "none"}`, hit ? "PASS" : "FAIL"]);
  }
  for (const e of fx.expect ?? []) {
    const actual = quantity(res, e.quantity);
    const within = actual !== undefined && Math.abs(actual - e.expected) <= e.tol + 1e-9;
    let result: string;
    if (e.gap) {
      gaps++;
      result = within ? "PASS (gap closed?)" : "GAP";
    } else {
      within ? pass++ : fail++;
      result = within ? "PASS" : "FAIL";
    }
    const src = e.cite.map((c) => `pdf ${c.page}`).join(", ");
    const basis = e.quantity === "minGreenArea" ? ` (${res.limits.greenAreaBasis})` : "";
    rows.push([fx.id, e.rule, `${e.quantity} = ${fmt(e.expected)} ±${e.tol} (${src})`, fmt(actual) + basis, result]);
  }
}

const widths = [0, 1, 2, 3, 4].map((i) => Math.max(...rows.map((r) => r[i].length), ["fixture", "rule", "expected", "actual", "result"][i].length));
const line = (r: string[]) => `| ${r.map((c, i) => c.padEnd(widths[i])).join(" | ")} |`;
process.stdout.write([line(["fixture", "rule", "expected", "actual", "result"]), `|${widths.map((w) => "-".repeat(w + 2)).join("|")}|`, ...rows.map(line)].join("\n") + "\n");
process.stdout.write(`\n${fixtures.length} fixtures (${fixtures.filter((f) => f.kind === "positive").length} positive, ${fixtures.filter((f) => f.kind === "negative").length} negative): ${pass} pass, ${fail} fail, ${gaps} documented gap(s)${checkSources ? `; ${quoteFails} source quote(s) missing` : ""}\n`);
process.exit(fail || quoteFails ? 1 : 0);
