// The engine's fixed vocabularies as string enums. Each value equals the
// string the rule bundle JSON and the golden fixtures carry, so the bundle
// schema is unchanged.

// Rule ids in bundle bkk-2556-bma2569-p3@1.2.1 (packages/rules/bundle).
export enum RuleId {
  Plan2556Cl4Defs = "plan2556.cl4.defs",
  Plan2556Cl20P2 = "plan2556.cl20.p2",
  Plan2556Cl20P2_1 = "plan2556.cl20.p2.1",
  Plan2556Cl20P2_2 = "plan2556.cl20.p2.2",
  Plan2556Cl20P2_3 = "plan2556.cl20.p2.3",
  Plan2556Cl20P2_4 = "plan2556.cl20.p2.4",
  Plan2556Cl20P2_5 = "plan2556.cl20.p2.5",
  Plan2556Cl20P2_6 = "plan2556.cl20.p2.6",
  Plan2556Cl20P2_7 = "plan2556.cl20.p2.7",
  Plan2556Cl20P2_8 = "plan2556.cl20.p2.8",
  Plan2556Cl20P2_10 = "plan2556.cl20.p2.10",
  Plan2556Cl20P2_11 = "plan2556.cl20.p2.11",
  Plan2556Cl20P2_12 = "plan2556.cl20.p2.12",
  Plan2556Cl20P2_13 = "plan2556.cl20.p2.13",
  Plan2556Cl20P2_14 = "plan2556.cl20.p2.14",
  Plan2556Cl20P2_15 = "plan2556.cl20.p2.15",
  Plan2556Cl20P2_16 = "plan2556.cl20.p2.16",
  Plan2556Cl20P2_17 = "plan2556.cl20.p2.17",
  Plan2556Cl20P2_18 = "plan2556.cl20.p2.18",
  Plan2556Cl20P2_19 = "plan2556.cl20.p2.19",
  Plan2556Cl20P2_20 = "plan2556.cl20.p2.20",
  Plan2556Cl20P2_21 = "plan2556.cl20.p2.21",
  Plan2556Cl20P2_22 = "plan2556.cl20.p2.22",
  Plan2556Cl20P2_23 = "plan2556.cl20.p2.23",
  Plan2556Cl20P2_24 = "plan2556.cl20.p2.24",
  Plan2556Cl20P2_25 = "plan2556.cl20.p2.25",
  Plan2556Cl20P2_26 = "plan2556.cl20.p2.26",
  Plan2556Cl20P2_27 = "plan2556.cl20.p2.27",
  Plan2556Cl20P2_28 = "plan2556.cl20.p2.28",
  Plan2556Cl20P2_29 = "plan2556.cl20.p2.29",
  Plan2556Cl20P2_30 = "plan2556.cl20.p2.30",
  Plan2556Cl20P2_9 = "plan2556.cl20.p2.9",
  Plan2556Cl20P3_1 = "plan2556.cl20.p3.1",
  Plan2556Cl20P3_2Osr = "plan2556.cl20.p3.2.osr",
  Plan2556Cl20P3_2Green = "plan2556.cl20.p3.2.green",
  Plan2556Cl36 = "plan2556.cl36",
  Plan2556Cl37 = "plan2556.cl37",
  Plan2556Cl33_1 = "plan2556.cl33-1",
  Plan2556Cl51 = "plan2556.cl51",
  Plan2556Cl52 = "plan2556.cl52",
  Plan2556Cl53 = "plan2556.cl53",
  Plan2556Cl54 = "plan2556.cl54",
  Plan2556Cl55 = "plan2556.cl55",
  Plan2556Cl56 = "plan2556.cl56",
  Plan2556Cl57 = "plan2556.cl57",
  Mr33Cl1Defs = "mr33.cl1.defs",
  Mr33Cl2 = "mr33.cl2",
  Mr33Cl4 = "mr33.cl4",
  Mr33Cl5 = "mr33.cl5",
  Mr33Cl6 = "mr33.cl6",
  Mr55Cl44 = "mr55.cl44",
  Mr55Cl44P3 = "mr55.cl44.p3",
  Mr55Cl45 = "mr55.cl45",
  Mr55Cl46 = "mr55.cl46",
  Bma2544Cl49 = "bma2544.cl49",
  Bma2544Cl49P2 = "bma2544.cl49.p2",
  Bma2544Cl50 = "bma2544.cl50",
  Bma2544Cl52_1 = "bma2544.cl52.1",
  Bma2544Cl52_6 = "bma2544.cl52.6",
}

