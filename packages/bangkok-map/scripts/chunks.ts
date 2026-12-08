import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO, Primitive } from "@gltf-transform/core";
import { EXTMeshoptCompression } from "@gltf-transform/extensions";
import earcut, { flatten } from "earcut";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import clip, { type Polygon } from "polygon-clipping";
import { Box3, Vector3 } from "three";
import { CRS, local, readContext, vertex, type EN, type Manifest, type XYZ } from "../src/context";
import { ChunkMaterial, FeatureKind } from "../src/enums";
import { parseContext, parseManifest } from "../src/validate";

const verifyOnly = process.argv.includes("--verify");
const assets = fileURLToPath(new URL(verifyOnly ? "../public/assets" : "../../../.data/map-public/assets", import.meta.url));
const size = 250;
const budget = 500_000;
const tolerance = 0.01;
const context = parseContext({ json: JSON.parse(await readFile(join(assets, "2d/zone-context.geojson"), "utf8")) });
const format = readContext(context);

function require(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// The number at index i, which must exist.
function nth(list: ArrayLike<number>, i: number): number {
  const v = list[i];
  if (v === undefined) throw new RangeError(`No index ${i} in a list of ${list.length}`);
  return v;
}

function ringStats(ring: Polygon[number]) {
  let twiceArea = 0,
    x = 0,
    y = 0;
  const [e, n] = vertex(ring, 0);
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = vertex(ring, i - 1),
      [c, d] = vertex(ring, i);
    const cross = (a - e) * (d - n) - (c - e) * (b - n);
    twiceArea += cross;
    x += (a + c - 2 * e) * cross;
    y += (b + d - 2 * n) * cross;
  }
  const area = Math.abs(twiceArea / 2);
  return { area, e: e + x / (3 * twiceArea), n: n + y / (3 * twiceArea), ccw: twiceArea > 0 };
}

function footprint(polygons: Polygon[]) {
  let area = 0,
    e = 0,
    n = 0;
  for (const p of polygons)
    p.forEach((r, i) => {
      const stats = ringStats(r);
      const weight = i === 0 ? stats.area : -stats.area;
      area += weight;
      e += weight * stats.e;
      n += weight * stats.n;
    });
  return { area, centroid: [e / area, n / area] as EN };
}

const zone = context.features.find((f) => f.properties.kind === FeatureKind.Zone);
require(zone?.geometry.type === "Polygon" || zone?.geometry.type === "MultiPolygon", "Missing zone polygon");
const origin = footprint(zone.geometry.type === "Polygon" ? [zone.geometry.coordinates as Polygon] : (zone.geometry.coordinates as Polygon[])).centroid;

type Surface = { positions: number[]; normals: number[]; indices: number[] };
type Chunk = { roofs: Surface; walls: Surface; roads: Surface; expected: Map<number, number>; buildingCount: number };
const surface = (): Surface => ({ positions: [], normals: [], indices: [] });
const cells = new Map<string, Chunk>();
const buildingCells = new Map<string, string>();
function cell(x: number, y: number) {
  const id = `chunk_${x}_${y}`;
  if (!cells.has(id)) cells.set(id, { roofs: surface(), walls: surface(), roads: surface(), expected: new Map(), buildingCount: 0 });
  return [id, cells.get(id)!] as const;
}

function cap(target: Surface, rings: Polygon, height: number) {
  const { vertices, holes } = flatten(rings.map((ring) => ring.slice(0, -1).map((p) => [Math.fround(p[0] - origin[0]), Math.fround(p[1] - origin[1])])));
  const idx = earcut(vertices, holes, 2);
  const offset = target.positions.length / 3;
  for (let v = 0; v < vertices.length; v += 2) {
    target.positions.push(nth(vertices, v), height, -nth(vertices, v + 1));
    target.normals.push(0, 1, 0);
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = nth(idx, i),
      b = nth(idx, i + 1),
      c = nth(idx, i + 2);
    const [ae, an] = [nth(vertices, a * 2), nth(vertices, a * 2 + 1)];
    const cross = (nth(vertices, b * 2) - ae) * (nth(vertices, c * 2 + 1) - an) - (nth(vertices, c * 2) - ae) * (nth(vertices, b * 2 + 1) - an);
    if (cross === 0) continue;
    target.indices.push(a + offset, (cross > 0 ? b : c) + offset, (cross > 0 ? c : b) + offset);
  }
}

