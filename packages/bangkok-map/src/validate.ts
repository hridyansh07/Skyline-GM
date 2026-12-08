// Strict validation where the map reads data it did not compute: the generated
// context and skyline manifest, and the values of its own form controls.
// Nothing is defaulted. Every problem is a typed issue, and all issues are
// thrown together as one ValidationError.
import { CRS, type Context, type Manifest } from "./context";
import { FeatureKind, HeightSource, PlanRevision, ZoneCode, enumValues } from "./enums";

export enum ValidationCode {
  Required = "required",
  WrongType = "wrong-type",
  Mismatch = "mismatch",
  NotFinite = "not-finite",
  Negative = "negative",
  NotPositive = "not-positive",
  NotInteger = "not-integer",
  NotInEnum = "not-in-enum",
  UnknownField = "unknown-field",
  BadGeometry = "bad-geometry",
  DuplicateId = "duplicate-id",
  WrongCount = "wrong-count",
}

export interface ValidationIssue {
  path: string; // e.g. "context.features[12].properties.height_m"
  code: ValidationCode;
  message: string;
}

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(options: { issues: ValidationIssue[] }) {
    const shown = options.issues.slice(0, 5).map((i) => `${i.path}: ${i.message}`);
    const more = options.issues.length - shown.length;
    super(shown.join("; ") + (more > 0 ? `; and ${more} more` : ""));
    this.name = "ValidationError";
    this.issues = options.issues;
  }
}

type Obj = Record<string, unknown>;

enum GeometryType {
  Point = "Point",
  LineString = "LineString",
  Polygon = "Polygon",
  MultiPolygon = "MultiPolygon",
}
type Bound = "positive" | "non-negative" | "any";

const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isPosition = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n));

class Checker {
  readonly issues: ValidationIssue[] = [];

  add(path: string, code: ValidationCode, message: string): void {
    this.issues.push({ path, code, message });
  }

  throwIfAny(): void {
    if (this.issues.length) throw new ValidationError({ issues: this.issues });
  }

  // An object with exactly the listed fields; returns it, or undefined after reporting.
  object(path: string, v: unknown, fields: string[]): Obj | undefined {
    if (!isObject(v)) {
      this.add(path, v === undefined ? ValidationCode.Required : ValidationCode.WrongType, "must be an object");
      return undefined;
    }
    for (const k of Object.keys(v)) {
      if (fields.indexOf(k) < 0) this.add(`${path}.${k}`, ValidationCode.UnknownField, `unknown field; expected one of ${fields.join(", ")}`);
    }
    return v;
  }

  array(path: string, v: unknown): unknown[] | undefined {
    if (Array.isArray(v)) return v;
    this.add(path, v === undefined ? ValidationCode.Required : ValidationCode.WrongType, "must be an array");
    return undefined;
  }

  equals(path: string, v: unknown, expected: string): void {
    if (v === undefined) this.add(path, ValidationCode.Required, `is required (expected ${JSON.stringify(expected)})`);
    else if (v !== expected) this.add(path, ValidationCode.Mismatch, `must be ${JSON.stringify(expected)}, got ${JSON.stringify(v)}`);
  }

  oneOf(path: string, v: unknown, values: readonly string[]): void {
    if (v === undefined) this.add(path, ValidationCode.Required, "is required");
    else if (typeof v !== "string" || values.indexOf(v) < 0)
      this.add(path, ValidationCode.NotInEnum, `must be one of ${values.join(", ")}, got ${JSON.stringify(v)}`);
  }

  string(path: string, v: unknown, nullable: boolean): void {
    if (v === undefined) this.add(path, ValidationCode.Required, nullable ? "is required (use null for none)" : "is required");
    else if (!(typeof v === "string" || (nullable && v === null)))
      this.add(path, ValidationCode.WrongType, `must be a string${nullable ? " or null" : ""}, got ${JSON.stringify(v)}`);
  }

