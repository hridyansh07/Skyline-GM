import type Feature from "ol/Feature.js";
import { buffer } from "ol/extent.js";
import Polygon from "ol/geom/Polygon.js";
import type VectorSource from "ol/source/Vector.js";
import clip, { type Polygon as Rings } from "polygon-clipping";
import type { EN } from "./context";
import { MapMode } from "./enums";
import { isValid } from "./plot";
import type { PlotBarriers } from "./plot-barriers";
import { centerline, continuousFrontage, cornerContact, plotEdges, roadContacts, segmentDistance, segments } from "./road-geometry";
import { ValidationCode, ValidationError } from "./validate";

export interface FootprintDefinition {
  method: MapMode.Chain;
  footprintIds: string[];
  roads: { id: string; name: string; segmentIds: string[]; frontageM: number; nearEdges: [EN, EN][] }[];
  cornerPairs: [string, string][];
}

interface Selection {
  footprint: Polygon;
  polygon: Polygon;
  definition: FootprintDefinition;
}

function bridge({ a, b }: { a: EN[]; b: EN[] }): Rings {
  const points = a.concat(b).sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
  const half = (ordered: EN[]) => {
    const hull: EN[] = [];
    for (const p of ordered) {
      while (hull.length >= 2) {
        const [x, y] = hull[hull.length - 2]!;
        const [u, v] = hull[hull.length - 1]!;
        if ((u - x) * (p[1] - y) - (v - y) * (p[0] - x) > 0) break;
        hull.pop();
      }
      hull.push(p);
    }
    hull.pop();
    return hull;
  };
  const lower = half(points);
  return [[...lower, ...half(points.reverse()), lower[0]!]];
}

export class FootprintChain {
  private readonly roads: VectorSource<Feature>;
  private readonly barriers: PlotBarriers;
  private readonly history: Selection[] = [];

  constructor({ roads, barriers }: { roads: VectorSource<Feature>; barriers: PlotBarriers }) {
    this.roads = roads;
    this.barriers = barriers;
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
    let union = previous ? clip.union(previous.polygon.getCoordinates() as Rings, rings) : [rings];
    if (previous && union.length > 1) {
      // Fill the local gap without taking the convex hull of the entire chain.
      const candidateEdges = segments(rings[0]!);
      let nearest: EN[] | undefined;
      let distance = Infinity;
      for (const { footprint } of this.history) {
        const outer = footprint.getCoordinates()[0] as EN[];
        for (const a of segments(outer))
          for (const b of candidateEdges) {
            const gap = segmentDistance(a, b);
            if (gap < distance) {
              distance = gap;
              nearest = outer;
            }
          }
      }
      union = clip.union(previous.polygon.getCoordinates() as Rings, bridge({ a: nearest!, b: rings[0]! }));
    }
    if (union.length !== 1) reject("These footprints don’t form one outline.");
    // The plot is the land inside one outside boundary, including enclosed gaps.
    const polygon = new Polygon([union[0]![0]!]);
    if (!isValid(polygon)) reject("These footprints don’t form a valid outline.");
    this.barriers.validate({ geometry: polygon, mode: MapMode.Chain });

    const extent = polygon.getExtent();
    const edges = plotEdges(polygon);
    const perimeter = edges.reduce((total, edge) => total + edge.length, 0);
    const groups = new Map<string, { name: string; segmentIds: string[]; contacts: ReturnType<typeof roadContacts> }>();
    for (const feature of this.roads.getFeaturesInExtent(buffer(extent, 32))) {
      const line = centerline({ feature });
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
    const selection: Selection = { footprint: candidate, polygon, definition: { method: MapMode.Chain, footprintIds: [...ids, id], roads, cornerPairs } };
    this.history.push(selection);
    return selection;
  }
}