export enum Layer {
  Zone = "zone",
  Road = "road",
  Transit = "transit",
  UseSize = "use-size",
  Bonus = "bonus",
  BuildingControl = "building-control",
}

// The `kind` of a rule's constraint; the engine switches on it.
export enum ConstraintKind {
  Definition = "definition",
  UseProhibition = "use-prohibition",
  CondoSizeTier = "condo-size-tier",
  RoadExceptionAccess = "road-exception-access",
  StationDistanceMeasure = "station-distance-measure",
  FarBase = "far-base",
  Osr = "osr",
  GreenArea = "green-area",
  BonusRetention = "bonus-retention",
  BonusNotModelled = "bonus-not-modelled",
  BonusCap = "bonus-cap",
  FarMaxBuildingControl = "far-max-building-control",
  Frontage = "frontage",
  BoundarySetback = "boundary-setback",
  OpenSpaceOfLand = "open-space-of-land",
  HeightPlane = "height-plane",
  HeightPlaneWideRoad = "height-plane-wide-road",
  HeightPlaneFlankingRoads = "height-plane-flanking-roads",
  HeightPlaneCorner = "height-plane-corner",
  RooftopStructureExclusion = "rooftop-structure-exclusion",
  RoadSetback = "road-setback",
  FrontOpenSpace = "front-open-space",
}

// Which reading of the source page the citation check compares against.
export enum ExcerptRead {
  TextLayer = "text-layer",
  Ocr = "ocr",
}

export enum SourceRole {
  Cited = "cited",
  ReviewedForAmendments = "reviewed for amendments",
}

export enum Use {
  Condominium = "condominium",
  Other = "other",
}

// Whether a road is a public road (ถนนสาธารณะ). Only public roads set the
// height plane; unknown roads are evaluated both ways.
export enum PublicStatus {
  Public = "public",
  NotPublic = "not-public",
  Unknown = "unknown",
}

// Floor area the minimum green area (plan cl.20 para 3 (2)) is computed on:
// actual floor area, or base floor area (min(actual, land × FAR)). The
// consultants differ: Knightsbridge uses actual, Life and Niche use base.
export enum GreenAreaBasis {
  ActualFloorArea = "actual-floor-area",
  BaseFloorArea = "base-floor-area",
}

export enum CheckStatus {
  Pass = "pass",
  Fail = "fail",
  NotEvaluated = "not-evaluated",
  Warning = "warning",
}

// Whether `required` is an upper or a lower bound on `actual`.
export enum Sense {
  Max = "max",
  Min = "min",
}

export enum MeasuredFrom {
  Boundary = "boundary",
  Centre = "centre",
}

// Why a road governs a height plane.
export enum GoverningReason {
  NearestPublicRoad = "cl.44 nearest public road",
  FlankingRoads = "cl.45 flanking roads",
  Corner = "cl.46 corner",
  WideRoad = "BMA cl.49 para 2",
}

// The public-status case a height-plane result belongs to. Without roads of
// unknown status there is one case, labelled "".
export enum PublicStatusCase {
  AsGiven = "",
  UnknownAsPublic = "unknown roads as public",
  UnknownAsNotPublic = "unknown roads as not public",
}

// How the SDK groups checks for a UI checklist. Capacity checks limit how
// much can be built (floor area, height, open space); minimum-dimension
// checks are fixed widths and distances a design meets or not.
export enum CheckCategory {
  Capacity = "capacity",
  MinimumDimension = "minimum-dimension",
  Permission = "permission",
  Method = "method",
}