  number(path: string, v: unknown, bound: Bound, options: { nullable?: boolean; integer?: boolean } = {}): void {
    if (v === undefined) return this.add(path, ValidationCode.Required, options.nullable ? "is required (use null for none)" : "is required");
    if (v === null && options.nullable) return;
    if (typeof v !== "number") return this.add(path, ValidationCode.WrongType, `must be a number, got ${JSON.stringify(v)}`);
    if (!Number.isFinite(v)) return this.add(path, ValidationCode.NotFinite, "must be finite");
    if (options.integer && !Number.isInteger(v)) return this.add(path, ValidationCode.NotInteger, `must be an integer, got ${v}`);
    if (bound !== "any" && v < 0) return this.add(path, ValidationCode.Negative, `must be ≥ 0, got ${v}`);
    if (bound === "positive" && v === 0) this.add(path, ValidationCode.NotPositive, "must be > 0, got 0");
  }

  // An [easting, northing] pair of finite numbers.
  position(path: string, v: unknown, nullable = false): void {
    if (nullable && v === null) return;
    if (!isPosition(v)) this.add(path, ValidationCode.BadGeometry, `must be an [easting, northing] pair of finite numbers${nullable ? " or null" : ""}`);
  }

  positions(path: string, v: unknown, min: number, closed: boolean): void {
    const list = this.array(path, v);
    if (!list) return;
    if (list.length < min) return this.add(path, ValidationCode.BadGeometry, `needs at least ${min} positions, got ${list.length}`);
    for (let i = 0; i < list.length; i++) if (!isPosition(list[i])) return this.position(`${path}[${i}]`, list[i]);
    const first = list[0] as number[],
      last = list[list.length - 1] as number[];
    if (closed && (first[0] !== last[0] || first[1] !== last[1])) this.add(path, ValidationCode.BadGeometry, "ring must end at its first position");
  }

  polygon(path: string, v: unknown): void {
    const rings = this.array(path, v);
    if (!rings) return;
    if (!rings.length) this.add(path, ValidationCode.BadGeometry, "needs an outer ring");
    rings.forEach((ring, i) => this.positions(`${path}[${i}]`, ring, 4, true));
  }

  geometry(path: string, v: unknown, types: GeometryType[]): void {
    const g = this.object(path, v, ["type", "coordinates"]);
    if (!g) return;
    this.oneOf(`${path}.type`, g.type, types);
    const at = `${path}.coordinates`;
    if (g.type === GeometryType.Point) this.position(at, g.coordinates);
    else if (g.type === GeometryType.LineString) this.positions(at, g.coordinates, 2, false);
    else if (g.type === GeometryType.Polygon) this.polygon(at, g.coordinates);
    else if (g.type === GeometryType.MultiPolygon) {
      const polygons = this.array(at, g.coordinates);
      if (polygons && !polygons.length) this.add(at, ValidationCode.BadGeometry, "needs at least one polygon");
      polygons?.forEach((polygon, i) => this.polygon(`${at}[${i}]`, polygon));
    }
  }
}

