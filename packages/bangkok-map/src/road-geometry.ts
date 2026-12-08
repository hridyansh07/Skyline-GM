import type Feature from "ol/Feature.js";
import type LineString from "ol/geom/LineString.js";
import type Polygon from "ol/geom/Polygon.js";
import { point, type EN } from "./context";

// Tolerances for proposing frontage from survey geometry, not legal distances.
export const edgeTolerance = 2;
const alignment = Math.cos(Math.PI / 6);
export const delta = (a: EN, b: EN): EN => [a[0] - b[0], a[1] - b[1]];
export const dot = (a: EN, b: EN) => a[0] * b[0] + a[1] * b[1];
const add = (a: EN, b: EN, t: number): EN => [a[0] + b[0] * t, a[1] + b[1] * t];
const clamp = (x: number, max: number) => Math.max(0, Math.min(max, x));
export const left = ([x, y]: EN): EN => [-y, x];

export function segment(a: EN, b: EN) {
  const d = delta(b, a);
  const length = Math.hypot(...d);
  return { a, b, length, direction: (length ? [d[0] / length, d[1] / length] : [0, 0]) as EN };
}

export type Segment = ReturnType<typeof segment>;

export function segments(line: number[][]) {
  return line
    .slice(1)
    .map((b, i) => segment(point(line[i]), point(b)))
    .filter((s) => s.length > 0);
}

export function distanceToSegment(p: EN, s: Segment) {
  const t = clamp(dot(delta(p, s.a), s.direction), s.length);
  return Math.hypot(...delta(p, add(s.a, s.direction, t)));
}

export function centerline({ feature }: { feature: Feature }) {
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

export type Centerline = ReturnType<typeof centerline>;

export function segmentDistance(a: Segment, b: Segment) {
  const perpendicular = left(b.direction);
  const rise = dot(delta(a.b, a.a), perpendicular);
  if (rise !== 0) {
    const t = dot(delta(b.a, a.a), perpendicular) / rise;
    const x = dot(delta(add(a.a, a.direction, t * a.length), b.a), b.direction);
    if (t >= 0 && t <= 1 && x >= 0 && x <= b.length) return 0;
  }
  return Math.min(distanceToSegment(a.a, b), distanceToSegment(a.b, b), distanceToSegment(b.a, a), distanceToSegment(b.b, a));
}

// Offset a centreline piece toward the site. Measured near edges stay fixed
// when a legal ROW override changes the width to the opposite boundary.
export function nearEdge(centre: Segment, site: EN, offsets: EN) {
  const n = left(centre.direction);
  const signed = dot(delta(site, centre.a), n) < 0 ? -offsets[1] : offsets[0];
  return segment(add(centre.a, n, signed), add(centre.b, n, signed));
}

export interface PlotEdge extends Segment {
  start: number;
  outward: EN;
}

export function plotEdges(plot: Polygon): PlotEdge[] {
  const ring = plot.getCoordinates()[0]!;
  const edges = segments(ring);
  const origin = point(ring[0]);
  const ccw = edges.reduce((area, s) => area + dot(delta(s.b, origin), left(delta(s.a, origin))), 0) > 0;
  let start = 0;
  return edges.map((s) => {
    const [x, y] = left(s.direction);
    const edge = { ...s, start, outward: (ccw ? [-x, -y] : [x, y]) as EN };
    start += s.length;
    return edge;
  });
}

export interface Contact {
  plot: PlotEdge;
  road: Segment;
  start: number;
  end: number;
}

export function frontageContact(plot: PlotEdge, centre: Segment, offsets: EN, tolerance: number): Contact | undefined {
  if (Math.abs(dot(plot.direction, centre.direction)) < alignment) return;
  const mid = add(plot.a, plot.direction, plot.length / 2);
  const near = nearEdge(centre, mid, offsets);
  const normal = left(near.direction);
  const along = [dot(delta(plot.a, near.a), near.direction), dot(plot.direction, near.direction)] as const;
  const across = [dot(delta(plot.a, near.a), normal), dot(plot.direction, normal)] as const;
  let lo = 0,
    hi = plot.length;
  for (const [[value, rate], min, max] of [
    [along, 0, near.length],
    [across, -tolerance, tolerance],
  ] as const) {
    if (Math.abs(rate) < 1e-10) {
      if (value < min || value > max) return;
      continue;
    }
    const a = (min - value) / rate,
      b = (max - value) / rate;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  if (hi - lo < 0.05) return;
  const at = add(plot.a, plot.direction, (lo + hi) / 2);
  const centreAt = add(centre.a, centre.direction, clamp(dot(delta(at, centre.a), centre.direction), centre.length));
  // Ignore centreline crossings and parallel roads on the inside of the site.
  if (dot(delta(centreAt, at), plot.outward) < -0.05) return;
  const onRoad = (t: number) => add(near.a, near.direction, clamp(along[0] + along[1] * t, near.length));
  return { plot, road: segment(onRoad(lo), onRoad(hi)), start: plot.start + lo, end: plot.start + hi };
}

export function roadContacts({ edges, line, offsets = line.offsets }: { edges: PlotEdge[]; line: Centerline; offsets?: EN | null }) {
  const searchHalf = (line.bmaWidth ?? 0) / 2;
  const contacts: Contact[] = [];
  for (const edge of edges)
    for (const s of line.segments) {
      const contact = frontageContact(edge, s, offsets ?? [searchHalf, searchHalf], offsets || searchHalf ? edgeTolerance : edgeTolerance + 1);
      if (contact) contacts.push(contact);
    }
  return contacts;
}

export function cornerContact({ a, b, perimeter }: { a: Contact; b: Contact; perimeter: number }) {
  const endpointGaps = [Math.abs(a.start - b.end), Math.abs(a.end - b.start)];
  return (
    Math.abs(dot(a.plot.outward, b.plot.outward)) <= alignment &&
    endpointGaps.some((gap) => Math.min(gap, perimeter - gap) <= edgeTolerance * 2) &&
    segmentDistance(a.road, b.road) <= edgeTolerance * 2
  );
}

export function continuousFrontage(contacts: Contact[], perimeter: number) {
  const ranges: { start: number; end: number }[] = [];
  for (const { start, end } of contacts.slice().sort((a, b) => a.start - b.start)) {
    const last = ranges[ranges.length - 1];
    if (last && start <= last.end + 0.001) last.end = Math.max(last.end, end);
    else ranges.push({ start, end });
  }
  const first = ranges[0],
    last = ranges[ranges.length - 1];
  if (first && last && first !== last && first.start < 0.001 && perimeter - last.end < 0.001) {
    last.end += first.end;
    ranges.shift();
  }
  return Math.max(0, ...ranges.map(({ start, end }) => end - start));
}

export function flanking(a: Contact, b: Contact) {
  if (dot(a.plot.outward, b.plot.outward) > -alignment) return false;
  const axis = a.road.direction;
  const a0 = 0,
    a1 = a.road.length;
  const b0 = dot(delta(b.road.a, a.road.a), axis),
    b1 = dot(delta(b.road.b, a.road.a), axis);
  return Math.min(a1, Math.max(b0, b1)) - Math.max(a0, Math.min(b0, b1)) > 0;
}

export function spanAlong(footprint: Polygon, road: Segment) {
  const projected = footprint.getCoordinates()[0]!.map((p) => dot(delta(point(p), road.a), road.direction));
  return Math.max(...projected) - Math.min(...projected);
}
