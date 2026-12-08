import {
  GreenAreaBasis,
  PublicStatus,
  Use,
  ValidationCode,
  ValidationError,
  ZoneArea,
  validateInputs,
  type Building,
  type Options,
  type Plot,
  type Road,
  type ValidationIssue,
} from "@gm-bangkok/sdk";
import type Feature from "ol/Feature.js";
import { buffer, intersects } from "ol/extent.js";
import type LineString from "ol/geom/LineString.js";
import type MultiPolygon from "ol/geom/MultiPolygon.js";
import type Point from "ol/geom/Point.js";
import Polygon from "ol/geom/Polygon.js";
import { point, type EN, type Context } from "./context";
import { BuildingType, FeatureKind, RowSource } from "./enums";
import { inZone, isValid } from "./plot";
import {
  continuousFrontage,
  delta,
  distanceToSegment,
  dot,
  edgeTolerance,
  flanking,
  frontageContact,
  left,
  nearEdge,
  plotEdges,
  segmentDistance,
  segments,
  spanAlong,
  type Contact,
  type Segment,
} from "./road-geometry";

export enum SourceDataset {
  Zoning = "bma-zone",
  Centrelines = "bma-centrelines",
  RoadSurvey = "bma-centrelines + bma-road-surfaces",
  StationPoints = "bma-stations",
  DrawnPlot = "drawn-plot-utm-47n",
  Design = "building-design",
  MapDefault = "map-default",
  Manual = "user-entered",
}

interface Provenance {
  dataset: SourceDataset;
  featureIds: string[];
  snapshotSha256: string;
}

export interface Sourced<T> {
  value: T;
  source: Provenance;
  derived?: { value: T; source: Provenance };
}

type Corner = NonNullable<Plot["cornerRoads"]>;
type Flanking = NonNullable<Plot["flankingRoads"]>;
type WideRoad = NonNullable<Plot["wideRoad"]>;
type RoadOverride = Partial<Road> & { include?: boolean };

export interface PlotOverrides {
  zone?: ZoneArea;
  landArea?: number;
  stationDistanceM?: number | null;
  // Keys are stable map segment IDs from the preview. Override a grouped road once.
  roads?: Readonly<Record<string, RoadOverride>>;
  cornerRoads?: Corner | null;
  flankingRoads?: Flanking | null;
  wideRoad?: WideRoad | null;
  use?: Use;
  greenAreaBasis?: GreenAreaBasis;
}

export interface Design {
  building: Omit<Building, "use" | "footprint"> & { footprint?: number };
  footprint?: EN[];
  roofPoints?: { coordinate: EN; height?: number; label?: string; rooftopStructure?: boolean; distances?: Record<string, number> }[];
}

interface DrawnInput {
  polygon: Polygon;
  buildingType: BuildingType;
  overrides?: PlotOverrides;
}

interface Centerline {
  id: string;
  key: string;
  name: string;
  geometry: LineString;
  segments: Segment[];
  width: number | null;
  bmaWidth: number | null;
  offsets: EN | null;
}

interface Candidate {
  line: Centerline;
  contacts: Contact[];
  offset: EN | null;
  override: RoadOverride | undefined;
}

function centerline(feature: Feature): Centerline {
  const id = String(feature.getId());
  const name = (feature.get("name") as string | null)?.trim();
  const geometry = feature.getGeometry() as LineString;
  const pieces = segments(geometry.getCoordinates());
  const width = feature.get("width_m") as number | null;
  const rowEdges = feature.get("row_edges") as [EN, EN] | null;
  let offsets: EN | null = null;
  if (rowEdges && width !== null) {
    const [a, b] = rowEdges;
    const mid: EN = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const s = pieces.reduce((x, y) => (distanceToSegment(mid, x) < distanceToSegment(mid, y) ? x : y));
    const n = left(s.direction);
    const spans = [dot(delta(a, s.a), n), dot(delta(b, s.a), n)];
    offsets = [Math.max(0, ...spans), Math.max(0, ...spans.map((v) => -v))];
  }
  return {
    id,
    key: name || id.slice(0, id.lastIndexOf("-")),
    name: name || id,
    geometry,
    segments: pieces,
    width,
    bmaWidth: feature.get("bma_width_m") as number | null,
    offsets,
  };
}