function walls(target: Surface, rings: Polygon, height: number) {
  rings.forEach((ring, i) => {
    const ordered = ringStats(ring).ccw === (i === 0) ? ring : [...ring].reverse();
    for (let j = 1; j < ordered.length; j++) {
      const a = vertex(ordered, j - 1),
        b = vertex(ordered, j);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length === 0) continue;
      const offset = target.positions.length / 3;
      target.positions.push(...local(a, origin), ...local(b, origin), ...local(b, origin, height), ...local(a, origin, height));
      for (let k = 0; k < 4; k++) target.normals.push((b[1] - a[1]) / length, 0, (b[0] - a[0]) / length);
      target.indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    }
  });
}

for (const f of context.features) {
  if (f.geometry.type !== "Polygon") continue;
  const rings = f.geometry.coordinates as Polygon;
  if (f.properties.kind === FeatureKind.Building) {
    const { area, centroid } = footprint([rings]);
    const [x, z] = [Math.floor((centroid[0] - origin[0]) / size), Math.floor((centroid[1] - origin[1]) / size)];
    const [id, chunk] = cell(x, z);
    buildingCells.set(String(f.id), id);
    const height = Math.fround(f.properties.height_m);
    require(Number.isFinite(height) && height > 0 && area > 0, `Invalid building ${f.id}`);
    chunk.expected.set(height, (chunk.expected.get(height) ?? 0) + area);
    chunk.buildingCount++;
    if (!verifyOnly) {
      cap(chunk.roofs, rings, height);
      walls(chunk.walls, rings, height);
    }
  } else if (f.properties.kind === FeatureKind.RoadSurface) {
    const outer = rings[0];
    require(outer, `Road surface ${f.id} has no outer ring`);
    const points = outer.map(([e, n]): EN => [Math.floor((e - origin[0]) / size), Math.floor((n - origin[1]) / size)]);
    for (let x = Math.min(...points.map((p) => p[0])); x <= Math.max(...points.map((p) => p[0])); x++) {
      for (let y = Math.min(...points.map((p) => p[1])); y <= Math.max(...points.map((p) => p[1])); y++) {
        const e = origin[0] + x * size,
          n = origin[1] + y * size;
        const clipped = clip.intersection(rings, [
          [
            [e, n],
            [e + size, n],
            [e + size, n + size],
            [e, n + size],
            [e, n],
          ],
        ]);
        if (clipped.length) {
          const [, chunk] = cell(x, y);
          if (!verifyOnly) for (const poly of clipped) cap(chunk.roads, poly, 0.05);
        }
      }
    }
  }
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

function encode(chunk: Chunk) {
  const doc = new Document();
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const buffer = doc.createBuffer();
  const mesh = doc.createMesh();
  for (const [name, data, color] of [
    [ChunkMaterial.Roofs, chunk.roofs, [0.69, 0.74, 0.76, 1]],
    [ChunkMaterial.Walls, chunk.walls, [0.51, 0.58, 0.63, 1]],
    [ChunkMaterial.Roads, chunk.roads, [0.3, 0.35, 0.38, 1]],
  ] as const) {
    if (!data.indices.length) continue;
    const prim = doc.createPrimitive().setMaterial(
      doc
        .createMaterial(name)
        .setBaseColorFactor([...color])
        .setMetallicFactor(0)
        .setRoughnessFactor(0.95),
    );
    prim.setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(Float32Array.from(data.positions)).setBuffer(buffer));
    prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(Float32Array.from(data.normals)).setBuffer(buffer));
    const Indices = data.positions.length / 3 > 65535 ? Uint32Array : Uint16Array;
    prim.setIndices(doc.createAccessor().setType("SCALAR").setArray(Indices.from(data.indices)).setBuffer(buffer));
    mesh.addPrimitive(prim);
  }
  doc.createScene().addChild(doc.createNode().setMesh(mesh));
  return io.writeBinary(doc);
}

