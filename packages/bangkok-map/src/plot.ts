import type Polygon from "ol/geom/Polygon.js";
import type MultiPolygon from "ol/geom/MultiPolygon.js";
import type Feature from "ol/Feature.js";
import clip, { type Polygon as Rings } from "polygon-clipping";
import type { EN } from "./context";

// Map-side proposal only. The legal workstream must confirm the semantics before a solver consumes it.
export interface PlotInput {
  plan_revision: "BCP_2013_BE2556";
  zone_code: string | null;
  building_type: "condo" | "office" | "hotel";
  bonus_flags: ("public_open_space" | "stormwater_detention" | "green_building" | "public_parking")[];
  plot_utm: EN[];
  plot_area_m2: number;
  facing_road_id: string | null;
  road_row_m: number | null;
  road_row_source: "survey_geometry" | "manual" | null;
  road_reference: { near: EN; opposite: EN; direction: EN } | null;
  transit_dist_m: number | null;
  canal_dist_m: number | null;
}

function crosses(a: number[], b: number[], c: number[], d: number[]) {
  const cross = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return (
    [0, 1].every((i) => Math.max(Math.min(a[i], b[i]), Math.min(c[i], d[i])) <= Math.min(Math.max(a[i], b[i]), Math.max(c[i], d[i]))) &&
    cross(a, b, c) * cross(a, b, d) <= 0 &&
    cross(c, d, a) * cross(c, d, b) <= 0
  );
}

export function isValid(plot: Polygon) {
  const ring = plot.getCoordinates()[0];
  const segments = ring.length - 1;
  if (segments < 3 || plot.getArea() <= 0.01) return false;
  for (let i = 0; i < segments; i++) {
    if (Math.hypot(ring[i][0] - ring[i + 1][0], ring[i][1] - ring[i + 1][1]) < 0.001) return false;
    for (let j = i + 2; j < segments; j++) {
      if (i === 0 && j === segments - 1) continue;
      if (crosses(ring[i], ring[i + 1], ring[j], ring[j + 1])) return false;
    }
  }
  return true;
}

export function inZone(plot: Polygon, zone: Polygon | MultiPolygon) {
  return clip.difference(plot.getCoordinates() as Rings, zone.getCoordinates() as Rings | Rings[]).length === 0;
}

export function waterDistance(plot: Polygon, water: Polygon) {
  const [plotRing] = plot.getCoordinates();
  const rings = water.getCoordinates();
  if (water.intersectsCoordinate(plotRing[0]) || plot.intersectsCoordinate(rings[0][0])) return 0;
  let min = Infinity;
  for (let i = 1; i < plotRing.length; i++) {
    const p = plotRing[i];
    const q = water.getClosestPoint(p);
    min = Math.min(min, Math.hypot(q[0] - p[0], q[1] - p[1]));
    for (const ring of rings)
      for (let j = 1; j < ring.length; j++) {
        if (crosses(plotRing[i - 1], p, ring[j - 1], ring[j])) return 0;
      }
  }
  for (const ring of rings)
    for (const p of ring) {
      const q = plot.getClosestPoint(p);
      min = Math.min(min, Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
  return min;
}

export function roadReference(road: Feature, plot: Polygon, width: number): PlotInput["road_reference"] {
  const edges = road.get("row_edges") as [EN, EN] | null;
  const direction = road.get("row_direction") as EN | null;
  if (!edges || !direction) return null;
  const p = plot.getInteriorPoint().getCoordinates();
  const distance = ([e, n]: EN) => Math.hypot(p[0] - e, p[1] - n);
  const [near, far] = distance(edges[0]) < distance(edges[1]) ? edges : [edges[1], edges[0]];
  const length = Math.hypot(far[0] - near[0], far[1] - near[1]);
  return { near, opposite: [near[0] + ((far[0] - near[0]) * width) / length, near[1] + ((far[1] - near[1]) * width) / length], direction };
}