// What context.py writes for each kind of feature.
const FEATURE_SCHEMA: { [K in FeatureKind]: { geometry: GeometryType[]; check(c: Checker, path: string, p: Obj): void } } = {
  [FeatureKind.Zone]: {
    geometry: [GeometryType.Polygon, GeometryType.MultiPolygon],
    check(c, path, p) {
      c.oneOf(`${path}.zone_code`, p.zone_code, enumValues(ZoneCode));
      c.oneOf(`${path}.plan_revision`, p.plan_revision, enumValues(PlanRevision));
    },
  },
  [FeatureKind.Road]: {
    geometry: [GeometryType.LineString],
    check(c, path, p) {
      c.string(`${path}.name`, p.name, true);
      c.number(`${path}.width_m`, p.width_m, "positive", { nullable: true });
      c.number(`${path}.bma_width_m`, p.bma_width_m, "non-negative", { nullable: true });
      const edges = p.row_edges;
      if (edges === null) return c.position(`${path}.row_direction`, p.row_direction, true);
      if (!Array.isArray(edges) || edges.length !== 2) c.add(`${path}.row_edges`, ValidationCode.BadGeometry, "must be two positions or null");
      else edges.forEach((e, i) => c.position(`${path}.row_edges[${i}]`, e));
      c.position(`${path}.row_direction`, p.row_direction);
    },
  },
  [FeatureKind.Building]: {
    geometry: [GeometryType.Polygon],
    check(c, path, p) {
      c.string(`${path}.name`, p.name, true);
      c.number(`${path}.height_m`, p.height_m, "positive");
      c.oneOf(`${path}.height_source`, p.height_source, enumValues(HeightSource));
      c.number(`${path}.raster_height_m`, p.raster_height_m, "non-negative", { nullable: true });
    },
  },
  [FeatureKind.RoadSurface]: {
    geometry: [GeometryType.Polygon],
    check(c, path, p) {
      c.string(`${path}.name`, p.name, true);
      c.number(`${path}.water_type`, p.water_type, "non-negative", { nullable: true, integer: true });
    },
  },
  [FeatureKind.Water]: {
    geometry: [GeometryType.Polygon],
    check(c, path, p) {
      c.string(`${path}.name`, p.name, true);
      c.number(`${path}.water_type`, p.water_type, "non-negative", { nullable: true, integer: true });
    },
  },
  [FeatureKind.Station]: {
    geometry: [GeometryType.Point],
    check(c, path, p) {
      c.string(`${path}.name`, p.name, false);
    },
  },
};

const PROPERTY_FIELDS: { [K in FeatureKind]: string[] } = {
  [FeatureKind.Zone]: ["kind", "zone_code", "plan_revision"],
  [FeatureKind.Road]: ["kind", "name", "width_m", "bma_width_m", "row_edges", "row_direction"],
  [FeatureKind.Building]: ["kind", "name", "height_m", "height_source", "raster_height_m"],
  [FeatureKind.RoadSurface]: ["kind", "name", "water_type"],
  [FeatureKind.Water]: ["kind", "name", "water_type"],
  [FeatureKind.Station]: ["kind", "name"],
};