const manifestPath = join(assets, "3d/manifest.json");
const manifest: Manifest = verifyOnly
  ? parseManifest({ json: JSON.parse(await readFile(manifestPath, "utf8")) })
  : {
      crs: CRS,
      zoneCode: context.zoneCode,
      origin,
      cellSize_m: size,
      chunks: [],
    };
require(manifest.crs === CRS &&
  manifest.zoneCode === context.zoneCode &&
  manifest.cellSize_m === size &&
  Math.abs(manifest.origin[0] - origin[0]) < 1e-6 &&
  Math.abs(manifest.origin[1] - origin[1]) < 1e-6, "Manifest CRS, zone, origin or grid mismatch");
const anchors = new Map(context.anchors.map((a) => [a.feature, { ...a, found: false }]));
let maxAreaError = 0,
  maxBytes = 0,
  maxBoxError = 0;

function verifyPrimitive(prim: Primitive, bounds: Box3, heights: Map<number, number>, id: string, name: string) {
  const positions = prim.getAttribute("POSITION")!.getArray()!;
  const normals = prim.getAttribute("NORMAL")!.getArray()!;
  const idx = prim.getIndices()!.getArray()!;
  const candidates = name === ChunkMaterial.Walls ? [...anchors.values()].filter((a) => buildingCells.get(a.feature) === id) : [];
  require(positions.every(Number.isFinite) && normals.every(Number.isFinite), `${id}: NaN or infinite vertex`);
  for (let i = 0; i < positions.length; i += 3) {
    bounds.expandByPoint(new Vector3(positions[i], positions[i + 1], positions[i + 2]));
    for (const a of candidates) {
      const [x, , z] = local(a.en, origin);
      if (positions[i + 1] === 0 && Math.hypot(x - positions[i], z - positions[i + 2]) < 0.001) a.found = true;
    }
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3,
      b = idx[i + 1] * 3,
      c = idx[i + 2] * 3;
    require(c < positions.length && b < positions.length && a < positions.length, `${id}: triangle index outside mesh`);
    if (name !== ChunkMaterial.Roofs) continue;
    const y = positions[a + 1];
    require(y === positions[b + 1] && y === positions[c + 1], `${id}: roof triangle changed height`);
    const twiceArea =
      (positions[b + 2] - positions[a + 2]) * (positions[c] - positions[a]) - (positions[c + 2] - positions[a + 2]) * (positions[b] - positions[a]);
    require(twiceArea >= -1e-7, `${id}: inverted roof triangle`);
    heights.set(y, (heights.get(y) ?? 0) + twiceArea / 2);
  }
}

