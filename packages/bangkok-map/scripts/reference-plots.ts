import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { GoldenFixture, RuleEngine, ValidationCode, ValidationError, type Building, type Options, type Plot, type Road } from "@gm-bangkok/sdk";
import Polygon from "ol/geom/Polygon.js";
import { point, readContext } from "../src/context";
import { BuildingType } from "../src/enums";
import { PlotSdkAdapter, type PlotOverrides } from "../src/plot-sdk";
import { lifeReference, referenceCases } from "../src/reference-replay";
import { parseContext } from "../src/validate";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const json = (path: string): unknown => JSON.parse(read(path));
const snapshot = read("../public/assets/2d/zone-context.geojson");
const { files } = json("../public/assets/snapshot.json") as { files: Record<string, { sha256: string }> };
const snapshotSha256 = createHash("sha256").update(snapshot).digest("hex");
assert.equal(snapshotSha256, files["2d/zone-context.geojson"]?.sha256);
const context = parseContext({ json: JSON.parse(snapshot) });
const features = readContext(context);
const adapter = new PlotSdkAdapter({ context, features, snapshotSha256 });
const rulePath = "../../rules/bundle/bkk-2556-bma2569-p3.json";
const bundleJson = read(rulePath);
const expectedSha256 = read(`${rulePath}.sha256`).trim();
const engine = new RuleEngine({ bundleJson, expectedSha256 });
assert.throws(
  () => new RuleEngine({ bundleJson: bundleJson + " ", expectedSha256 }),
  (error: unknown) => error instanceof ValidationError && error.issues.some((issue) => issue.code === ValidationCode.BundleHashMismatch),
);

type Golden = { plot: Plot; building: Building; options: Options; expect: { quantity: string; expected: number | string; tol: number }[] };
const golden = (id: GoldenFixture) => json(`../../engine/golden/${id}.json`) as Golden;
const life = golden(GoldenFixture.LifeRama4Asoke);
const fixture = json(`../fixtures/${GoldenFixture.LifeRama4Asoke}-map.json`) as {
  basis: string;
  footprintId: string;
  rama4Id: string;
  soiId: string;
  plot: number[][];
};
const polygon = new Polygon([fixture.plot]);
const footprint = features.find((f) => f.getId() === fixture.footprintId)?.getGeometry();
assert(footprint instanceof Polygon, "Life must use the actual mapped OSM footprint");
const sourcePoint = life.building.heightPoints![0]!;
const [rama, soi] = life.plot.roads as [Road, Road];
assert(life.plot.cornerRoads);
const { use, heightPoints, ...design } = life.building;
const buildingType = BuildingType.Condo;
const drawn = { polygon, buildingType };
const all = adapter.derive({ ...drawn, footprint });
assert(
  all.cornerCandidates.some((ids) => ids.includes(fixture.rama4Id) && ids.includes(fixture.soiId)),
  "discover the Life corner before overrides",
);
assert(all.flankingRoads.value?.narrower === "road-95841-0" && all.flankingRoads.value.wider === all.roads.find((r) => r.id === fixture.rama4Id)?.name.value);
assert(all.flankingRoads.value.spacing > 100 && all.flankingRoads.value.buildingWidthAlongWider > 75, "derive opposing-road spacing and footprint projection");
const { footprint: expectedFootprintArea, ...designWithoutArea } = design;
const rawOptions = { ...drawn, design: { building: designWithoutArea, footprint: footprint.getCoordinates()[0]!.map(point) } };
assert.throws(
  () => adapter.build(rawOptions),
  (error: unknown) => error instanceof ValidationError && error.issues.some((issue) => issue.path === "overrides.roads[road-96680-0].row"),
);
// Only for comparison to the EIA scope. Keep the unmatched centrelines in the raw report.
const exclusions = { "road-95841-0": { include: false }, "road-96680-0": { include: false } };
const raw = adapter.build({ ...rawOptions, overrides: { roads: exclusions } });
const a = raw.provenance.roads.findIndex((r) => r.ids.includes(fixture.rama4Id));
const b = raw.provenance.roads.findIndex((r) => r.ids.includes(fixture.soiId));
assert(a >= 0 && b >= 0, "discover both Life roads without forcing selection");
const mapRama = raw.input.plot.roads[a]!;
const mapSoi = raw.input.plot.roads[b]!;
assert(Math.abs(mapRama.row - 21.6) <= 0.1 && Math.abs(mapRama.row - rama.row) > 8, "flag the surveyed/legal ROW difference");
assert(raw.input.plot.cornerRoads?.narrower === mapSoi.name && raw.input.plot.cornerRoads.wider === mapRama.name, "discover the Life corner");
assert.equal(raw.input.plot.flankingRoads, undefined);
assert(
  raw.input.plot.stationDistanceM !== null && raw.input.plot.stationDistanceM < 500 && raw.provenance.stationDistanceM.source.featureIds.includes("station-92"),
);

