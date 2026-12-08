// Rule bundle schema and engine inputs/outputs. Pure data types: the engine
// has no runtime dependencies and runs in a browser.
import type {
  CheckStatus,
  ConstraintKind,
  ExcerptRead,
  GoverningReason,
  GreenAreaBasis,
  Layer,
  MeasuredFrom,
  PublicStatus,
  PublicStatusCase,
  RuleId,
  Sense,
  SourceRole,
  Use,
} from "./enums.ts";
import type { ZoneArea } from "./catalog.ts";

// Where a rule's Thai text was read. Each excerpt is one contiguous run of the
// source on one page; a rule spanning pages has one excerpt per page.
export interface Excerpt {
  file: string; // manifest file id
  sha256: string; // manifest sha256 of that file
  page: number; // 1-based PDF page
  printedPage?: string; // page number printed on the gazette page
  text: string; // verbatim Thai, source line breaks kept
  read: ExcerptRead; // which reading the check compares against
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
  id: RuleId;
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

export type Constraint =
  | { kind: ConstraintKind.Definition; defines: string[] }
  | { kind: ConstraintKind.UseProhibition; prohibited: string; evaluated: false }
  | { kind: ConstraintKind.CondoSizeTier; baseMaxArea: number; tiers: { aboveArea: number; upToArea: number | null; minRow: number; stationWithinM: number }[] }
  | { kind: ConstraintKind.RoadExceptionAccess; bands: { minRow: number; minSide: number; otherEndMinRow: number; plotWithinM: number }[] }
  | { kind: ConstraintKind.StationDistanceMeasure; from: "platform-edge" }
  | { kind: ConstraintKind.FarBase; ratio: number }
  | { kind: ConstraintKind.Osr; minPercentOfFloorArea: number }
  | { kind: ConstraintKind.GreenArea; percentOfMinOpenSpace: number }
  | { kind: ConstraintKind.BonusRetention; landAreaPerM3: number; percentPerStep: number; maxPercent: number }
  | { kind: ConstraintKind.BonusNotModelled; maxPercent: number; requires: string }
  | { kind: ConstraintKind.BonusCap; maxPercent: number }
  | { kind: ConstraintKind.FarMaxBuildingControl; ratio: number }
  | {
      kind: ConstraintKind.Frontage;
      tiers: { floorAreaUpTo: number | null; minSide: number; minRow: number; connectMinRow: number }[];
      accessStripMinWidth: number;
    }
  | { kind: ConstraintKind.BoundarySetback; min: number }
  | { kind: ConstraintKind.OpenSpaceOfLand; minPercent: number }
  | { kind: ConstraintKind.HeightPlane; slope: number; rooftopStructuresExcluded: boolean }
  | { kind: ConstraintKind.HeightPlaneWideRoad; slope: number; minRoadWidth: number; withinM: number; minAccessWidth: number }
  | { kind: ConstraintKind.HeightPlaneFlankingRoads; slope: number; maxRoadSpacing: number; maxWidthAlongWider: number }
  | { kind: ConstraintKind.HeightPlaneCorner; slope: number; maxLengthAlongNarrower: number }
  | { kind: ConstraintKind.RooftopStructureExclusion }
  | {
      kind: ConstraintKind.RoadSetback;
      narrowRoadBelow: number; // para 1: roads narrower than this…
      narrowFromCentre: number; // …need this distance from the road centre line
      // para 2, first matching band wins; bounds in metres of ROW
      bands: { rowBelow?: number; rowAtMost?: number; fromCentre?: number; fractionOfRow?: number; fromBoundary?: number }[];
    }
  | { kind: ConstraintKind.FrontOpenSpace; minWidth: number; minWidthOver3Floors: number; minLengthPerimeterFraction: number; internalRoadMinWidth: number };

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
  sources: { file: string; sha256: string; role: SourceRole }[];
  amendmentReview: AmendmentReview[];
  subZoneCheck: string;
  rules: Rule[];
}

// ---- Inputs ----

export interface Road {
  name: string; // unique within the plot; height points and road pairs refer to it
  row: number; // right-of-way width, m (law text governs; GIS can be wrong)
  public: PublicStatus; // required, no default
  frontage: number; // length of the plot side on this road, m (0 if the plot does not touch it)
  connectsToRow: number | null; // ROW of the other public road this one runs on to without a break; null = none known
  buildingSetback?: number; // nearest building line to this road's near boundary, m; ranks roads for the height plane
}

export interface Plot {
  zone: ZoneArea; // e.g. "พ.3-27"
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
  openSpace: number; // uncovered open space on the land, m² (landArea − footprint when nothing else covers it)
  greenArea?: number; // permeable planted area, m²
  retentionM3: number; // rainwater retention provided (plan cl.55)
  minBoundarySetback?: number; // outermost part to neighbours' land or public road, m (MR 33 cl.4)
  fireAccessWidth?: number; // clear strip from the frontage road to the building, m (MR 33 cl.2 para 3)
  frontOpenSpace?: { width: number; length: number; perimeter: number }; // BMA 2544 cl.52(6)
  heightPoints?: HeightPoint[];
}

export interface Options {
  greenAreaBasis: GreenAreaBasis; // required: the consultants differ
}

// ---- Outputs ----

export interface Check {
  ruleId: RuleId;
  status: CheckStatus;
  requirement: string;
  required?: number;
  actual?: number;
  sense?: Sense;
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
  heightLimitAt: { case: PublicStatusCase; road: string; distance: number; limit: number; label?: string }[]; // MR 55 cl.44 plane at each height point
  minBoundarySetback: number;
  roadSetbacks: { road: string; required: number; measuredFrom: MeasuredFrom }[];
  frontage: { minSide: number; minRow: number; connectMinRow: number; accessStrip: number } | null;
  frontOpenSpace: { minWidth: number; minLength: number } | null;
}

// The road a plane rule measures from, as the engine derives it.
export interface HeightPlaneCase {
  rule: RuleId; // mr55.cl44 or bma2544.cl49
  case: PublicStatusCase; // "" without unknown roads; else "unknown roads as public" / "unknown roads as not public"
  road: string; // governing road (its opposite boundary is the baseline)
  row: number; // ROW used (cl.49 para 2 substitutes the wide road's)
  reason: GoverningReason;
  nearest: string; // nearest public road, before cl.45/46
  ignoredNonPublic: string[];
}

export interface Result {
  bundle: string;
  applicable: RuleId[];
  limits: Limits;
  checks: Check[];
  binding: Binding | null;
}

// The evaluated numeric check with the least slack: utilisation is
// actual / required for a maximum and required / actual for a minimum.
export interface Binding {
  ruleId: RuleId;
  utilisation: number;
}
