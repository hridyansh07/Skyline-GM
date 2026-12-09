import type Feature from "ol/Feature.js";
import LineString from "ol/geom/LineString.js";
import Point from "ol/geom/Point.js";
import Polygon from "ol/geom/Polygon.js";
import type VectorSource from "ol/source/Vector.js";
import clip, { type Polygon as Rings } from "polygon-clipping";
import { point, type EN } from "./context";
import { FeatureKind, MapMode } from "./enums";
import { crosses } from "./plot";
import { delta, distanceToSegment, dot, left, segments, type Segment } from "./road-geometry";
import { ValidationCode, ValidationError } from "./validate";

type Attempt = Polygon | LineString | Point;
const epsilon = 1e-7; // well below the snapshot's millimetre coordinate grid

// Split the line at every boundary crossing before testing the intervening
// spans. A line along a polygon edge or only touching it stays outside.
function crossesInterior({ line, polygon, edges }: { line: Segment; polygon: Polygon; edges: Segment[] }) {
  const normal = left(line.direction);
  const cuts = [0, line.length];
  for (const edge of edges) {
    const offset = delta(edge.a, line.a);
    const rise = dot(edge.direction, normal);
    if (Math.abs(rise) < 1e-10) {
      if (Math.abs(dot(offset, normal)) <= epsilon) {
        for (const p of [edge.a, edge.b]) {
          const at = dot(delta(p, line.a), line.direction);
          if (at > 0 && at < line.length) cuts.push(at);
        }
      }
      continue;
    }
    const t = -dot(offset, normal) / rise;
    const along = dot(offset, line.direction) + t * dot(edge.direction, line.direction);
    if (t >= -epsilon && t <= edge.length + epsilon && along > 0 && along < line.length) cuts.push(along);
  }
  cuts.sort((a, b) => a - b);
  return cuts.slice(1).some((end, i) => {
    const start = cuts[i]!;
    if (end - start <= epsilon) return false;
    const mid = (end + start) / 2;
    const coordinate: EN = [line.a[0] + mid * line.direction[0], line.a[1] + mid * line.direction[1]];
    return polygon.intersectsCoordinate(coordinate) && edges.every((edge) => distanceToSegment(coordinate, edge) > epsilon);
  });
}

function overlapsLine({ a, b }: { a: Segment; b: Segment }) {
  const normal = left(a.direction);
  const start = delta(b.a, a.a);
  const end = delta(b.b, a.a);
  if (Math.abs(dot(start, normal)) > epsilon || Math.abs(dot(end, normal)) > epsilon) return false;
  const x = dot(start, a.direction);
  const y = dot(end, a.direction);
  return Math.min(a.length, Math.max(x, y)) - Math.max(0, Math.min(x, y)) > epsilon;
}

export class PlotBarrierError extends ValidationError {
  readonly geometry: Attempt;
  readonly centreline?: LineString;

  constructor({ geometry, mode, obstacle, centreline }: { geometry: Attempt; mode: MapMode.Chain | MapMode.Grid; obstacle: string; centreline?: LineString }) {
    const subject =
      mode === MapMode.Chain ? "This footprint selection" : geometry instanceof LineString ? "That edge" : geometry instanceof Point ? "That dot" : "This plot";
    super({
      issues: [
        {
          path: `plot.${mode}`,
          code: ValidationCode.BadGeometry,
          message: `${subject} would include ${obstacle}. Choose a different ${mode === MapMode.Chain ? "footprint" : "dot"}.`,
        },
      ],
    });
    this.geometry = geometry;
    this.centreline = centreline;
  }
}

export class PlotBarriers {
  private readonly source: VectorSource<Feature>;

  constructor({ source }: { source: VectorSource<Feature> }) {
    this.source = source;
  }

  validate({ geometry, mode }: { geometry: Attempt; mode: MapMode.Chain | MapMode.Grid }) {
    const polygon = geometry instanceof Polygon ? geometry : undefined;
    const edges = polygon ? polygon.getCoordinates().reduce<Segment[]>((all, ring) => all.concat(segments(ring)), []) : [];
    const line = geometry instanceof LineString ? segments(geometry.getCoordinates())[0]! : undefined;
    const vertex = geometry instanceof Point ? point(geometry.getCoordinates()) : undefined;
    const reject = ({ obstacle, centreline }: { obstacle: string; centreline?: LineString }): never => {
      throw new PlotBarrierError({ geometry, mode, obstacle, centreline });
    };
    for (const feature of this.source.getFeaturesInExtent(geometry.getExtent())) {
      const kind = feature.get("kind") as FeatureKind;
      const barrier = feature.getGeometry();
      if (barrier instanceof Polygon) {
        const rings = barrier.getCoordinates() as Rings;
        const boundary = line || vertex ? rings.reduce<Segment[]>((all, ring) => all.concat(segments(ring)), []) : [];
        if (
          (polygon && clip.intersection(polygon.getCoordinates() as Rings, rings).length > 0) ||
          (line && crossesInterior({ line, polygon: barrier, edges: boundary })) ||
          (vertex && barrier.intersectsCoordinate(vertex) && boundary.every((edge) => distanceToSegment(vertex, edge) > epsilon))
        )
          reject({ obstacle: kind === FeatureKind.Water ? "a mapped waterway" : "a mapped road surface" });
      } else if (barrier instanceof LineString) {
        if (
          segments(barrier.getCoordinates()).some(
            (road) =>
              (polygon && (crossesInterior({ line: road, polygon, edges }) || edges.some((edge) => overlapsLine({ a: edge, b: road })))) ||
              (line && crosses(line.a, line.b, road.a, road.b)) ||
              (vertex && distanceToSegment(vertex, road) <= epsilon),
          )
        )
          reject({ obstacle: "a mapped road centreline", centreline: barrier });
      } else if (barrier instanceof Point && mode === MapMode.Chain && polygon?.intersectsCoordinate(barrier.getCoordinates())) {
        reject({ obstacle: "a mapped MRT station point" });
      }
    }
  }
}
