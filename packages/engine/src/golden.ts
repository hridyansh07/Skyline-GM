// Golden fixtures: the three approved reference buildings and negative cases
// derived from them, run through the SDK (@gm-bangkok/sdk RuleEngine, which
// validates every input) against the committed bundle.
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
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../../rules/src/text.ts";
import { type Cite, findQuote } from "./sources.ts";
import { GoldenFixture, RuleEngine } from "../../sdk/src/index.ts";
import type { Building, Options, Plot, Result } from "../../sdk/src/index.ts";

interface Expect {
  quantity: string; // a Limits key, "heightLimitAt:<distance>", "check:<ruleId>:<field>", or "governing:<ruleId>" (text)
  rule: string;
  expected: number | string;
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
  options: Options; // evaluate() options, e.g. the green-area basis the consultant used
  inputs?: { field: string; cite: Cite[]; note?: string }[];
  expect?: Expect[];
  failsOn?: string; // negative: the rule that must fail
  warnsOn?: string; // negative: the rule that must give a warning and no fail
  allowWarnings?: boolean; // positive: warnings do not fail the fixture
}

const GOLDEN_DIR = path.join(REPO_ROOT, "packages/engine/golden");
const engine = new RuleEngine({ bundleJson: readFileSync(path.join(REPO_ROOT, "packages/rules/bundle/bkk-2556-bma2569-p3.json"), "utf8") });
const checkSources = !process.argv.includes("--no-sources");

// ---- fixtures, with `extends` deep-merged (arrays replace) ----
const raw = new Map<string, Fixture>();
for (const f of readdirSync(GOLDEN_DIR)
  .filter((x) => x.endsWith(".json"))
  .sort()) {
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
  return {
    ...f,
    plot: merge(base.plot, f.plot) as Plot,
    building: merge(base.building, f.building) as Building,
    options: merge(base.options, f.options) as Options,
    inputs: [...(base.inputs ?? []), ...(f.inputs ?? [])],
  };
}
// The SDK's GoldenFixture enum must list exactly the fixture files.
const listed = Object.values(GoldenFixture).sort();
const onDisk = [...raw.keys()].sort();
if (listed.join("\n") !== onDisk.join("\n")) {
  process.stdout.write(
    `GoldenFixture enum out of date: only in enum ${listed.filter((x) => !raw.has(x)).join(", ") || "none"}; only on disk ${onDisk.filter((x) => !listed.includes(x as GoldenFixture)).join(", ") || "none"}\n`,
  );
  process.exit(1);
}
const fixtures = [...raw.keys()].map(resolve).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "positive" ? -1 : 1));

// ---- 1. source quotes ----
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
      const r = findQuote(c);
      if (!r.ok) {
        quoteFails++;
        process.stdout.write(`SOURCE MISSING  ${c.file} pdf ${c.page} (${r.how}): "${c.quote}"\n`);
      }
    }
  }
  process.stdout.write(`Source quotes: ${quotes - quoteFails}/${quotes} found on their cited EIA pages\n\n`);
}

