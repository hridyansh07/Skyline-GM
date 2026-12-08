// Rule bundle schema and engine inputs/outputs. Pure data types: the engine
// has no runtime dependencies and runs in a browser.

export type Layer = "zone" | "road" | "transit" | "use-size" | "bonus" | "building-control";

// Where a rule's Thai text was read. Each excerpt is one contiguous run of the
// source on one page; a rule spanning pages has one excerpt per page.
export interface Excerpt {
  file: string; // manifest file id
  sha256: string; // manifest sha256 of that file
  page: number; // 1-based PDF page
  printedPage?: string; // page number printed on the gazette page
  text: string; // verbatim Thai, source line breaks kept
  read: "text-layer" | "ocr"; // which reading the check compares against
  // OCR misreadings settled by viewing the rendered page image. The check
  // accepts a reading that differs from `text` only by these substitutions.
  adjudications?: { ocr: string; text: string; evidence: string }[];
}

export interface Citation {
  instrument: string; // e.g. "Bangkok Comprehensive Plan B.E. 2556 (MR), as amended by BMA Ordinance 2569"
  clause: string; // e.g. "cl.20 para 2 item (9)"
  clauseTh: string; // e.g. "ข้อ ๒๐ วรรคสอง (๙)"
  amendedBy?: string; // instrument and clause that gave the text now in force
}

export interface Rule {
  id: string;
  layer: Layer;
  title: string;
  applies: Applicability;
  constraint: Constraint;
  citation: Citation;
  thai: Excerpt[];
  gloss: { en: string; authoritative: false };
  notes?: string[];
}

export interface Applicability {
  uses?: Use[]; // omitted: every use
  highRiseOrExtraLarge?: boolean; // MR 33 scope (cl.1 definitions)
  notDetachedOrTwinHouse?: boolean; // plan cl.20 para 3 scope
}

export type Use = "condominium" | "other";

export type Constraint =
  | { kind: "definition"; defines: string[] }
  | { kind: "use-prohibition"; prohibited: string; evaluated: false }
  | { kind: "condo-size-tier"; baseMaxArea: number; tiers: { aboveArea: number; upToArea: number | null; minRow: number; stationWithinM: number }[] }
  | { kind: "road-exception-access"; bands: { minRow: number; minSide: number; otherEndMinRow: number; plotWithinM: number }[] }
  | { kind: "station-distance-measure"; from: "platform-edge" }
  | { kind: "far-base"; ratio: number }
  | { kind: "osr"; minPercentOfFloorArea: number }
  | { kind: "green-area"; percentOfMinOpenSpace: number }
  | { kind: "bonus-retention"; landAreaPerM3: number; percentPerStep: number; maxPercent: number }
  | { kind: "bonus-not-modelled"; maxPercent: number; requires: string }
  | { kind: "bonus-cap"; maxPercent: number }
  | { kind: "far-max-building-control"; ratio: number }
  | { kind: "frontage"; tiers: { floorAreaUpTo: number | null; minSide: number; minRow: number; connectMinRow: number }[]; accessStripMinWidth: number }
  | { kind: "boundary-setback"; min: number }
  | { kind: "open-space-of-land"; minPercent: number }
  | { kind: "height-plane"; slope: number; rooftopStructuresExcluded: boolean }
  | { kind: "height-plane-wide-road"; slope: number; minRoadWidth: number; withinM: number; minAccessWidth: number }
  | { kind: "height-plane-flanking-roads"; slope: number; maxRoadSpacing: number; maxWidthAlongWider: number }
  | { kind: "height-plane-corner"; slope: number; maxLengthAlongNarrower: number }
  | { kind: "rooftop-structure-exclusion" }
  | {
      kind: "road-setback";
      narrowRoadBelow: number; // para 1: roads narrower than this…
      narrowFromCentre: number; // …need this distance from the road centre line
      // para 2, first matching band wins; bounds in metres of ROW
      bands: { rowBelow?: number; rowAtMost?: number; fromCentre?: number; fractionOfRow?: number; fromBoundary?: number }[];
    }
  | { kind: "front-open-space"; minWidth: number; minWidthOver3Floors: number; minLengthPerimeterFraction: number; internalRoadMinWidth: number };

export interface AmendmentReview {
  file: string;
  instrument: string;
  amends: string;
  touchesRulesUsed: boolean;
  result: string;
}

export interface Bundle {
  id: string;
  version: string;
  zone: string;
  title: string;
  inForceFrom: string;
  sources: { file: string; sha256: string; role: string }[];
  amendmentReview: AmendmentReview[];
  subZoneCheck: string;
  rules: Rule[];
}

// ---- Inputs ----

// Whether a road is a public road (ถนนสาธารณะ). Only public roads set the
// height plane; "unknown" roads are evaluated both ways.
export type PublicStatus = true | false | "unknown";