function validPolygon(polygon: Polygon) {
  const [ring, ...holes] = polygon.getCoordinates();
  return (
    !!ring &&
    holes.length === 0 &&
    ring.length >= 4 &&
    ring.every((p) => p.length === 2 && p.every(Number.isFinite)) &&
    ring[0]![0] === ring[ring.length - 1]![0] &&
    ring[0]![1] === ring[ring.length - 1]![1] &&
    isValid(polygon)
  );
}

const useByBuilding: Record<BuildingType, Use> = {
  [BuildingType.Condo]: Use.Condominium,
  [BuildingType.Hotel]: Use.Other,
  [BuildingType.Office]: Use.Other,
};

// Uses the very same projected features as the map's vector layers.
export class PlotSdkAdapter {
  private readonly roads: Centerline[];
  private readonly stations: Feature[];
  private readonly zone: Polygon | MultiPolygon;
  private readonly zoneId: string;
  private readonly snapshotSha256: string;

  constructor({ context, features, snapshotSha256 }: { context: Context; features: Feature[]; snapshotSha256: string }) {
    const zone = features.find((f) => f.get("kind") === FeatureKind.Zone)!;
    this.zone = zone.getGeometry() as Polygon | MultiPolygon;
    this.zoneId = context.zoneCode;
    this.roads = features.filter((f) => f.get("kind") === FeatureKind.Road).map(centerline);
    this.stations = features.filter((f) => f.get("kind") === FeatureKind.Station);
    this.snapshotSha256 = snapshotSha256;
  }

  private sourced<T>(value: T, dataset: SourceDataset, featureIds: string[], override?: T): Sourced<T> {
    const source = { dataset, featureIds, snapshotSha256: this.snapshotSha256 };
    return override === undefined ? { value, source } : { value: override, source: { ...source, dataset: SourceDataset.Manual }, derived: { value, source } };
  }

  private onward(lines: Centerline[]) {
    // Only propose direct mapped junctions. Geometry cannot certify continuous public access.
    const connected = lines.length
      ? this.roads
          .filter(
            (road) =>
              road.width !== null &&
              road.key !== lines[0]!.key &&
              lines.some(
                (line) =>
                  intersects(buffer(line.geometry.getExtent(), 1), road.geometry.getExtent()) &&
                  line.segments.some((a) => road.segments.some((b) => segmentDistance(a, b) <= 1)),
              ),
          )
          .sort((a, b) => b.width! - a.width! || a.id.localeCompare(b.id))[0]
      : undefined;
    return this.sourced(connected?.width ?? null, SourceDataset.RoadSurvey, connected ? [connected.id] : []);
  }

