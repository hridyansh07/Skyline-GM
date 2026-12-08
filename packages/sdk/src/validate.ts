// Strict input validation. Every field the engine reads is checked; nothing is
// defaulted. All problems are collected and thrown together as one
// ValidationError, so a UI can mark every bad field at once.
import { ZoneArea } from "./catalog.ts";
import { ConstraintKind, GreenAreaBasis, Layer, PublicStatus, RuleId, Use } from "./enums.ts";
import type { Building, Bundle, Options, Plot } from "./types.ts";

export enum ValidationCode {
  InvalidJson = "invalid-json",
  Required = "required",
  WrongType = "wrong-type",
  NotFinite = "not-finite",
  Negative = "negative",
  NotPositive = "not-positive",
  NotInteger = "not-integer",
  NotInEnum = "not-in-enum",
  UnknownField = "unknown-field",
  UnknownRoad = "unknown-road",
  DuplicateRoad = "duplicate-road",
  SameRoad = "same-road",
  BundleHashMismatch = "bundle-hash-mismatch",
}

export interface ValidationIssue {
  path: string; // e.g. "plot.roads[1].public"
  code: ValidationCode;
  message: string;
}

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(options: { issues: ValidationIssue[] }) {
    super(options.issues.map((i) => `${i.path}: ${i.message}`).join("; "));
    this.name = "ValidationError";
    this.issues = options.issues;
    // Keeps instanceof working when compiled to ES2015 classes extending Error.
    Object.setPrototypeOf(this, ValidationError.prototype);
  }
}

type Obj = Record<string, unknown>;

const enumValues = (e: Record<string, string>): string[] => Object.keys(e).map((k) => e[k] as string);

class Checker {
  readonly issues: ValidationIssue[] = [];

  add(path: string, code: ValidationCode, message: string): void {
    this.issues.push({ path, code, message });
  }

  // An object with exactly the listed fields; returns it, or undefined after reporting.
  object(path: string, v: unknown, fields: string[]): Obj | undefined {
    if (typeof v !== "object" || v === null || Array.isArray(v)) {
      this.add(path, v === undefined ? ValidationCode.Required : ValidationCode.WrongType, "must be an object");
      return undefined;
    }
    for (const k of Object.keys(v))
      if (fields.indexOf(k) < 0) this.add(`${path}.${k}`, ValidationCode.UnknownField, `unknown field; expected one of ${fields.join(", ")}`);
    return v as Obj;
  }

  number(path: string, v: unknown, bound: "positive" | "non-negative"): void {
    if (v === undefined) return this.add(path, ValidationCode.Required, "is required");
    if (typeof v !== "number") return this.add(path, ValidationCode.WrongType, `must be a number, got ${JSON.stringify(v)}`);
    if (!Number.isFinite(v)) return this.add(path, ValidationCode.NotFinite, "must be finite");
    if (v < 0) return this.add(path, ValidationCode.Negative, `must be ≥ 0, got ${v}`);
    if (bound === "positive" && v === 0) this.add(path, ValidationCode.NotPositive, "must be > 0, got 0");
  }

  optionalNumber(path: string, v: unknown, bound: "positive" | "non-negative"): void {
    if (v !== undefined) this.number(path, v, bound);
  }

  // A key that must be present, holding a number or null.
  numberOrNull(path: string, v: unknown, bound: "positive" | "non-negative", nullMeans: string): void {
    if (v === undefined) return this.add(path, ValidationCode.Required, `is required (use null for ${nullMeans})`);
    if (v !== null) this.number(path, v, bound);
  }

  integer(path: string, v: unknown): void {
    this.number(path, v, "positive");
    if (typeof v === "number" && Number.isFinite(v) && !Number.isInteger(v)) this.add(path, ValidationCode.NotInteger, `must be a whole number, got ${v}`);
  }

  string(path: string, v: unknown): void {
    if (v === undefined) return this.add(path, ValidationCode.Required, "is required");
    if (typeof v !== "string" || v === "") this.add(path, ValidationCode.WrongType, "must be a non-empty string");
  }

  oneOf(path: string, v: unknown, e: Record<string, string>, hint = ""): void {
    const allowed = enumValues(e);
    if (v === undefined) return this.add(path, ValidationCode.Required, `is required; one of ${allowed.map((x) => JSON.stringify(x)).join(", ")}`);
    if (typeof v !== "string" || allowed.indexOf(v) < 0)
      this.add(path, ValidationCode.NotInEnum, `must be one of ${allowed.map((x) => JSON.stringify(x)).join(", ")}, got ${JSON.stringify(v)}${hint}`);
  }

  boolean(path: string, v: unknown): void {
    if (v !== undefined && typeof v !== "boolean") this.add(path, ValidationCode.WrongType, "must be true or false");
  }

