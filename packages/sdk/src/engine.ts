// The SDK entry point: one rule bundle, validated and hashed once, evaluated
// for any number of plot and building inputs.
import { CheckCategory, CheckStatus, ConstraintKind, Layer, Sense } from "./enums.ts";
import type { RuleId } from "./enums.ts";
import { bindingOf, evaluate } from "./evaluate.ts";
import { sha256Hex } from "./sha256.ts";
import type { Binding, Bundle, Check, Citation, HeightPlaneCase, Result, Rule } from "./types.ts";
import { ValidationCode, ValidationError, assertBundle, assertInputs } from "./validate.ts";

export interface BundleInfo {
  id: string;
  version: string;
  sha256: string; // of the bundle JSON text as given, UTF-8
  zone: string;
  title: string;
  inForceFrom: string;
}

// A rule's citation as a UI shows it. The Thai text is the authority; the
// English gloss is a summary and never authoritative.
export interface RuleCitation extends Citation {
  thai: string[]; // verbatim excerpts, one per contiguous run of the source
  glossEn: string;
  glossAuthoritative: false;
}

export interface ChecklistItem {
  ruleId: RuleId;
  title: string;
  layer: Layer;
  category: CheckCategory;
  status: CheckStatus;
  requirement: string;
  required?: number;
  actual?: number;
  sense?: Sense;
  utilisation?: number; // as in Binding, for evaluated numeric checks
  detail?: string;
  citation: RuleCitation;
}

export interface Evaluation {
  bundle: BundleInfo;
  checklist: ChecklistItem[]; // one item per engine check, in engine order
  governing: HeightPlaneCase[]; // governing road and reason per height-plane rule and public-status case
  binding: Binding | null; // the engine's binding constraint over every numeric check (unchanged)
  capacityBinding: Binding | null; // the same, over capacity checks only: floor area, height, open space
  result: Result; // the engine's full output
}

// Capacity checks limit how much can be built; minimum-dimension checks are
// fixed widths and distances that a design meets or not.
const CATEGORY: { [K in ConstraintKind]: CheckCategory } = {
  [ConstraintKind.FarBase]: CheckCategory.Capacity,
  [ConstraintKind.BonusRetention]: CheckCategory.Capacity,
  [ConstraintKind.BonusNotModelled]: CheckCategory.Capacity,
  [ConstraintKind.BonusCap]: CheckCategory.Capacity,
  [ConstraintKind.FarMaxBuildingControl]: CheckCategory.Capacity,
  [ConstraintKind.Osr]: CheckCategory.Capacity,
  [ConstraintKind.GreenArea]: CheckCategory.Capacity,
  [ConstraintKind.OpenSpaceOfLand]: CheckCategory.Capacity,
  [ConstraintKind.HeightPlane]: CheckCategory.Capacity,
  [ConstraintKind.Frontage]: CheckCategory.MinimumDimension,
  [ConstraintKind.BoundarySetback]: CheckCategory.MinimumDimension,
  [ConstraintKind.RoadSetback]: CheckCategory.MinimumDimension,
  [ConstraintKind.FrontOpenSpace]: CheckCategory.MinimumDimension,
  [ConstraintKind.UseProhibition]: CheckCategory.Permission,
  [ConstraintKind.CondoSizeTier]: CheckCategory.Permission,
  [ConstraintKind.RoadExceptionAccess]: CheckCategory.Permission,
  [ConstraintKind.Definition]: CheckCategory.Method,
  [ConstraintKind.StationDistanceMeasure]: CheckCategory.Method,
  [ConstraintKind.HeightPlaneWideRoad]: CheckCategory.Method,
  [ConstraintKind.HeightPlaneFlankingRoads]: CheckCategory.Method,
  [ConstraintKind.HeightPlaneCorner]: CheckCategory.Method,
  [ConstraintKind.RooftopStructureExclusion]: CheckCategory.Method,
};

export class RuleEngine {
  readonly bundle: Bundle;
  readonly info: BundleInfo;
  private readonly rules: Map<RuleId, Rule>;

  // `bundleJson` is the bundle file's text, so its sha256 is the file's.
  // With `expectedSha256`, a different bundle is rejected.
  constructor(options: { bundleJson: string; expectedSha256?: string }) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(options.bundleJson);
    } catch (e) {
      throw new ValidationError({ issues: [{ path: "bundle", code: ValidationCode.InvalidJson, message: e instanceof Error ? e.message : String(e) }] });
    }
    assertBundle(parsed);
    const sha256 = sha256Hex(options.bundleJson);
    if (options.expectedSha256 !== undefined && options.expectedSha256.toLowerCase() !== sha256)
      throw new ValidationError({
        issues: [{ path: "bundle", code: ValidationCode.BundleHashMismatch, message: `sha256 ${sha256}, expected ${options.expectedSha256}` }],
      });
    this.bundle = parsed;
    this.info = { id: parsed.id, version: parsed.version, sha256, zone: parsed.zone, title: parsed.title, inForceFrom: parsed.inForceFrom };
    this.rules = new Map(parsed.rules.map((r): [RuleId, Rule] => [r.id, r]));
  }

  rule(options: { id: RuleId }): Rule {
    const r = this.rules.get(options.id);
    if (!r) throw new Error(`rule ${options.id} is not in bundle ${this.info.id}@${this.info.version}`);
    return r;
  }

  citation(options: { id: RuleId }): RuleCitation {
    const r = this.rule(options);
    return { ...r.citation, thai: r.thai.map((e) => e.text), glossEn: r.gloss.en, glossAuthoritative: false };
  }

  // Validates the inputs (throws ValidationError listing every problem), then
  // evaluates them. Inputs are typed `unknown` because they come from UI
  // state or JSON; nothing is defaulted.
  evaluate(input: { plot: unknown; building: unknown; options: unknown }): Evaluation {
    assertInputs(input);
    const result = evaluate(input.plot, input.building, this.bundle, input.options);
    const category = (c: Check) => CATEGORY[this.rule({ id: c.ruleId }).constraint.kind];
    const checklist = result.checks.map((c): ChecklistItem => {
      const r = this.rule({ id: c.ruleId });
      const item: ChecklistItem = {
        ruleId: c.ruleId,
        title: r.title,
        layer: r.layer,
        category: category(c),
        status: c.status,
        requirement: c.requirement,
        citation: this.citation({ id: c.ruleId }),
      };
      if (c.required !== undefined) item.required = c.required;
      if (c.actual !== undefined) item.actual = c.actual;
      if (c.sense !== undefined) item.sense = c.sense;
      const u = bindingOf([c]);
      if (u) item.utilisation = u.utilisation;
      if (c.detail !== undefined) item.detail = c.detail;
      return item;
    });
    return {
      bundle: this.info,
      checklist,
      governing: result.limits.heightPlane,
      binding: result.binding,
      capacityBinding: bindingOf(result.checks.filter((c) => category(c) === CheckCategory.Capacity)),
      result,
    };
  }
}
