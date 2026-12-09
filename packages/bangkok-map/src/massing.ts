// Illustrative massing models, one per building type the editor evaluates.
// Each model is a Group in local metres: base on y = 0, centred on the origin,
// width along x and depth along z, the same frame as `local()` in context.ts.
// Place one on the skyline with `group.position.set(...local(en, origin))`.
// The shapes show typology only; they are not a design or a legal envelope.
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Material } from "three";
import { BuildingType } from "./enums";
import { ValidationCode, ValidationError, type ValidationIssue } from "./validate";

export interface MassingOptions {
  type: BuildingType;
  width: number; // metres along x
  depth: number; // metres along z
  height: number; // metres to the main roof
}

const unitBox = new BoxGeometry(1, 1, 1);
unitBox.translate(0, 0.5, 0); // base at y = 0

const material = (color: string, options: { metalness?: number; roughness?: number } = {}) =>
  new MeshStandardMaterial({ color, roughness: options.roughness ?? 0.85, metalness: options.metalness ?? 0 });

function box(parent: Group, mat: Material, size: { w: number; d: number; h: number }, at: { x?: number; y?: number; z?: number } = {}) {
  const mesh = new Mesh(unitBox, mat);
  mesh.scale.set(size.w, size.h, size.d);
  mesh.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  parent.add(mesh);
  return mesh;
}

// Repeats one box at each position: balcony slabs, window bands and mullion fins.
function repeat(parent: Group, mat: Material, size: { w: number; d: number; h: number }, positions: [number, number, number][]) {
  const mesh = new InstancedMesh(unitBox, mat, positions.length);
  const matrix = new Matrix4();
  positions.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix.makeScale(size.w, size.h, size.d).setPosition(x, y, z)));
  parent.add(mesh);
  return mesh;
}

const levels = (from: number, to: number, step: number) => {
  const ys: number[] = [];
  for (let y = from; y < to - 0.5; y += step) ys.push(y);
  return ys;
};

// Condominium: a slender square tower on a low podium, ringed by balcony slabs.
function condo(group: Group, { width, depth, height }: MassingOptions) {
  const podium = Math.min(7, height * 0.15);
  box(group, material("#a9bdb8", { roughness: 0.4 }), { w: width, d: depth, h: podium });
  const tw = width * 0.58,
    td = depth * 0.62;
  box(group, material("#efe5d3"), { w: tw, d: td, h: height - podium }, { y: podium });
  repeat(
    group,
    material("#fbfaf4"),
    { w: tw + 2.4, d: td + 2.4, h: 0.35 },
    levels(podium + 3.1, height - 2, 3.1).map((y): [number, number, number] => [0, y, 0]),
  );
  box(group, material("#c9b48c"), { w: tw * 0.55, d: td * 0.55, h: 4 }, { y: height });
}

// Office: a broad glass box with vertical fins and a set-back crown.
function office(group: Group, { width, depth, height }: MassingOptions) {
  const bw = width * 0.86,
    bd = depth * 0.86,
    crown = Math.min(14, height * 0.12);
  box(group, material("#6f97ad", { roughness: 0.2, metalness: 0.35 }), { w: bw, d: bd, h: height - crown });
  box(group, material("#86aabd", { roughness: 0.2, metalness: 0.35 }), { w: bw * 0.78, d: bd * 0.78, h: crown }, { y: height - crown });
  const fins: [number, number, number][] = [];
  const spacing = 3;
  for (let x = -bw / 2; x <= bw / 2 + 0.01; x += spacing) fins.push([x, 0, bd / 2 + 0.3], [x, 0, -bd / 2 - 0.3]);
  for (let z = -bd / 2 + spacing; z < bd / 2 - 0.01; z += spacing) fins.push([bw / 2 + 0.3, 0, z], [-bw / 2 - 0.3, 0, z]);
  repeat(group, material("#e9eef0"), { w: 0.6, d: 0.6, h: height - crown }, fins);
  box(group, material("#cfd8db"), { w: bw * 0.4, d: bd * 0.3, h: 3.5 }, { y: height });
}

// Hotel: a thin slab on a wide podium, with window bands and a stepped top.
function hotel(group: Group, { width, depth, height }: MassingOptions) {
  const podium = Math.min(14, height * 0.18);
  box(group, material("#c98a6a"), { w: width, d: depth, h: podium });
  const sw = width * 0.78,
    sd = Math.max(10, depth * 0.34),
    step = Math.min(18, height * 0.16);
  box(group, material("#f1ddc9"), { w: sw, d: sd, h: height - podium - step }, { y: podium });
  box(group, material("#f1ddc9"), { w: sw * 0.62, d: sd, h: step }, { x: -sw * 0.19, y: height - step });
  repeat(
    group,
    material("#7a5240", { roughness: 0.5 }),
    { w: sw + 0.3, d: sd + 0.3, h: 1.1 },
    levels(podium + 2, height - step - 1, 3.4).map((y): [number, number, number] => [0, y, 0]),
  );
  // A glass sky-bar pavilion on the lower step.
  box(group, material("#8fb3c0", { roughness: 0.15, metalness: 0.3 }), { w: sw * 0.3, d: sd * 0.8, h: 3.6 }, { x: sw * 0.31, y: height - step });
}

const builders: { [T in BuildingType]: (group: Group, options: MassingOptions) => void } = {
  [BuildingType.Condo]: condo,
  [BuildingType.Office]: office,
  [BuildingType.Hotel]: hotel,
};

export function buildingMassing(options: MassingOptions): Group {
  const issues: ValidationIssue[] = [];
  if (!Object.prototype.hasOwnProperty.call(builders, options.type))
    issues.push({ path: "massing.type", code: ValidationCode.NotInEnum, message: `unknown building type ${JSON.stringify(options.type)}` });
  for (const key of ["width", "depth", "height"] as const) {
    const v = options[key];
    if (typeof v !== "number" || !Number.isFinite(v))
      issues.push({ path: `massing.${key}`, code: ValidationCode.NotFinite, message: "must be a finite number" });
    else if (v <= 0) issues.push({ path: `massing.${key}`, code: ValidationCode.NotPositive, message: `must be > 0, got ${v}` });
  }
  if (issues.length) throw new ValidationError({ issues });
  const group = new Group();
  group.name = `massing-${options.type}`;
  builders[options.type](group, options);
  return group;
}

// Frees a massing's materials. The unit box is shared by every massing and stays.
export function disposeMassing(group: Group) {
  group.traverse((object) => {
    if (object instanceof Mesh) for (const m of Array.isArray(object.material) ? object.material : [object.material]) m.dispose();
    if (object instanceof InstancedMesh) object.dispose();
  });
  group.removeFromParent();
}