  roadRef(path: string, v: unknown, names: string[]): void {
    this.string(path, v);
    if (typeof v === "string" && v !== "" && names.indexOf(v) < 0)
      this.add(path, ValidationCode.UnknownRoad, `no road named ${JSON.stringify(v)} on the plot (roads: ${names.join(", ") || "none"})`);
  }
}

const ROAD_FIELDS = ["name", "row", "public", "frontage", "connectsToRow", "buildingSetback"];
const PLOT_FIELDS = ["zone", "landArea", "roads", "stationDistanceM", "flankingRoads", "cornerRoads", "wideRoad"];
const BUILDING_FIELDS = [
  "use",
  "floorArea",
  "height",
  "floors",
  "footprint",
  "openSpace",
  "greenArea",
  "retentionM3",
  "minBoundarySetback",
  "fireAccessWidth",
  "frontOpenSpace",
  "heightPoints",
];

function roadPair(c: Checker, path: string, v: unknown, fields: string[], names: string[]): void {
  if (v === undefined) return;
  const o = c.object(path, v, ["narrower", "wider", ...fields]);
  if (!o) return;
  c.roadRef(`${path}.narrower`, o["narrower"], names);
  c.roadRef(`${path}.wider`, o["wider"], names);
  if (o["narrower"] !== undefined && o["narrower"] === o["wider"])
    c.add(`${path}.wider`, ValidationCode.SameRoad, "must name a different road from `narrower`");
  for (const f of fields) c.number(`${path}.${f}`, o[f], "non-negative");
}

// Returns the road names, for checking the building's height points.
function checkPlot(c: Checker, v: unknown): string[] {
  const p = c.object("plot", v, PLOT_FIELDS);
  if (!p) return [];
  c.oneOf("plot.zone", p["zone"], ZoneArea);
  c.number("plot.landArea", p["landArea"], "positive");
  c.numberOrNull("plot.stationDistanceM", p["stationDistanceM"], "non-negative", "no station");
  const names: string[] = [];
  const roads = p["roads"];
  if (!Array.isArray(roads)) c.add("plot.roads", roads === undefined ? ValidationCode.Required : ValidationCode.WrongType, "must be an array of roads");
  else
    roads.forEach((rv: unknown, i: number) => {
      const path = `plot.roads[${i}]`;
      const r = c.object(path, rv, ROAD_FIELDS);
      if (!r) return;
      c.string(`${path}.name`, r["name"]);
      const name = r["name"];
      if (typeof name === "string" && name !== "") {
        if (names.indexOf(name) >= 0) c.add(`${path}.name`, ValidationCode.DuplicateRoad, `another road is already named ${JSON.stringify(name)}`);
        names.push(name);
      }
      c.number(`${path}.row`, r["row"], "positive");
      const pub = r["public"];
      c.oneOf(`${path}.public`, pub, PublicStatus, typeof pub === "boolean" ? ` (use "${pub ? PublicStatus.Public : PublicStatus.NotPublic}")` : "");
      c.number(`${path}.frontage`, r["frontage"], "non-negative");
      c.numberOrNull(`${path}.connectsToRow`, r["connectsToRow"], "positive", "no onward road known");
      c.optionalNumber(`${path}.buildingSetback`, r["buildingSetback"], "non-negative");
    });
  roadPair(c, "plot.flankingRoads", p["flankingRoads"], ["spacing", "buildingWidthAlongWider"], names);
  roadPair(c, "plot.cornerRoads", p["cornerRoads"], ["buildingLengthAlongNarrower"], names);
  if (p["wideRoad"] !== undefined) {
    const w = c.object("plot.wideRoad", p["wideRoad"], ["row", "distanceM", "accessWidth"]);
    if (w) {
      c.number("plot.wideRoad.row", w["row"], "positive");
      c.number("plot.wideRoad.distanceM", w["distanceM"], "non-negative");
      c.number("plot.wideRoad.accessWidth", w["accessWidth"], "non-negative");
    }
  }
  return names;
}