let matches = 0,
  differences = 0;
function compare(field: string, map: unknown, expected: unknown, tolerance: number, reason: string) {
  const same = typeof map === "number" && typeof expected === "number" ? Math.abs(map - expected) <= tolerance : map === expected;
  if (same) matches++;
  else differences++;
  const fmt = (v: unknown) => (typeof v === "number" ? Number(v.toFixed(3)) : (v ?? "none"));
  console.log(`${same ? "MATCH" : "DIFF "} ${field}: ${fmt(map)} / ${fmt(expected)} (tol ${tolerance})${same ? "" : `; ${reason}`}`);
}
console.log(`Life Rama 4–Asoke | context ${snapshotSha256}\n${fixture.basis}`);
compare("zone", raw.input.plot.zone, life.plot.zone, 0, "enacted zone must match");
compare(
  "adjacent road count",
  all.roads.length,
  life.plot.roads.length,
  0,
  "road-95841-0 touches the proxy near its north-east edge; unmeasured road-96680-0 crosses the mapped building. Neither is an EIA frontage road; explicitly excluded from the two-road comparison.",
);
console.log(
  `MAP PAIRS: ${all.cornerCandidates.length} corner candidates; cl.45 candidate road-95841-0 / ${fixture.rama4Id}, ${all.flankingRoads.value.spacing.toFixed(2)} m spacing, ${all.flankingRoads.value.buildingWidthAlongWider.toFixed(2)} m footprint span. Unmeasured ROW rejected.`,
);
compare("land area m²", raw.input.plot.landArea, life.plot.landArea, 1, "drawn proxy vs 43 authorized deeds");
for (const [label, map, eia, i] of [
  [rama.name, mapRama, rama, a],
  [soi.name, mapSoi, soi, b],
] as const) {
  const p = raw.provenance.roads[i]!;
  console.log(`ROAD ${label}: ${p.ids.join(", ")} / ${map.name}; BMA width attribute ${p.bma_width_m.map((v) => v.value ?? "missing").join(", ")}`);
  compare(`${label} ROW m`, map.row, eia.row, 0.05, "surveyed surface estimate vs confirmed ROW");
  compare(`${label} public`, map.public, eia.public, 0, "snapshot has no public-status layer");
  compare(
    `${label} frontage m`,
    map.frontage,
    eia.frontage,
    0.05,
    "map contact measures the proxy boundary; the golden uses approved frontage and enters 0 for the soi",
  );
  compare(`${label} setback m`, map.buildingSetback, eia.buildingSetback, 0.1, "OSM footprint and estimated near boundary vs the EIA elevation/side setback");
  compare(
    `${label} onward ROW m`,
    map.connectsToRow,
    eia.connectsToRow,
    0.05,
    `mapped junction suggestion ${p.onwardSuggestion.value ?? "none"} m cannot establish public continuity`,
  );
}
compare(
  "cl.46 pair (EIA scope)",
  `${raw.input.plot.cornerRoads.narrower === mapSoi.name ? soi.name : "other"} / ${raw.input.plot.cornerRoads.wider === mapRama.name ? rama.name : "other"}`,
  `${life.plot.cornerRoads.narrower} / ${life.plot.cornerRoads.wider}`,
  0,
  "pair must resolve to both reference road IDs",
);
compare(
  "cl.46 footprint span m",
  raw.input.plot.cornerRoads.buildingLengthAlongNarrower,
  life.plot.cornerRoads.buildingLengthAlongNarrower,
  0.1,
  "OSM outline projection vs EIA grid dimension T–A",
);
compare(
  "cl.45 pair",
  all.flankingCandidates.length,
  life.plot.flankingRoads ? 1 : 0,
  0,
  "the opposing northern map candidate is not in the approved road list",
);
compare(
  "station distance m",
  raw.input.plot.stationDistanceM,
  life.plot.stationDistanceM,
  0.1,
  "plot to station point; EIA gives only within 500 m, encoded at the limit",
);
compare("use", raw.input.building.use, use, 0, "editor condo use mapping must match");
compare("green-area basis", raw.input.options.greenAreaBasis, life.options.greenAreaBasis, 0, "adapter default is actual; EIA used base");
compare("building footprint m²", raw.input.building.footprint, expectedFootprintArea, 1, "mapped OSM outline vs approved footprint");
console.log("Other building dimensions supplied by the golden design. No cadastral or approved roof point can be derived from the snapshot.");

