import type Polygon from "ol/geom/Polygon.js";
import type MultiPolygon from "ol/geom/MultiPolygon.js";
import type Feature from "ol/Feature.js";
import type { Evaluation } from "@gm-bangkok/sdk";
import clip, { type Polygon as Rings } from "polygon-clipping";
import { point, vertex, type EN } from "./context";
import type { BuildingType, FarBonus, MapMode, PlanRevision, RowSource, ZoneCode } from "./enums";
import type { FootprintDefinition } from "./plot-selection";
import type { Design, PlotOverrides, PlotSdkAdapter } from "./plot-sdk";

export interface RoadReference {
  near: EN;
  opposite: EN;
  direction: EN;
}

export type PlotDefinition = FootprintDefinition | { method: MapMode.Grid; precisionM: number };

export interface PlotInput {
  plan_revision: PlanRevision;
  zone_code: ZoneCode | null;
  building_type: BuildingType | null;
  bonus_flags: FarBonus[];
  plot_utm: EN[];
  plot_area_m2: number;
  facing_road_id: string | null;
  road_row_m: number | null;
  road_row_source: RowSource | null;
  road_reference: RoadReference | null;
  transit_dist_m: number | null;
  canal_dist_m: number | null;
  definition?: PlotDefinition;
  sdk: {
    preview: ReturnType<PlotSdkAdapter["derive"]>;
    evaluate(options: { design: Design; overrides?: PlotOverrides }): Promise<ReturnType<PlotSdkAdapter["build"]> & { evaluation: Evaluation }>;
  } | null;
}

export function crosses(a: EN, b: EN, c: EN, d: EN) {
  const cross = (p: EN, q: EN, r: EN) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const overlaps = (i: 0 | 1) => Math.max(Math.min(a[i], b[i]), Math.min(c[i], d[i])) <= Math.min(Math.max(a[i], b[i]), Math.max(c[i], d[i]));
  return overlaps(0) && overlaps(1) && cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0;
}

function outerRing(polygon: Polygon) {
  const ring = polygon.getCoordinates()[0];
  if (!ring) throw new RangeError("Polygon has no outer ring");
  return ring;
}

export function isValid(plot: Polygon) {
  const ring = outerRing(plot);
  const segments = ring.length - 1;
  if (segments < 3 || plot.getArea() <= 0.01) return false;
  for (let i = 0; i < segments; i++) {
    const a = vertex(ring, i),
      b = vertex(ring, i + 1);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001) return false;
    for (let j = i + 2; j < segments; j++) {
      if (i === 0 && j === segments - 1) continue;
      if (crosses(a, b, vertex(ring, j), vertex(ring, j + 1))) return false;
    }
  }
  return true;
}

export function inZone(options: { plot: Polygon; zone: Polygon | MultiPolygon }) {
  return clip.difference(options.plot.getCoordinates() as Rings, options.zone.getCoordinates() as Rings | Rings[]).length === 0;
}

export function waterDistance(options: { plot: Polygon; water: Polygon }) {
  const { plot, water } = options;
  const plotRing = outerRing(plot);
  const rings = water.getCoordinates();
  if (water.intersectsCoordinate(vertex(plotRing, 0)) || plot.intersectsCoordinate(vertex(outerRing(water), 0))) return 0;
  let min = Infinity;
  for (let i = 1; i < plotRing.length; i++) {
    const p = vertex(plotRing, i);
    const q = point(water.getClosestPoint(p));
    min = Math.min(min, Math.hypot(q[0] - p[0], q[1] - p[1]));
    for (const ring of rings)
      for (let j = 1; j < ring.length; j++) {
        if (crosses(vertex(plotRing, i - 1), p, vertex(ring, j - 1), vertex(ring, j))) return 0;
      }
  }
  for (const ring of rings)
    for (const c of ring) {
      const p = point(c);
      const q = point(plot.getClosestPoint(p));
      min = Math.min(min, Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
  return min;
}

export function roadReference(options: { road: Feature; plot: Polygon; width: number }): RoadReference | null {
  const { road, plot, width } = options;
  const edges = road.get("row_edges") as [EN, EN] | null;
  const direction = road.get("row_direction") as EN | null;
  if (!edges || !direction) return null;
  const p = point(plot.getInteriorPoint().getCoordinates());
  const distance = ([e, n]: EN) => Math.hypot(p[0] - e, p[1] - n);
  const [near, far] = distance(edges[0]) < distance(edges[1]) ? edges : [edges[1], edges[0]];
  const length = Math.hypot(far[0] - near[0], far[1] - near[1]);
  return { near, opposite: [near[0] + ((far[0] - near[0]) * width) / length, near[1] + ((far[1] - near[1]) * width) / length], direction };
}
