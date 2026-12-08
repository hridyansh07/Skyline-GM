// Example (not a test): evaluates two golden fixtures through the SDK and
// prints what a UI checklist shows, then two inputs the SDK rejects.
//
//   pnpm --filter @gm-bangkok/sdk example
//
// Node reads the files here; the SDK itself only receives strings and objects.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { GoldenFixture, RuleEngine, RuleId, Sense, ValidationError } from "../src/index.ts";
import type { Evaluation } from "../src/index.ts";

const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const engine = new RuleEngine({ bundleJson: readFileSync(root("packages/rules/bundle/bkk-2556-bma2569-p3.json"), "utf8") });
const fixture = (id: GoldenFixture) =>
  JSON.parse(readFileSync(root(`packages/engine/golden/${id}.json`), "utf8")) as { plot: unknown; building: unknown; options: unknown };
const out = (s = "") => process.stdout.write(`${s}\n`);
const num = (x: number | undefined) => (x === undefined ? "—" : String(Math.round(x * 1000) / 1000));
const pct = (x: number) => `${Math.round(x * 10000) / 100}%`;

out(`Bundle ${engine.info.id}@${engine.info.version}, in force from ${engine.info.inForceFrom}`);
out(`sha256 ${engine.info.sha256}`);

function show(id: GoldenFixture, e: Evaluation): void {
  out(`\n=== ${id} ===`);
  out("status         category           rule                      required     actual       clause");
  for (const c of e.checklist) {
    out(
      `${c.status.padEnd(14)} ${c.category.padEnd(18)} ${c.ruleId.padEnd(25)} ${`${c.sense === undefined ? "" : c.sense === Sense.Max ? "≤ " : "≥ "}${num(c.required)}`.padEnd(12)} ${num(c.actual).padEnd(12)} ${c.citation.clause} (${c.citation.clauseTh})`,
    );
  }
  out("\nGoverning road per height-plane rule:");
  for (const g of e.governing) out(`  ${g.rule}${g.case ? ` [${g.case}]` : ""}: ${g.road}, ROW ${g.row} m (${g.reason}; nearest public road ${g.nearest})`);
  out(`\nBinding constraint (all numeric checks): ${e.binding ? `${e.binding.ruleId} at ${pct(e.binding.utilisation)}` : "none"}`);
  out(
    `Capacity binding constraint (floor area, height, open space): ${e.capacityBinding ? `${e.capacityBinding.ruleId} at ${pct(e.capacityBinding.utilisation)}` : "none"}`,
  );
}

for (const id of [GoldenFixture.FictCornerTower, GoldenFixture.LifeRama4Asoke]) show(id, engine.evaluate(fixture(id)));

// One rule's full citation, as a checklist row expands to.
const cite = engine.citation({ id: RuleId.Mr55Cl46 });
out(`\nCitation for ${RuleId.Mr55Cl46}: ${cite.instrument}, ${cite.clause} (${cite.clauseTh})${cite.amendedBy ? `, amended by ${cite.amendedBy}` : ""}`);
for (const t of cite.thai) out(`  Thai: ${t.replace(/\n/g, " ")}`);
out(`  English gloss (not authoritative): ${cite.glossEn}`);

// Two inputs the SDK rejects.
const life = fixture(GoldenFixture.LifeRama4Asoke) as {
  plot: { landArea: number; roads: Record<string, unknown>[]; cornerRoads: Record<string, unknown> };
  building: unknown;
  options: unknown;
};
const tryBad = (label: string, input: { plot: unknown; building: unknown; options: unknown }) => {
  try {
    engine.evaluate(input);
    out(`\n${label}: accepted (unexpected)`);
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    out(`\n${label}: ValidationError`);
    for (const i of e.issues) out(`  [${i.code}] ${i.path}: ${i.message}`);
  }
};
const noPublic = life.plot.roads.map((r, i) => {
  if (i !== 1) return r;
  const copy = { ...r };
  delete copy["public"];
  return copy;
});
tryBad("Soi Charoen Suk without a public status", { ...life, plot: { ...life.plot, roads: noPublic } });
tryBad("Negative land area and an unknown corner road", {
  ...life,
  plot: { ...life.plot, landArea: -8830, cornerRoads: { ...life.plot.cornerRoads, narrower: "Soi Charoen Sook" } },
});
