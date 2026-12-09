// The map's fixed vocabularies. Each value equals the string or code that the
// generated assets (scripts/context.py, scripts/chunks.ts) and the plot-input
// payload carry, so neither schema changes.

// The values of a string enum, in declaration order (Object.values is ES2017).
export const enumValues = <T extends string>(e: Record<string, T>): T[] => Object.keys(e).map((k) => e[k] as T);

export enum PlanRevision {
  Bcp2013 = "BCP_2013_BE2556",
}

// The enacted sub-area the generated context covers.
export enum ZoneCode {
  P3_27 = "พ.3-27",
}

export enum FeatureKind {
  Zone = "zone",
  Road = "road",
  RoadSurface = "road_surface",
  Building = "building",
  Water = "water",
  Station = "station",
}

// Where a building's render height comes from, in context.py's order of preference.
export enum HeightSource {
  VerifiedOsm = "verified_osm",
  Google2023 = "google_2023",
  Bma = "bma",
  Fallback12m = "fallback_12m",
}

// HY_USE codes of the BMA base-map water layer that count as canals.
export enum CanalUse {
  IrrigationCanal = 8510, // คลองส่งน้ำชลประทาน
  PerennialCanal = 9512, // คลอง,ทางน้ำที่มีน้ำตลอดปี
  SeasonalCanal = 9513, // ทางน้ำ คลอง ห้วย ที่มีน้ำไม่เคยตลอดปี
}

// MRT stations in the generated context, by feature id.
export enum Station {
  QueenSirikitNcc = "station-92",
  KhlongToei = "station-93",
}

// Landmark buildings, by their name in the footprint data.
export enum Landmark {
  QueenSirikitConventionCenter = "Queen Sirikit National Convention Center",
  FyiCenter = "FYI Center",
  LifeRama4Asoke = "Life Rama 4–Asoke",
  KhlongToeiMarket = "ตลาดคลองเตย",
}

// English labels of the major roads in and around the zone.
export enum MajorRoad {
  Rama4 = "Rama IV Rd",
  Ratchadaphisek = "Ratchadaphisek Rd",
  NaRanong = "Na Ranong Rd",
  SunthonKosa = "Sunthon Kosa Rd",
  KasemRat = "Kasem Rat Rd",
}

export enum BuildingType {
  Condo = "condo",
  Office = "office",
  Hotel = "hotel",
}

export enum FarBonus {
  PublicOpenSpace = "public_open_space",
  StormwaterDetention = "stormwater_detention",
  GreenBuilding = "green_building",
  PublicParking = "public_parking",
}

export enum RowSource {
  SurveyGeometry = "survey_geometry",
  Manual = "manual",
}

export enum MapMode {
  Chain = "chain",
  Grid = "grid",
  Draw = "draw",
  Edit = "edit",
  Road = "road",
}

// Map overlays and their labels. The layer menu toggles all but road names.
export enum Overlay {
  Mrt = "mrt",
  Landmarks = "landmarks",
  RoadNames = "roadNames",
  Radius = "radius",
}

// Material names in the skyline GLB chunks.
export enum ChunkMaterial {
  Roofs = "roofs",
  Walls = "walls",
  Roads = "roads",
}

// The two seasons the skyline casts shadows for, each as the day of the year
// (non-leap) of its solstice, which brackets the sun's range over Bangkok.
export enum Season {
  Summer = 172, // 21 June solstice: the sun passes north of the zenith at noon
  Winter = 355, // 21 December solstice: the lowest sun, the longest shadows
}

// How far a landmark's figures are confirmed. Every landmark is locked to the
// committed snapshot; a verified one also reconciles with public figures.
export enum LandmarkStatus {
  Locked = "locked",
  Verified = "verified",
}

// Golden quantities the verified-landmark card replays through the SDK, in
// the order it lists them. Each value is the golden fixture's quantity key.
export enum ReconciledQuantity {
  HeightLimit = "heightLimitAt:60.59",
  BaseFloorArea = "baseFloorArea",
  MaxFloorArea = "maxFloorAreaFullBonus",
  RetentionForFullBonus = "retentionForFullBonusM3",
  MinOpenSpaceLand = "minOpenSpaceLand",
  MinGreenArea = "minGreenArea",
}