// Validates the parsed 2d/zone-context.geojson.
export function parseContext(options: { json: unknown }): Context {
  const c = new Checker();
  const root = c.object("context", options.json, ["type", "crs", "zoneCode", "planRevision", "sources", "anchors", "features"]);
  if (!root) throw new ValidationError({ issues: c.issues });
  c.equals("context.type", root.type, "FeatureCollection");
  const crs = c.object("context.crs", root.crs, ["type", "properties"]);
  if (crs) {
    c.equals("context.crs.type", crs.type, "name");
    const properties = c.object("context.crs.properties", crs.properties, ["name"]);
    if (properties) c.equals("context.crs.properties.name", properties.name, CRS);
  }
  c.oneOf("context.zoneCode", root.zoneCode, enumValues(ZoneCode));
  c.oneOf("context.planRevision", root.planRevision, enumValues(PlanRevision));
  const sources = c.object("context.sources", root.sources, ["zone", "basemap", "buildings", "heights"]);
  if (sources) {
    c.string("context.sources.zone", sources.zone, false);
    c.string("context.sources.basemap", sources.basemap, false);
    c.string("context.sources.buildings", sources.buildings, false);
    c.string("context.sources.heights", sources.heights, true); // null: built with --without-google-heights
  }
  const anchors = c.array("context.anchors", root.anchors);
  if (anchors && !anchors.length) c.add("context.anchors", ValidationCode.WrongCount, "must list at least one anchor");
  anchors?.forEach((a, i) => {
    const anchor = c.object(`context.anchors[${i}]`, a, ["feature", "en"]);
    if (!anchor) return;
    c.string(`context.anchors[${i}].feature`, anchor.feature, false);
    c.position(`context.anchors[${i}].en`, anchor.en);
  });
  const kinds = enumValues(FeatureKind);
  const ids = new Set<unknown>();
  let zones = 0;
  c.array("context.features", root.features)?.forEach((f, i) => {
    const path = `context.features[${i}]`;
    const feature = c.object(path, f, ["type", "id", "geometry", "properties"]);
    if (!feature) return;
    c.equals(`${path}.type`, feature.type, "Feature");
    c.string(`${path}.id`, feature.id, false);
    if (ids.has(feature.id)) c.add(`${path}.id`, ValidationCode.DuplicateId, `duplicate feature id ${JSON.stringify(feature.id)}`);
    ids.add(feature.id);
    const properties = feature.properties;
    if (!isObject(properties)) {
      c.add(`${path}.properties`, properties === undefined ? ValidationCode.Required : ValidationCode.WrongType, "must be an object");
      return;
    }
    c.oneOf(`${path}.properties.kind`, properties.kind, kinds);
    if (kinds.indexOf(properties.kind as FeatureKind) < 0) return;
    const kind = properties.kind as FeatureKind;
    if (kind === FeatureKind.Zone) zones++;
    c.object(`${path}.properties`, properties, PROPERTY_FIELDS[kind]);
    FEATURE_SCHEMA[kind].check(c, `${path}.properties`, properties);
    c.geometry(`${path}.geometry`, feature.geometry, FEATURE_SCHEMA[kind].geometry);
  });
  if (zones !== 1) c.add("context.features", ValidationCode.WrongCount, `must hold exactly one zone feature, found ${zones}`);
  c.throwIfAny();
  return options.json as Context;
}

// Validates the parsed 3d/manifest.json.
export function parseManifest(options: { json: unknown }): Manifest {
  const c = new Checker();
  const root = c.object("manifest", options.json, ["crs", "zoneCode", "origin", "cellSize_m", "chunks"]);
  if (!root) throw new ValidationError({ issues: c.issues });
  c.equals("manifest.crs", root.crs, CRS);
  c.oneOf("manifest.zoneCode", root.zoneCode, enumValues(ZoneCode));
  c.position("manifest.origin", root.origin);
  c.number("manifest.cellSize_m", root.cellSize_m, "positive");
  const chunks = c.array("manifest.chunks", root.chunks);
  if (chunks && !chunks.length) c.add("manifest.chunks", ValidationCode.WrongCount, "must list at least one chunk");
  const ids = new Set<unknown>();
  chunks?.forEach((chunk, i) => {
    const path = `manifest.chunks[${i}]`;
    const entry = c.object(path, chunk, ["id", "file", "box3", "buildingCount", "byteSize"]);
    if (!entry) return;
    c.string(`${path}.id`, entry.id, false);
    if (ids.has(entry.id)) c.add(`${path}.id`, ValidationCode.DuplicateId, `duplicate chunk id ${JSON.stringify(entry.id)}`);
    ids.add(entry.id);
    c.string(`${path}.file`, entry.file, false);
    const box3 = c.array(`${path}.box3`, entry.box3);
    if (box3 && box3.length !== 6) c.add(`${path}.box3`, ValidationCode.WrongCount, `must hold 6 numbers, got ${box3.length}`);
    else box3?.forEach((v, j) => c.number(`${path}.box3[${j}]`, v, "any"));
    c.number(`${path}.buildingCount`, entry.buildingCount, "non-negative", { integer: true });
    c.number(`${path}.byteSize`, entry.byteSize, "positive", { integer: true });
  });
  c.throwIfAny();
  return options.json as Manifest;
}

// A form control's value, which must be one of an enum's values.
export function parseChoice<T extends string>(options: { path: string; value: string; values: readonly T[] }): T {
  const c = new Checker();
  c.oneOf(options.path, options.value, options.values);
  c.throwIfAny();
  return options.value as T;
}
