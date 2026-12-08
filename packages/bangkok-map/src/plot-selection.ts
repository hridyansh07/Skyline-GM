import type Feature from "ol/Feature.js";
import { buffer } from "ol/extent.js";
import Polygon from "ol/geom/Polygon.js";
import type VectorSource from "ol/source/Vector.js";
import clip, { type Polygon as Rings } from "polygon-clipping";
import type { EN } from "./context";
import { MapMode } from "./enums";
import { isValid } from "./plot";
import { centerline, continuousFrontage, cornerContact, delta, distanceToSegment, dot, left, plotEdges, roadContacts, type Segment } from "./road-geometry";
import { ValidationCode, ValidationError } from "./validate";

export interface FootprintDefinition {
  method: MapMode.Chain;
  footprintIds: string[];
  roads: { id: string; name: string; segmentIds: string[]; frontageM: number; nearEdges: [EN, EN][] }[];
  cornerPairs: [string, string][];
}

interface Selection {
  polygon: Polygon;
  definition: FootprintDefinition;
}

// Test the open intervals on a centreline between polygon boundary crossings.
// A line along the boundary, or touching only a vertex, does not cross the site.
function crossesInterior({ line, polygon, edges }: { line: Segment; polygon: Polygon; edges: Segment[] }) {
  const normal = left(line.direction);
  const cuts = [0, line.length];
  for (const edge of edges) {
    const rise = dot(edge.direction, normal);
    if (Math.abs(rise) < 1e-10) continue;
    const offset = delta(edge.a, line.a);
    const t = -dot(offset, normal) / rise;
    const along = dot(offset, line.direction) + t * dot(edge.direction, line.direction);
    if (t >= -1e-8 && t <= edge.length + 1e-8 && along > 0 && along < line.length) cuts.push(along);
  }
  cuts.sort((a, b) => a - b);
  return cuts.slice(1).some((end, i) => {
    const start = cuts[i]!;
    if (end - start < 1e-7) return false;
    const mid = (end + start) / 2;
    const coordinate: EN = [line.a[0] + mid * line.direction[0], line.a[1] + mid * line.direction[1]];
    return polygon.intersectsCoordinate(coordinate) && edges.every((edge) => distanceToSegment(coordinate, edge) > 1e-7);
  });
}

export class FootprintChain {
  private readonly roads: VectorSource<Feature>;
  private readonly surfaces: VectorSource<Feature>;
  private readonly history: Selection[] = [];

  constructor({ roads, surfaces }: { roads: VectorSource<Feature>; surfaces: VectorSource<Feature> }) {
    this.roads = roads;
    this.surfaces = surfaces;
  }

  get current() {
    return this.history[this.history.length - 1];
  }

  clear() {
    this.history.length = 0;
  }

  undo() {
    this.history.pop();
    return this.current;
  }

  add({ feature }: { feature: Feature }) {
    const reject = (message: string): never => {
      throw new ValidationError({ issues: [{ path: "plot.footprints", code: ValidationCode.BadGeometry, message }] });
    };
    const id = String(feature.getId());
    const previous = this.current;
    const ids = previous?.definition.footprintIds ?? [];
    if (ids.includes(id)) return previous!;
    const candidate = feature.getGeometry() as Polygon;
    const rings = candidate.getCoordinates() as Rings;
    const union = previous ? clip.union(previous.polygon.getCoordinates() as Rings, rings) : [rings];
    if (union.length !== 1) reject("Can’t join here. Footprints must share an edge; gaps and roads can’t be crossed.");
    if (union[0]!.length !== 1) reject("This selection would enclose a hole. Choose footprints that form one outline.");
    const polygon = new Polygon(union[0]!);
    if (!isValid(polygon)) reject("These footprints don’t form a valid outline.");

    const extent = polygon.getExtent();
    for (const surface of this.surfaces.getFeaturesInExtent(extent)) {
      const geometry = surface.getGeometry() as Polygon;
      if (clip.intersection(union, geometry.getCoordinates() as Rings).some((part) => new Polygon(part).getArea() > 1e-6)) {
        reject("Can’t select this outline because it overlaps a mapped road surface.");
      }
    }
    const edges = plotEdges(polygon);
    const perimeter = edges.reduce((total, edge) => total + edge.length, 0);
    const groups = new Map<string, { name: string; segmentIds: string[]; contacts: ReturnType<typeof roadContacts> }>();
    for (const feature of this.roads.getFeaturesInExtent(buffer(extent, 32))) {
      const line = centerline({ feature });
      if (line.segments.some((s) => crossesInterior({ line: s, polygon, edges }))) reject("Can’t select this outline because it crosses a mapped road.");
      const contacts = roadContacts({ edges, line });
      if (!contacts.length) continue;
      const group = groups.get(line.key) ?? { name: line.name, segmentIds: [], contacts: [] };
      group.segmentIds.push(line.id);
      group.contacts = group.contacts.concat(contacts);
      groups.set(line.key, group);
    }

    const roads: FootprintDefinition["roads"] = [];
    const cornerPairs: FootprintDefinition["cornerPairs"] = [];
    const entries = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [i, [id, group]] of entries.entries()) {
      const { name, segmentIds, contacts } = group;
      roads.push({
        id,
        name,
        segmentIds: segmentIds.sort(),
        frontageM: continuousFrontage(contacts, perimeter),
        nearEdges: contacts.map(({ road }) => [road.a, road.b]),
      });
      for (const [otherId, other] of entries.slice(i + 1)) {
        if (contacts.some((a) => other.contacts.some((b) => cornerContact({ a, b, perimeter })))) cornerPairs.push([id, otherId]);
      }
    }
    const selection: Selection = { polygon, definition: { method: MapMode.Chain, footprintIds: [...ids, id], roads, cornerPairs } };
    this.history.push(selection);
    return selection;
  }
}