function checkBuilding(c: Checker, v: unknown, roads: string[]): void {
  const b = c.object("building", v, BUILDING_FIELDS);
  if (!b) return;
  c.oneOf("building.use", b["use"], Use);
  c.number("building.floorArea", b["floorArea"], "positive");
  c.number("building.height", b["height"], "positive");
  c.integer("building.floors", b["floors"]);
  c.number("building.footprint", b["footprint"], "non-negative");
  c.number("building.openSpace", b["openSpace"], "non-negative");
  c.optionalNumber("building.greenArea", b["greenArea"], "non-negative");
  c.number("building.retentionM3", b["retentionM3"], "non-negative");
  c.optionalNumber("building.minBoundarySetback", b["minBoundarySetback"], "non-negative");
  c.optionalNumber("building.fireAccessWidth", b["fireAccessWidth"], "non-negative");
  if (b["frontOpenSpace"] !== undefined) {
    const f = c.object("building.frontOpenSpace", b["frontOpenSpace"], ["width", "length", "perimeter"]);
    if (f) {
      c.number("building.frontOpenSpace.width", f["width"], "non-negative");
      c.number("building.frontOpenSpace.length", f["length"], "non-negative");
      c.number("building.frontOpenSpace.perimeter", f["perimeter"], "positive");
    }
  }
  const pts = b["heightPoints"];
  if (pts === undefined) return;
  if (!Array.isArray(pts)) return c.add("building.heightPoints", ValidationCode.WrongType, "must be an array");
  pts.forEach((pv: unknown, i: number) => {
    const path = `building.heightPoints[${i}]`;
    const pt = c.object(path, pv, ["label", "distances", "height", "rooftopStructure"]);
    if (!pt) return;
    if (pt["label"] !== undefined) c.string(`${path}.label`, pt["label"]);
    c.optionalNumber(`${path}.height`, pt["height"], "non-negative");
    c.boolean(`${path}.rooftopStructure`, pt["rooftopStructure"]);
    const d = pt["distances"];
    if (typeof d !== "object" || d === null || Array.isArray(d))
      return c.add(`${path}.distances`, d === undefined ? ValidationCode.Required : ValidationCode.WrongType, "must be an object of road name → distance");
    for (const name of Object.keys(d)) {
      c.roadRef(`${path}.distances`, name, roads);
      c.number(`${path}.distances[${JSON.stringify(name)}]`, (d as Obj)[name], "non-negative");
    }
  });
}

function checkOptions(c: Checker, v: unknown): void {
  const o = c.object("options", v, ["greenAreaBasis"]);
  if (o) c.oneOf("options.greenAreaBasis", o["greenAreaBasis"], GreenAreaBasis);
}

export function validateInputs(input: { plot: unknown; building: unknown; options: unknown }): ValidationIssue[] {
  const c = new Checker();
  const roads = checkPlot(c, input.plot);
  checkBuilding(c, input.building, roads);
  checkOptions(c, input.options);
  return c.issues;
}

export function assertInputs(input: {
  plot: unknown;
  building: unknown;
  options: unknown;
}): asserts input is { plot: Plot; building: Building; options: Options } {
  const issues = validateInputs(input);
  if (issues.length) throw new ValidationError({ issues });
}

// The bundle header and each rule's vocabulary fields. Constraint parameters
// are not re-checked here: `pnpm rules:check` verifies the generated bundle.
export function assertBundle(v: unknown): asserts v is Bundle {
  const c = new Checker();
  const b = c.object("bundle", v, ["id", "version", "zone", "title", "inForceFrom", "sources", "amendmentReview", "subZoneCheck", "rules"]);
  if (b) {
    for (const f of ["id", "version", "zone", "title", "inForceFrom"]) c.string(`bundle.${f}`, b[f]);
    const rules = b["rules"];
    if (!Array.isArray(rules)) c.add("bundle.rules", ValidationCode.WrongType, "must be an array");
    else
      rules.forEach((rv: unknown, i: number) => {
        const path = `bundle.rules[${i}]`;
        const r = c.object(path, rv, ["id", "layer", "title", "applies", "constraint", "citation", "thai", "gloss", "notes"]);
        if (!r) return;
        c.oneOf(`${path}.id`, r["id"], RuleId);
        c.oneOf(`${path}.layer`, r["layer"], Layer);
        const k = r["constraint"];
        c.oneOf(`${path}.constraint.kind`, typeof k === "object" && k !== null ? (k as Obj)["kind"] : undefined, ConstraintKind);
        const cit = c.object(`${path}.citation`, r["citation"], ["instrument", "clause", "clauseTh", "amendedBy"]);
        if (cit) for (const f of ["instrument", "clause", "clauseTh"]) c.string(`${path}.citation.${f}`, cit[f]);
        if (!Array.isArray(r["thai"])) c.add(`${path}.thai`, ValidationCode.WrongType, "must be an array of excerpts");
        const g = c.object(`${path}.gloss`, r["gloss"], ["en", "authoritative"]);
        if (g) {
          c.string(`${path}.gloss.en`, g["en"]);
          if (g["authoritative"] !== false) c.add(`${path}.gloss.authoritative`, ValidationCode.WrongType, "must be false: the Thai text is the authority");
        }
      });
  }
  if (c.issues.length) throw new ValidationError({ issues: c.issues });
}
