// Reconciles a verified landmark's public figures with the rule engine. The
// golden fixture holds the approved EIA design and the consultant's figures,
// each with its page; the browser SDK replays the design from the same
// pinned rule bundle the plot tools use. Nothing here is computed from the map.
import { FixtureRoad, GoldenFixture, type BundleInfo, type Limits } from "@gm-bangkok/sdk";
import lifeFixture from "../../engine/golden/life-rama4-asoke.json";
import { ReconciledQuantity, enumValues } from "./enums";
import { loadRules } from "./rules";
import { ValidationCode, ValidationError, type ValidationIssue } from "./validate";

export interface ReconciledRow {
  quantity: ReconciledQuantity;
  label: string;
  unit: string;
  rule: string; // the rule id the fixture attributes the figure to
  published: number; // the EIA figure
  computed: number; // the engine's value for the approved design
  tolerance: number; // the fixture's stated precision
  page: number | null; // EIA PDF page of the quoted figure
}

const labels: { [Q in ReconciledQuantity]: { label: string; unit: string; read: (limits: Limits) => number | undefined } } = {
  [ReconciledQuantity.HeightLimit]: {
    label: "Height limit at the roof edge",
    unit: "m",
    read: (limits) => {
      // Every public-status case must give the same plane at the EIA's 60.59 m roof-point distance.
      const values = limits.heightLimitAt.filter((h) => h.distance === 60.59).map((h) => h.limit);
      return values.length && values.every((v) => v === values[0]) ? values[0] : undefined;
    },
  },
  [ReconciledQuantity.BaseFloorArea]: { label: "Base floor area (FAR 7)", unit: "m²", read: (limits) => limits.baseFloorArea },
  [ReconciledQuantity.MaxFloorArea]: { label: "Floor area with full bonus", unit: "m²", read: (limits) => limits.maxFloorAreaFullBonus },
  [ReconciledQuantity.RetentionForFullBonus]: { label: "Retention for full bonus", unit: "m³", read: (limits) => limits.retentionForFullBonusM3 },
  [ReconciledQuantity.MinOpenSpaceLand]: { label: "Open space, 30% of land", unit: "m²", read: (limits) => limits.minOpenSpaceLand },
  [ReconciledQuantity.MinGreenArea]: { label: "Minimum green area", unit: "m²", read: (limits) => limits.minGreenArea },
};

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// The fixture's expectation for each reconciled quantity. Every one must be present, numeric and cited.
function expectations(fixture: unknown) {
  const issues: ValidationIssue[] = [];
  const found = new Map<ReconciledQuantity, { expected: number; tol: number; rule: string; page: number | null }>();
  const expect = isObject(fixture) && Array.isArray(fixture.expect) ? fixture.expect : undefined;
  if (!expect || !isObject(fixture) || fixture.id !== GoldenFixture.LifeRama4Asoke)
    throw new ValidationError({ issues: [{ path: "golden", code: ValidationCode.WrongType, message: `must be the ${GoldenFixture.LifeRama4Asoke} fixture` }] });
  for (const quantity of enumValues(ReconciledQuantity)) {
    const path = `golden.expect[${quantity}]`;
    const entry = expect.filter(isObject).find((e) => e.quantity === quantity);
    if (!entry) {
      issues.push({ path, code: ValidationCode.Required, message: "is missing from the fixture" });
      continue;
    }
    const { expected, tol, rule, cite } = entry;
    if (typeof expected !== "number" || !Number.isFinite(expected) || typeof tol !== "number" || !(tol >= 0) || typeof rule !== "string") {
      issues.push({ path, code: ValidationCode.WrongType, message: "needs a finite expected value, a tolerance ≥ 0 and a rule id" });
      continue;
    }
    const first = Array.isArray(cite) ? cite[0] : undefined;
    const page = isObject(first) && typeof first.page === "number" ? first.page : null;
    found.set(quantity, { expected, tol, rule, page });
  }
  if (issues.length) throw new ValidationError({ issues });
  return found;
}

export async function reconcileLife(): Promise<{ rows: ReconciledRow[]; bundle: BundleInfo; approvedHeight: number }> {
  const expected = expectations(lifeFixture);
  const engine = await loadRules();
  const { plot, building, options } = lifeFixture;
  const evaluation = engine.evaluate({ plot, building, options });
  const rows = enumValues(ReconciledQuantity).map((quantity): ReconciledRow => {
    const { expected: published, tol: tolerance, rule, page } = expected.get(quantity)!;
    const { label, unit, read } = labels[quantity];
    const computed = read(evaluation.result.limits);
    if (computed === undefined) throw new Error(`The engine returned no ${quantity} for ${GoldenFixture.LifeRama4Asoke}.`);
    return { quantity, label, unit, rule, published, computed, tolerance, page };
  });
  return { rows, bundle: evaluation.bundle, approvedHeight: building.height };
}

// Rama IV's ROW from the district letter the EIA cites, as the golden fixture records it.
export function lifeConfirmedRow() {
  const rama = lifeFixture.plot.roads.find((road) => road.name === FixtureRoad.Rama4);
  if (!rama || !(rama.row > 0))
    throw new ValidationError({
      issues: [{ path: "golden.plot.roads", code: ValidationCode.Required, message: `needs ${FixtureRoad.Rama4} with a positive ROW` }],
    });
  return rama.row;
}

export const reconciles = (row: ReconciledRow) => Math.abs(row.computed - row.published) <= row.tolerance;
