// The MR 55 cl.44 height plane over a plot: at every point the limit is twice
// the horizontal distance to the opposite boundary of the facing road. It is a
// plane, so the surface over the plot is exact when built from its vertices.
// Illustrative only: one road, an approximate near boundary and a stated ROW.
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial } from "three";
import earcut from "earcut";
import { local, type EN } from "./context";
import { colors } from "./palette";

export const planeSlope = 2; // MR 55 cl.44: height ≤ 2 × distance
const rungStep = 20; // metres between height rungs drawn on the plane

export interface PlaneGeometryOptions {
  ring: EN[]; // the plot's closed outer ring, UTM 47N
  near: EN; // a point on the road's near boundary
  opposite: EN; // the same cross-section's point on the opposite boundary
  origin: EN; // the skyline's local origin
}

// The plane's limit at a UTM point, in metres.
export function planeLimit(options: { near: EN; opposite: EN; at: EN }) {
  const { near, opposite, at } = options;
  const row = Math.hypot(opposite[0] - near[0], opposite[1] - near[1]);
  const u = [(opposite[0] - near[0]) / row, (opposite[1] - near[1]) / row];
  return planeSlope * Math.max(0, (opposite[0] - at[0]) * u[0]! + (opposite[1] - at[1]) * u[1]!);
}

export function heightPlane(options: PlaneGeometryOptions) {
  const { near, opposite, origin } = options;
  const ring = options.ring.slice(0, -1);
  const limit = (at: EN) => planeLimit({ near, opposite, at });
  const heights = ring.map(limit);
  const low = Math.min(...heights),
    high = Math.max(...heights);
  const cool = new Color(colors.plot),
    warm = new Color(colors.frontage);
  const tint = (h: number) => cool.clone().lerp(warm, high > low ? (h - low) / (high - low) : 0);

  // Roof: the plot triangulated in plan, lifted onto the plane, tinted low to high.
  const top = new BufferGeometry();
  const positions: number[] = [],
    tints: number[] = [];
  ring.forEach((p, i) => {
    positions.push(...local(p, origin, heights[i]!));
    tints.push(...tint(heights[i]!).toArray());
  });
  top.setAttribute("position", new Float32BufferAttribute(positions, 3));
  top.setAttribute("color", new Float32BufferAttribute(tints, 3));
  top.setIndex(earcut(([] as number[]).concat(...ring.map(([e, n]) => [e, n])), undefined, 2));

  // Walls: each plot edge from the ground up to the plane.
  const wall: number[] = [],
    wallTints: number[] = [];
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length;
    const b = ring[j]!;
    const [ha, hb] = [heights[i]!, heights[j]!];
    const quad = [local(a, origin), local(b, origin), local(b, origin, hb), local(a, origin), local(b, origin, hb), local(a, origin, ha)];
    for (const xyz of quad) {
      wall.push(...xyz);
      wallTints.push(...tint(xyz[1]).toArray());
    }
  });
  const walls = new BufferGeometry();
  walls.setAttribute("position", new Float32BufferAttribute(wall, 3));
  walls.setAttribute("color", new Float32BufferAttribute(wallTints, 3));

  const group = new Group();
  const skin = (opacity: number) => new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, side: DoubleSide, depthWrite: false });
  const roof = new Mesh(top, skin(0.42));
  const sides = new Mesh(walls, skin(0.16));
  roof.renderOrder = sides.renderOrder = 4;
  group.add(sides, roof);

  // Edges: the roof outline, the vertical corners, and a rung every 20 m of height.
  const lines: number[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    lines.push(...local(a, origin, heights[i]!), ...local(b, origin, heights[(i + 1) % ring.length]!));
    lines.push(...local(a, origin), ...local(a, origin, heights[i]!));
  });
  // A rung is where the plane reaches height h: a line parallel to the road, clipped to the plot.
  const row = Math.hypot(opposite[0] - near[0], opposite[1] - near[1]);
  const u: EN = [(opposite[0] - near[0]) / row, (opposite[1] - near[1]) / row];
  const along: EN = [-u[1], u[0]];
  const dot = (p: EN, v: EN) => p[0] * v[0] + p[1] * v[1];
  for (let h = Math.ceil(low / rungStep) * rungStep; h < high; h += rungStep) {
    const level = dot(opposite, u) - h / planeSlope;
    const cuts: EN[] = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const fa = dot(a, u) - level,
        fb = dot(b, u) - level;
      if (fa * fb < 0) {
        const t = fa / (fa - fb);
        cuts.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    });
    cuts.sort((p, q) => dot(p, along) - dot(q, along));
    for (let k = 0; k + 1 < cuts.length; k += 2) lines.push(...local(cuts[k]!, origin, h), ...local(cuts[k + 1]!, origin, h));
  }
  const edgeGeometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(lines, 3));
  const edges = new LineSegments(edgeGeometry, new LineBasicMaterial({ color: colors.ink, transparent: true, opacity: 0.55, depthWrite: false }));
  edges.renderOrder = 5;
  group.add(edges);

  const highest = ring[heights.indexOf(high)]!,
    lowest = ring[heights.indexOf(low)]!;
  return { group, low: { en: lowest, height: low }, high: { en: highest, height: high } };
}