export interface Road {
  name: string; // unique within the plot; height points and road pairs refer to it
  row: number; // right-of-way width, m (law text governs; GIS can be wrong)
  public: PublicStatus; // required, no default
  frontage: number; // length of the plot side on this road, m (0 if the plot does not touch it)
  connectsToRow?: number; // ROW of the other public road this one runs on to without a break
  buildingSetback?: number; // nearest building line to this road's near boundary, m; ranks roads for the height plane
}

export interface Plot {
  zone: string; // e.g. "พ.3-27"
  landArea: number; // m²
  roads: Road[];
  stationDistanceM: number | null; // from the station platform edge (plan cl.37); null = no station
  // MR 55 cl.45: the building stands between two unequal public roads.
  flankingRoads?: { narrower: string; wider: string; spacing: number; buildingWidthAlongWider: number };
  // MR 55 cl.46: the building stands at the corner of two unequal public roads.
  cornerRoads?: { narrower: string; wider: string; buildingLengthAlongNarrower: number };
  wideRoad?: { row: number; distanceM: number; accessWidth: number }; // BMA 2544 cl.49 para 2
}

export interface HeightPoint {
  label?: string;
  // Horizontal distance from the point to each road's near boundary, m, keyed
  // by road name. The engine picks the governing road; a point without a
  // distance to it is reported as not evaluated, never guessed.
  distances: Record<string, number>;
  height?: number; // above road or ground level, m; omit to get the limit only
  rooftopStructure?: boolean; // a separate structure on the roof (MR 68 cl.3)
}

export interface Building {
  use: Use;
  floorArea: number; // total floor area counted for FAR, all floors, all buildings, m²
  height: number; // ground to roof deck, m (MR 33 high-rise test)
  floors: number;
  footprint: number; // building coverage, m²
  openSpace?: number; // m²; default landArea − footprint
  greenArea?: number; // permeable planted area, m²
  retentionM3: number; // rainwater retention provided (plan cl.55)
  minBoundarySetback?: number; // outermost part to neighbours' land or public road, m (MR 33 cl.4)
  fireAccessWidth?: number; // clear strip from the frontage road to the building, m (MR 33 cl.2 para 3)
  frontOpenSpace?: { width: number; length: number; perimeter: number }; // BMA 2544 cl.52(6)
  heightPoints?: HeightPoint[];
}

// Floor area the minimum green area (plan cl.20 para 3 (2)) is computed on:
// actual floor area, or base floor area (min(actual, land × FAR)). The
// consultants differ: Knightsbridge uses actual, Life and Niche use base.
export type GreenAreaBasis = "actual-floor-area" | "base-floor-area";

export interface Options {
  greenAreaBasis?: GreenAreaBasis; // default "actual-floor-area"
}

// ---- Outputs ----

export type Status = "pass" | "fail" | "not-evaluated" | "warning";

export interface Check {
  ruleId: string;
  status: Status;
  requirement: string;
  required?: number;
  actual?: number;
  sense?: "max" | "min";
  detail?: string;
}

export interface Limits {
  baseFloorArea: number; // land × FAR
  maxFloorAreaFullBonus: number; // with the +20% combined cap
  maxFloorAreaProvidedBonus: number; // with the bonus the provided retention earns
  bonusPercentProvided: number;
  bonusPercentNeeded: number; // bonus the design's floor area uses
  retentionForFullBonusM3: number;
  retentionForDesignM3: number;
  minOpenSpaceOsr: number; // on actual floor area
  minOpenSpaceLand: number; // 30% of land
  minOpenSpace: number;
  minGreenArea: number; // on the floor area `greenAreaBasis` names
  greenAreaBasis: GreenAreaBasis;
  heightPlane: HeightPlaneCase[]; // one per plane rule and public-status case
  heightLimitAt: { case: string; road: string; distance: number; limit: number; label?: string }[]; // MR 55 cl.44 plane at each height point
  minBoundarySetback: number;
  roadSetbacks: { road: string; required: number; measuredFrom: "boundary" | "centre" }[];
  frontage: { minSide: number; minRow: number; connectMinRow: number; accessStrip: number } | null;
  frontOpenSpace: { minWidth: number; minLength: number } | null;
}

export type GoverningReason = "cl.44 nearest public road" | "cl.45 flanking roads" | "cl.46 corner" | "BMA cl.49 para 2";

// The road a plane rule measures from, as the engine derives it.
export interface HeightPlaneCase {
  rule: string; // mr55.cl44 or bma2544.cl49
  case: string; // "" without unknown roads; else "unknown roads as public" / "unknown roads as not public"
  road: string; // governing road (its opposite boundary is the baseline)
  row: number; // ROW used (cl.49 para 2 substitutes the wide road's)
  reason: GoverningReason;
  nearest: string; // nearest public road, before cl.45/46
  ignoredNonPublic: string[];
}

export interface Result {
  bundle: string;
  applicable: string[];
  limits: Limits;
  checks: Check[];
  binding: { ruleId: string; utilisation: number } | null;
}