  private deriveGeometry({ polygon, buildingType, overrides = {}, footprint }: DrawnInput & { footprint?: Polygon }) {
    if (!validPolygon(polygon))
      throw new ValidationError({ issues: [{ path: "plot.geometry", code: ValidationCode.WrongType, message: "draw a valid closed UTM 47N polygon" }] });
    if (!inZone({ plot: polygon, zone: this.zone }) || (overrides.zone !== undefined && overrides.zone !== ZoneArea.P3_27)) {
      throw new ValidationError({ issues: [{ path: "plot.zone", code: ValidationCode.NotInEnum, message: "the entire plot must be inside enacted พ.3-27" }] });
    }
    if (footprint && (!validPolygon(footprint) || !inZone({ plot: footprint, zone: polygon }))) {
      throw new ValidationError({
        issues: [{ path: "building.footprint", code: ValidationCode.WrongType, message: "supply a valid UTM 47N footprint wholly inside the plot" }],
      });
    }
    const issues: ValidationIssue[] = [];
    for (const id of Object.keys(overrides.roads ?? {})) {
      if (!this.roads.some((road) => road.id === id))
        issues.push({ path: `overrides.roads[${id}]`, code: ValidationCode.UnknownRoad, message: "no such snapshot centreline" });
    }
    const edges = plotEdges(polygon);
    const perimeter = edges.reduce((total, edge) => total + edge.length, 0);
    const groups = new Map<string, Candidate[]>();
    const extent = buffer(polygon.getExtent(), 32);
    for (const line of this.roads) {
      const override = overrides.roads?.[line.id];
      if (override?.include === false || (!override && !intersects(extent, line.geometry.getExtent()))) continue;
      const assumed = override?.row;
      const manualHalf = assumed !== undefined && Number.isFinite(assumed) && assumed > 0 ? assumed / 2 : null;
      const offset: EN | null = line.offsets ?? (manualHalf === null ? null : [manualHalf, manualHalf]);
      const searchHalf = (line.bmaWidth ?? 0) / 2;
      const contacts: Contact[] = [];
      for (const edge of edges)
        for (const s of line.segments) {
          const contact = frontageContact(edge, s, offset ?? [searchHalf, searchHalf], offset || searchHalf ? edgeTolerance : edgeTolerance + 1);
          if (contact) contacts.push(contact);
        }
      if (!contacts.length && !override) continue;
      const group = groups.get(line.key) ?? [];
      group.push({ line, contacts, offset, override });
      groups.set(line.key, group);
    }
    const site = point(polygon.getInteriorPoint().getCoordinates());
    const footprintEdges = footprint ? segments(footprint.getCoordinates()[0]!) : [];
    const roads = [...groups.values()].map((group) => {
      const ids = group.map(({ line }) => line.id);
      const manual = group.filter((candidate) => candidate.override !== undefined);
      if (manual.length > 1)
        issues.push({ path: `overrides.roads[${ids.join(",")}]`, code: ValidationCode.DuplicateRoad, message: "use one override for the grouped road" });
      const { line, override } = manual[0] ?? group[0]!;
      const measured = group.every(({ line }) => line.width !== null) ? group.reduce((a, b) => (a.line.width! <= b.line.width! ? a : b)).line : undefined;
      const contacts = group.reduce<Contact[]>((all, c) => all.concat(c.contacts), []);
      const knownEdges = group.reduce<Segment[]>((all, c) => (c.offset ? all.concat(c.line.segments.map((s) => nearEdge(s, site, c.offset!))) : all), []);
      const boundaries = group.every((c) => c.offset !== null) ? knownEdges : [];
      const setback =
        footprint && boundaries.length
          ? Math.min(
              ...boundaries.map((s) =>
                footprint.intersectsCoordinate(s.a) || footprint.intersectsCoordinate(s.b)
                  ? 0
                  : Math.min(...footprintEdges.map((edge) => segmentDistance(edge, s))),
              ),
            )
          : undefined;
      return {
        contacts,
        boundaries,
        draft: {
          id: line.id,
          ids,
          name: this.sourced(line.name, SourceDataset.Centrelines, ids, override?.name),
          row: this.sourced<number | undefined>(measured?.width ?? undefined, SourceDataset.RoadSurvey, measured ? [measured.id] : ids, override?.row),
          road_row_source: override?.row !== undefined ? RowSource.Manual : measured ? RowSource.SurveyGeometry : null,
          bma_width_m: group.map(({ line }) => this.sourced(line.bmaWidth, SourceDataset.Centrelines, [line.id])),
          public: this.sourced(PublicStatus.Unknown, SourceDataset.MapDefault, ids, override?.public),
          frontage: this.sourced<number | undefined>(
            group.every((c) => c.offset !== null) ? continuousFrontage(contacts, perimeter) : undefined,
            SourceDataset.RoadSurvey,
            ids,
            override?.frontage,
          ),
          buildingSetback: this.sourced(setback, SourceDataset.RoadSurvey, ids, override?.buildingSetback),
          connectsToRow: this.sourced<number | null>(null, SourceDataset.MapDefault, ids, override?.connectsToRow),
          onwardSuggestion: this.onward(group.map(({ line }) => line)),
        },
      };
    });

    const cornerCandidates: { ids: string[]; value: Corner | undefined }[] = [];
    const flankCandidates: { ids: string[]; value: Flanking | undefined }[] = [];
    for (const [i, a] of roads.entries())
      for (const b of roads.slice(i + 1)) {
        if (a.draft.row.value === b.draft.row.value || a.draft.row.value === undefined || b.draft.row.value === undefined) continue;
        const [narrower, wider] = a.draft.row.value < b.draft.row.value ? [a, b] : [b, a];
        const names = { narrower: narrower.draft.name.value, wider: wider.draft.name.value };
        const ids = [...narrower.draft.ids, ...wider.draft.ids];
        let corner: Contact | undefined;
        let flank: { distance: number; wider: Contact } | undefined;
        for (const n of narrower.contacts)
          for (const w of wider.contacts) {
            const gap = Math.min(Math.abs(n.start - w.end), Math.abs(n.end - w.start));
            const angle = dot(n.plot.outward, w.plot.outward);
            if (
              Math.abs(angle) <= Math.cos(Math.PI / 6) &&
              Math.min(gap, perimeter - gap) <= edgeTolerance * 2 &&
              segmentDistance(n.road, w.road) <= edgeTolerance * 2
            ) {
              if (!corner || n.road.length > corner.road.length) corner = n;
            }
            if (flanking(n, w)) {
              const distance = segmentDistance(n.road, w.road);
              if (!flank || distance < flank.distance) flank = { distance, wider: w };
            }
          }
        if (corner) cornerCandidates.push({ ids, value: footprint ? { ...names, buildingLengthAlongNarrower: spanAlong(footprint, corner.road) } : undefined });
        if (flank)
          flankCandidates.push({
            ids,
            value: footprint ? { ...names, spacing: flank.distance, buildingWidthAlongWider: spanAlong(footprint, flank.wider.road) } : undefined,
          });
      }
    function checkPair(path: string, pairs: { value: unknown }[], override: unknown) {
      if (override !== undefined) return;
      if (pairs.length > 1)
        issues.push({ path, code: ValidationCode.Required, message: "multiple mapped pairs; confirm the applicable pair or explicitly supply null" });
      else if (pairs.length && !pairs[0]?.value)
        issues.push({ path, code: ValidationCode.Required, message: "supply a footprint or confirmed pair dimensions" });
    }
    checkPair("plot.cornerRoads", cornerCandidates, overrides.cornerRoads);
    checkPair("plot.flankingRoads", flankCandidates, overrides.flankingRoads);
    const nearest = this.stations
      .map((station) => {
        const p = point((station.getGeometry() as Point).getCoordinates());
        return { id: String(station.getId()), distance: polygon.intersectsCoordinate(p) ? 0 : Math.hypot(...delta(p, point(polygon.getClosestPoint(p)))) };
      })
      .sort((a, b) => a.distance - b.distance)[0];

    return {
      zone: this.sourced(ZoneArea.P3_27, SourceDataset.Zoning, [this.zoneId], overrides.zone),
      landArea: this.sourced(polygon.getArea(), SourceDataset.DrawnPlot, ["plot"], overrides.landArea),
      stationDistanceM: this.sourced<number | null>(
        nearest?.distance ?? null,
        SourceDataset.StationPoints,
        nearest ? [nearest.id] : [],
        overrides.stationDistanceM,
      ),
      use: this.sourced(useByBuilding[buildingType], SourceDataset.MapDefault, [buildingType], overrides.use),
      greenAreaBasis: this.sourced(GreenAreaBasis.ActualFloorArea, SourceDataset.MapDefault, ["green-area-basis"], overrides.greenAreaBasis),
      roads,
      cornerCandidates: cornerCandidates.map((p) => p.ids),
      flankingCandidates: flankCandidates.map((p) => p.ids),
      cornerRoads: this.sourced<Corner | null | undefined>(
        cornerCandidates.length === 1 ? cornerCandidates[0]?.value : undefined,
        SourceDataset.RoadSurvey,
        cornerCandidates[0]?.ids ?? [],
        overrides.cornerRoads,
      ),
      flankingRoads: this.sourced<Flanking | null | undefined>(
        flankCandidates.length === 1 ? flankCandidates[0]?.value : undefined,
        SourceDataset.RoadSurvey,
        flankCandidates[0]?.ids ?? [],
        overrides.flankingRoads,
      ),
      wideRoad: this.sourced<WideRoad | null | undefined>(undefined, SourceDataset.MapDefault, [], overrides.wideRoad),
      issues,
    };
  }