const nearRama = point(footprint.getCoordinates()[0]!.reduce((x, y) => (y[1]! < x[1]! ? y : x)));
const geometryOnly = adapter.build({
  ...rawOptions,
  overrides: { roads: { ...exclusions, [fixture.rama4Id]: { row: rama.row, public: rama.public } } },
  design: { ...rawOptions.design, roofPoints: [{ coordinate: nearRama, height: heightPoints?.[0]?.height }] },
});
for (const [map, eia] of [
  [mapRama, rama],
  [mapSoi, soi],
] as const) {
  compare(
    `${eia.name} height-point distance m`,
    geometryOnly.input.building.heightPoints?.[0]?.distances[map.name],
    sourcePoint.distances[eia.name],
    0.1,
    "mapped footprint point vs the EIA heli-deck section",
  );
}
const geometryLimits = engine.evaluate(geometryOnly.input).result.limits.heightLimitAt.map((p) => p.limit);
const limit = life.expect.find((entry) => entry.quantity === "heightLimitAt:60.59")!;
assert(
  geometryLimits.length > 0 && geometryLimits.every((value) => Math.abs(value - Number(limit.expected)) > limit.tol),
  "ROW alone cannot supply the EIA roof point",
);
console.log(
  `MAP + ${rama.row} m ROW: ${geometryLimits.map((n) => n.toFixed(2)).join(", ")} m at a mapped footprint point. This is not the approved roof measurement.`,
);

const evaluate = (input: Parameters<RuleEngine["evaluate"]>[0]) => engine.evaluate(input);
const lifeHandoff = adapter.prepare({ ...lifeReference.source, buildingType, evaluate });
async function replay(row?: number) {
  const overrides: PlotOverrides = {
    ...lifeReference.overrides,
    roads: { ...lifeReference.overrides.roads, [fixture.rama4Id]: { ...rama, row } },
  };
  return (await lifeHandoff.evaluate({ ...lifeReference, overrides })).evaluation.result.limits.heightLimitAt;
}
const estimated = await replay(),
  confirmed = await replay(rama.row);
assert(confirmed.length === 2 && confirmed.every((item) => item.road === rama.name && Math.abs(item.limit - Number(limit.expected)) <= limit.tol));
assert(estimated.length === 2 && estimated.every((item) => item.road === rama.name && Math.abs(item.limit - Number(limit.expected)) > limit.tol));
console.log(
  `EIA REPLAY (approved ${sourcePoint.distances[rama.name]} m roof-point distance and other EIA inputs): ${mapRama.row} m ROW → ${estimated[0]!.limit.toFixed(2)} m; ${rama.row} m override → ${confirmed[0]!.limit.toFixed(2)} m (both public cases, ±${limit.tol} m).`,
);

console.log(`${matches} within tolerance, ${differences} explained map/EIA differences; tampered bundle rejected.`);
console.log("\n| Fixture | Value | Expected | Actual | Result |\n| --- | --- | --- | --- | --- |");
let passed = 0;
for (const reference of referenceCases) {
  const sdk = adapter.prepare({ ...reference.source, buildingType: reference.buildingType, evaluate });
  const { evaluation, input, provenance } = await sdk.evaluate(reference);
  const { plot: approvedPlot, building: approvedBuilding, options: approvedOptions } = golden(reference.id);
  // Map discovery order is independent of the EIA road list. Compare the
  // measurements by name without changing the order sent to the SDK.
  const byName = (a: Road, b: Road) => a.name.localeCompare(b.name);
  assert.deepEqual(JSON.parse(JSON.stringify({ ...input, plot: { ...input.plot, roads: input.plot.roads.slice().sort(byName) } })), {
    plot: { ...approvedPlot, roads: approvedPlot.roads.slice().sort(byName) },
    building: approvedBuilding,
    options: approvedOptions,
  });
  if ("measurements" in reference.source) assert.notEqual(input.plot.zone.toString(), context.zoneCode.toString());
  else assert.equal(provenance.roads.find(({ ids }) => ids.includes(fixture.rama4Id))?.row.derived?.value, mapRama.row);
  const rows = reference.compare(evaluation.result);
  for (const row of rows) {
    const actual = typeof row.actual === "number" ? String(Number(row.actual.toFixed(4))) : (row.actual ?? "—");
    console.log(`| ${reference.label} | ${row.quantity} | ${row.expected} | ${actual} | ${row.result} |`);
    if (row.result === "PASS") passed++;
  }
  assert(!rows.some(({ result }) => result === "FAIL"), `${reference.id}: unexpected golden differences`);
}
console.log(`\n${passed} expectations matched across 3 adapter replays (1 map proxy, 2 measurement-only).`);