// ---- 2/3. engine runs ----
function quantity(res: Result, q: string): number | string | undefined {
  if (q.startsWith("heightLimitAt:")) {
    // Every public-status case must give the same limit at that distance.
    const ls = [...new Set(res.limits.heightLimitAt.filter((h) => h.distance === Number(q.split(":")[1])).map((h) => h.limit))];
    return ls.length === 1 ? ls[0] : undefined;
  }
  if (q.startsWith("governing:")) {
    const rule = q.slice("governing:".length);
    return res.limits.heightPlane
      .filter((h) => h.rule === rule)
      .map((h) => `${h.case ? `${h.case}: ` : ""}${h.road} (${h.reason})`)
      .join("; ");
  }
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
const fmt = (x: number | string | undefined) =>
  x === undefined ? "—" : typeof x === "string" ? x : Number.isInteger(x) ? String(x) : String(Math.round(x * 10000) / 10000);
for (const fx of fixtures) {
  const res = engine.evaluate({ plot: fx.plot, building: fx.building, options: fx.options }).result;
  const fails = res.checks.filter((c) => c.status === "fail");
  if (fx.kind === "positive") {
    const warns = res.checks.filter((c) => c.status === "warning");
    const ok = fails.length === 0 && (fx.allowWarnings || warns.length === 0);
    if (ok) pass++;
    else fail++;
    const got = fails.length
      ? `fails: ${[...new Set(fails.map((c) => c.ruleId))].join(", ")}`
      : warns.length
        ? `warnings: ${[...new Set(warns.map((c) => c.ruleId))].join(", ")}`
        : "0 fail, 0 warning";
    rows.push([fx.id, "all checks", fx.allowWarnings ? "no fail" : "no fail, no warning", got, ok ? "PASS" : "FAIL"]);
  } else if (fx.warnsOn) {
    const onRule = res.checks.filter((c) => c.ruleId === fx.warnsOn);
    const hit = onRule.some((c) => c.status === "warning") && !onRule.some((c) => c.status === "fail");
    if (hit) pass++;
    else fail++;
    rows.push([
      fx.id,
      fx.warnsOn,
      "warning, no fail",
      onRule
        .map((c) => c.status)
        .filter((x) => x !== "not-evaluated")
        .join(", ") || "none",
      hit ? "PASS" : "FAIL",
    ]);
  } else {
    const hit = fails.some((c) => c.ruleId === fx.failsOn);
    if (hit) pass++;
    else fail++;
    const others = [...new Set(fails.map((c) => c.ruleId))].filter((r) => r !== fx.failsOn);
    rows.push([
      fx.id,
      fx.failsOn!,
      "fail",
      hit ? `fail${others.length ? ` (also: ${others.join(", ")})` : ""}` : `no fail on it; fails: ${others.join(", ") || "none"}`,
      hit ? "PASS" : "FAIL",
    ]);
  }
  for (const e of fx.expect ?? []) {
    const actual = quantity(res, e.quantity);
    const within = typeof e.expected === "string" ? actual === e.expected : typeof actual === "number" && Math.abs(actual - e.expected) <= e.tol + 1e-9;
    let result: string;
    if (e.gap) {
      gaps++;
      result = within ? "PASS (gap closed?)" : "GAP";
    } else {
      if (within) pass++;
      else fail++;
      result = within ? "PASS" : "FAIL";
    }
    const src = e.cite.map((c) => `pdf ${c.page}`).join(", ");
    const basis = e.quantity === "minGreenArea" ? ` (${res.limits.greenAreaBasis})` : "";
    rows.push([
      fx.id,
      e.rule,
      `${e.quantity} = ${fmt(e.expected)}${typeof e.expected === "number" ? ` ±${e.tol}` : ""}${src ? ` (${src})` : ""}`,
      fmt(actual) + basis,
      result,
    ]);
  }
}

const widths = [0, 1, 2, 3, 4].map((i) => Math.max(...rows.map((r) => r[i].length), ["fixture", "rule", "expected", "actual", "result"][i].length));
const line = (r: string[]) => `| ${r.map((c, i) => c.padEnd(widths[i])).join(" | ")} |`;
process.stdout.write(
  [line(["fixture", "rule", "expected", "actual", "result"]), `|${widths.map((w) => "-".repeat(w + 2)).join("|")}|`, ...rows.map(line)].join("\n") + "\n",
);
process.stdout.write(
  `\n${fixtures.length} fixtures (${fixtures.filter((f) => f.kind === "positive").length} positive, ${fixtures.filter((f) => f.kind === "negative").length} negative): ${pass} pass, ${fail} fail, ${gaps} documented gap(s)${checkSources ? `; ${quoteFails} source quote(s) missing` : ""}\n`,
);
process.exit(fail || quoteFails ? 1 : 0);