const previous = new Map(manifest.chunks.map((c) => [c.id, c]));
if (verifyOnly) require(previous.size === cells.size && manifest.chunks.length === cells.size, "Missing or duplicate manifest entry");
for (const [id, chunk] of cells) {
  const file = `chunks/${id}.glb`;
  const path = join(assets, "3d", file);
  const glb = verifyOnly ? await readFile(path) : await encode(chunk);
  require(glb.byteLength < budget, `${id}: ${glb.byteLength} bytes exceeds ${budget} byte budget`);
  const json = await io.binaryToJSON(glb);
  require(json.json.extensionsRequired?.includes("EXT_meshopt_compression") &&
    json.json.bufferViews?.some((v) => v.extensions?.EXT_meshopt_compression), `${id}: missing Meshopt payload`);
  const loaded = await io.readBinary(glb);
  const bounds = new Box3();
  const heights = new Map<number, number>();
  for (const mesh of loaded.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      verifyPrimitive(prim, bounds, heights, id, prim.getMaterial()!.getName());
    }
  require(!bounds.isEmpty() && heights.size === chunk.expected.size, `${id}: unexpected roof height levels`);
  let delta = 0,
    total = 0;
  for (const [height, expectedArea] of chunk.expected) {
    require(heights.has(height), `${id}: missing roof height ${height}`);
    delta += Math.abs(heights.get(height)! - expectedArea);
    total += expectedArea;
  }
  const error = total ? delta / total : 0;
  require(error < 0.001, `${id}: roof area differs by ${100 * error}%`);
  maxAreaError = Math.max(maxAreaError, error);
  maxBytes = Math.max(maxBytes, glb.byteLength);
  const box3: [...XYZ, ...XYZ] = [...bounds.min.toArray(), ...bounds.max.toArray()];
  if (verifyOnly) {
    const entry = previous.get(id);
    require(entry?.file === file &&
      entry.byteSize === glb.byteLength &&
      entry.buildingCount === chunk.buildingCount, `${id}: manifest file/count/size mismatch`);
    require(entry.box3.length === 6 && entry.box3.every(Number.isFinite), `${id}: invalid manifest Box3`);
    const boxError = Math.max(...entry.box3.map((v, i) => Math.abs(v - nth(box3, i))));
    require(boxError <= tolerance, `${id}: manifest Box3 disagrees with decoded vertices`);
    maxBoxError = Math.max(maxBoxError, boxError);
  } else {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(`${path}.pending`, glb);
    await rename(`${path}.pending`, path);
    manifest.chunks.push({ id, file, box3, buildingCount: chunk.buildingCount, byteSize: glb.byteLength });
  }
}

for (const a of anchors.values()) {
  const f = format.find((f) => f.getId() === a.feature);
  const g = f?.getGeometry();
  require(g && ["Point", "Polygon"].includes(g.getType()), `${a.feature}: missing in map context`);
  const e = g.getExtent();
  require(a.en[0] >= nth(e, 0) &&
    a.en[0] <= nth(e, 2) &&
    a.en[1] >= nth(e, 1) &&
    a.en[1] <= nth(e, 3) &&
    Math.hypot(...g.getClosestPoint(a.en).map((v, i) => v - nth(a.en, i))) < 0.001, `${a.feature}: anchor off feature in OpenLayers`);
  const [x, y, z] = local(a.en, origin);
  require(Math.abs(origin[0] + x - a.en[0]) < 0.001 &&
    y === 0 &&
    Math.abs(origin[1] - z - a.en[1]) < 0.001 &&
    (a.found || g.getType() === "Point"), `${a.feature}: local swizzle or GLB vertex mismatch`);
  console.log(
    `Anchor ${a.feature}: UTM ${a.en.map((v) => v.toFixed(2))} → local ${[x, y, z].map((v) => v.toFixed(2))}${a.found ? " (decoded GLB vertex)" : " (runtime station marker)"}`,
  );
}
require(anchors.size >= 5 && anchors.size <= 10, "Expected 5–10 coordinate anchors");

if (!verifyOnly) {
  await writeFile(`${manifestPath}.pending`, `${JSON.stringify(manifest)}\n`);
  await rename(`${manifestPath}.pending`, manifestPath);
}
console.log(`${verifyOnly ? "Re-read verified" : "Built"} ${cells.size} Meshopt GLBs, ${buildingCells.size} buildings; max ${maxBytes} / ${budget} bytes`);
console.log(`Finite vertices, height/roof area and ${anchors.size} map/scene anchors: PASS (max area error ${(maxAreaError * 100).toFixed(5)}%)`);
if (verifyOnly) console.log(`Manifest Box3: PASS (maximum error ${maxBoxError.toFixed(6)} m)`);