  // The preview is usable before a design is supplied. The input handoff below
  // refuses missing required measurements rather than using placeholder numbers.
  derive(options: DrawnInput & { footprint?: Polygon }) {
    const { roads, ...plot } = this.deriveGeometry(options);
    return { ...plot, roads: roads.map(({ draft }) => draft) };
  }

  build(options: DrawnInput & { design: Design }) {
    const { design } = options;
    if (!design?.building) throw new ValidationError({ issues: [{ path: "building", code: ValidationCode.Required, message: "supply a building design" }] });
    if (design.roofPoints && design.building.heightPoints) {
      throw new ValidationError({
        issues: [{ path: "building.heightPoints", code: ValidationCode.WrongType, message: "supply roof coordinates or measured height points, not both" }],
      });
    }
    const footprint = design.footprint === undefined ? undefined : new Polygon([design.footprint]);
    const { roads, ...derived } = this.deriveGeometry({ ...options, footprint });
    const footprintArea = this.sourced(footprint?.getArea(), SourceDataset.Design, ["footprint"], design.building.footprint);
    const issues = derived.issues.slice();
    const heightPointDistances: Record<string, Sourced<number | undefined>>[] = [];
    const heightPoints =
      design.building.heightPoints ??
      design.roofPoints?.map(({ coordinate, height, label, rooftopStructure, distances: overrides }, i) => {
        if (!coordinate || coordinate.length !== 2 || !coordinate.every(Number.isFinite) || !options.polygon.intersectsCoordinate(coordinate)) {
          throw new ValidationError({
            issues: [{ path: `building.roofPoints[${i}]`, code: ValidationCode.WrongType, message: "supply a finite UTM 47N point within the plot" }],
          });
        }
        const sources: Record<string, Sourced<number | undefined>> = Object.create(null);
        const distances: Record<string, number> = Object.assign(Object.create(null), overrides);
        for (const { draft, boundaries } of roads) {
          const name = draft.name.value;
          const sourced = this.sourced(
            boundaries.length ? Math.min(...boundaries.map((s) => distanceToSegment(coordinate, s))) : undefined,
            SourceDataset.RoadSurvey,
            draft.ids,
            distances[name],
          );
          sources[name] = sourced;
          if (sourced.value === undefined)
            issues.push({
              path: `building.heightPoints[${i}].distances[${name}]`,
              code: ValidationCode.Required,
              message: "supply a surveyed distance to the road",
            });
          else distances[name] = sourced.value;
        }
        heightPointDistances.push(sources);
        return { height, label, rooftopStructure, distances };
      });
    const plot = {
      zone: derived.zone.value,
      landArea: derived.landArea.value,
      stationDistanceM: derived.stationDistanceM.value,
      roads: roads.map(({ draft: road }) => ({
        name: road.name.value,
        row: road.row.value,
        public: road.public.value,
        frontage: road.frontage.value,
        connectsToRow: road.connectsToRow.value,
        buildingSetback: road.buildingSetback.value,
      })),
      cornerRoads: derived.cornerRoads.value ?? undefined,
      flankingRoads: derived.flankingRoads.value ?? undefined,
      wideRoad: derived.wideRoad.value ?? undefined,
    };
    const building = { ...design.building, use: derived.use.value, footprint: footprintArea.value, heightPoints };
    const input = { plot, building, options: { greenAreaBasis: derived.greenAreaBasis.value } satisfies Options };
    issues.push(...validateInputs(input));
    plot.roads.forEach((road, i) => {
      if (road.buildingSetback === undefined)
        issues.push({ path: `plot.roads[${i}].buildingSetback`, code: ValidationCode.Required, message: "supply a building footprint or surveyed setback" });
      if (road.row === undefined)
        issues.push({ path: `overrides.roads[${roads[i]!.draft.id}].row`, code: ValidationCode.Required, message: "no survey width; enter the ROW manually" });
    });
    if (issues.length) throw new ValidationError({ issues });
    // The SDK's strict runtime validator checked the optional draft numbers above.
    return {
      input: { ...input, plot: plot as Plot, building: building as Building },
      provenance: { ...derived, roads: roads.map(({ draft }) => draft), footprintArea, heightPointDistances },
    };
  }
}
