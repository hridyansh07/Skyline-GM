import {
  Box3,
  BufferGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineLoop,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NotEqualStencilFunc,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  ReplaceStencilOp,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import earcut, { flatten } from "earcut";
import { transform } from "ol/proj.js";
import { CRS, local, point, type EN, type Manifest } from "./context";
import { ChunkMaterial, Overlay } from "./enums";
import { mrtRadius, type mapOverlays } from "./layers";

type Anchors = ReturnType<typeof mapOverlays>["anchors"];
type LabelKind = Overlay.Mrt | Overlay.Landmarks | Overlay.RoadNames;
const labelOrder: LabelKind[] = [Overlay.Mrt, Overlay.Landmarks, Overlay.RoadNames];
const shadowHeight = 0.12;
const radians = Math.PI / 180;

// NOAA fractional-year approximation for March 20 (day 79, non-leap year).
const yearAngle = (2 * Math.PI * 78) / 365;
const equationOfTime =
  229.18 *
  (0.000075 + 0.001868 * Math.cos(yearAngle) - 0.032077 * Math.sin(yearAngle) - 0.014615 * Math.cos(2 * yearAngle) - 0.040849 * Math.sin(2 * yearAngle));
const declination =
  0.006918 -
  0.399912 * Math.cos(yearAngle) +
  0.070257 * Math.sin(yearAngle) -
  0.006758 * Math.cos(2 * yearAngle) +
  0.000907 * Math.sin(2 * yearAngle) -
  0.002697 * Math.cos(3 * yearAngle) +
  0.00148 * Math.sin(3 * yearAngle);

function free(root: Object3D) {
  root.traverse((object) => {
    if (object instanceof Mesh || object instanceof LineLoop) {
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    }
  });
  root.removeFromParent();
}

export interface SkylineOptions {
  target: HTMLElement; // the pane the canvas and labels go in
  status: HTMLElement; // loading and error messages
  shadowControl: HTMLElement; // labels avoid it
  manifest: Manifest; // validated by parseManifest
  assets: URL; // base URL of 2d/ and 3d/
  center: EN; // initial orbit focus
  plot: EN[] | undefined; // the drawn plot's outer ring, if any
  zone: EN[][][]; // the zone's polygons
  anchors: Anchors;
  layerVisible: (key: Overlay.Mrt | Overlay.Landmarks | Overlay.Radius) => boolean;
  inspectLandmark: (name: string) => void;
  getScale: () => number; // metres per pixel the scale control asks for, or 0 for free zoom
  syncScale: (resolution: number) => void;
}

export function mountSkyline(options: SkylineOptions) {
  const { target, status, shadowControl, manifest, assets, center, plot, zone, anchors, layerVisible, inspectLandmark, getScale, syncScale } = options;
  const scene = new Scene();
  scene.background = new Color("#d8e4e4");
  scene.add(new HemisphereLight("#ffffff", "#b0a99b", 2.1));
  const sun = new DirectionalLight("#fff0d5", 2.3);
  scene.add(sun);
  const [lon, lat] = point(transform(manifest.origin, CRS, "EPSG:4326"));
  const [northE, northN] = point(transform([lon, lat + 0.01], "EPSG:4326", CRS));
  const gridNorth = new Vector3(northE - manifest.origin[0], 0, manifest.origin[1] - northN).normalize();
  const gridEast = new Vector3(-gridNorth.z, 0, gridNorth.x);
  const latitude = lat * radians;
  const offset = new Vector3();
  const shadows = new Group();
  shadows.visible = false;
  shadows.matrixAutoUpdate = false;
  const shadowMaterial = new MeshBasicMaterial({
    color: "#202e37",
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    stencilWrite: true,
    stencilFunc: NotEqualStencilFunc,
    stencilRef: 1,
    stencilZPass: ReplaceStencilOp,
  });
  scene.add(shadows);
  const ground = new Mesh(new PlaneGeometry(24000, 24000), new MeshStandardMaterial({ color: "#9fab9d" }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  scene.add(ground);
  const stations = new Group(),
    buffers = new Group();
  scene.add(stations, buffers);
  for (const { en, height } of anchors.mrt) {
    const mark = new Mesh(new SphereGeometry(8, 12, 8), new MeshStandardMaterial({ color: "#195e90" }));
    mark.position.set(...local(en, manifest.origin, height / 2));
    stations.add(mark);
    const fill = new Mesh(new CircleGeometry(mrtRadius, 96), new MeshBasicMaterial({ color: "#488fbd", transparent: true, opacity: 0.18, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(...local(en, manifest.origin, 0.03));
    buffers.add(fill);
    const points = Array.from({ length: 96 }, (_, i) => {
      const angle = (2 * Math.PI * i) / 96;
      return new Vector3(mrtRadius * Math.cos(angle), 0, mrtRadius * Math.sin(angle));
    });
    const edge = new LineLoop(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({ color: "#285c83" }));
    edge.position.set(...local(en, manifest.origin, 0.13));
    buffers.add(edge);
  }
  function outline(ring: EN[], color: string, height: number, depthTest: boolean) {
    const line = new LineLoop(
      new BufferGeometry().setFromPoints(ring.slice(0, -1).map((en) => new Vector3(...local(en, manifest.origin, height)))),
      new LineBasicMaterial({ color, depthTest, depthWrite: depthTest, transparent: !depthTest }),
    );
    if (!depthTest) line.renderOrder = 2;
    scene.add(line);
  }
  const zoneFill = new MeshBasicMaterial({ color: "#efb681", opacity: 0.46, transparent: true, depthWrite: false, side: DoubleSide });
  for (const polygon of zone) {
    // Ground overlays sit below the road surfaces (y = 0.05 m).
    const rings = polygon.map((ring) => ring.slice(0, -1).map((en) => local(en, manifest.origin, 0.01)));
    const { vertices, holes } = flatten(rings.map((ring) => ring.map(([x, , z]) => [x, z])));
    const positions: number[] = [];
    for (const ring of rings) for (const xyz of ring) positions.push(...xyz);
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setIndex(earcut(vertices, holes, 2));
    const fill = new Mesh(geometry, zoneFill);
    fill.renderOrder = -1; // Keep MRT shading above the zoning wash where they overlap.
    scene.add(fill);
    for (const ring of polygon) outline(ring, "#e26b2d", 0.2, true);
  }
  if (plot) outline(plot, "#106257", 0.4, false);

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "low-power", stencil: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.domElement.setAttribute("aria-label", "Orbit the site with drag; zoom with the scroll wheel");
  target.append(renderer.domElement);
  const labelPane = document.createElement("div");
  labelPane.className = "skyline-labels";
  target.append(labelPane);
  const labels: { kind: LabelKind; element: HTMLElement; point: Vector3; height: number; width: number; heightPx: number }[] = [];
  for (const kind of labelOrder)
    for (const anchor of anchors[kind]) {
      const element = document.createElement(kind === Overlay.Landmarks ? "button" : "span");
      element.className = `skyline-label ${kind}`;
      element.textContent = anchor.text;
      if (element instanceof HTMLButtonElement) {
        element.type = "button";
        element.title = "View landmark measurements";
        element.onclick = () => inspectLandmark(anchor.text);
      }
      labelPane.append(element);
      const point = new Vector3(...local(anchor.en, manifest.origin));
      labels.push({ kind, element, point, height: anchor.height, width: element.offsetWidth, heightPx: element.offsetHeight });
    }
  const projected = new Vector3();
  // Keep the full district inside the far plane on wide orbits, without losing depth precision at the road/ground layers.
  const camera = new PerspectiveCamera(47, 1, 12, 12000);
  const focus = new Vector3(...local(center, manifest.origin));
  camera.position.copy(focus).add(new Vector3(100, 510, 650));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(focus);
  const minDistance = 85,
    maxDistance = 1800;
  controls.minDistance = minDistance;
  controls.maxDistance = maxDistance;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.update();
  const viewHeightPerMetre = 2 * Math.tan((camera.fov * Math.PI) / 360);
  let viewportHeight = 0;

  const skyline = new Group();
  scene.add(skyline);
  const chunks = manifest.chunks.map((chunk) => ({
    ...chunk,
    bounds: new Box3(new Vector3(...chunk.box3.slice(0, 3)), new Vector3(...chunk.box3.slice(3, 6))),
  }));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const stillLoading = new Map<string, AbortController>();
  const loaded = new Map<string, { model: Group; silhouette: Group }>();
  const failed = new Set<string>();
  const frustum = new Frustum();
  const streamProjection = new Matrix4();
  const projectionView = new Matrix4();
  const shadowBounds = new Box3();
  let frames = 0,
    evicted = 0,
    closed = false,
    ready = false;
  let cacheLimit = 48;
  let visible = new Set<string>();
  let needed = new Set<string>();
  let frame: number | undefined;
  let viewDirty = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rising = new Map<Group, Mesh[]>();
  let introStart: number | undefined;
  let rise = reducedMotion.matches ? 1 : 0.03;

  function drawLabels() {
    const width = target.clientWidth,
      height = viewportHeight;
    const occupied: { left: number; top: number; right: number; bottom: number }[] = [];
    const names = new Set<string>();
    const slider = shadowControl.getBoundingClientRect(),
      pane = target.getBoundingClientRect();
    for (const label of labels) {
      const { kind, element, point } = label;
      projected
        .copy(point)
        .setY(kind === Overlay.Landmarks ? label.height * rise : label.height)
        .project(camera);
      const x = ((projected.x + 1) * width) / 2,
        y = ((1 - projected.y) * height) / 2;
      const left = x - label.width / 2,
        right = x + label.width / 2;
      const top = y - label.heightPx - 5,
        bottom = y - 5;
      const text = element.textContent!;
      element.hidden =
        (kind !== Overlay.RoadNames && !layerVisible(kind)) ||
        names.has(text) ||
        projected.z < -1 ||
        projected.z > 1 ||
        left < 10 ||
        right > width - 10 ||
        top < 68 ||
        bottom > height - 90 ||
        (right > slider.left - pane.left && left < slider.right - pane.left && bottom > slider.top - pane.top && top < slider.bottom - pane.top) ||
        occupied.some((box) => left < box.right + 5 && right > box.left - 5 && top < box.bottom + 4 && bottom > box.top - 4);
      if (element.hidden) continue;
      element.style.transform = `translate(${left}px,${top}px)`;
      occupied.push({ left, top, right, bottom });
      names.add(text);
    }
  }

  function requestRender() {
    if (!closed && frame === undefined) frame = requestAnimationFrame(render);
  }

  function render(time: number) {
    frame = undefined;
    if (closed) return;
    if (viewDirty) {
      viewDirty = false;
      updateChunks();
    }
    const pending = [...stillLoading.keys()].some((id) => needed.has(id));
    ready ||= !pending;
    if (rise < 1 && rising.size && (introStart !== undefined || ready)) {
      introStart ??= time + 180;
      const progress = reducedMotion.matches ? 1 : Math.min(1, Math.max(0, (time - introStart) / 1350));
      rise = 1 - 0.97 * (1 - progress) ** 2;
      for (const meshes of rising.values()) for (const mesh of meshes) mesh.scale.y = rise;
      if (progress < 1) requestRender();
      else rising.clear();
    }
    stations.visible = layerVisible(Overlay.Mrt);
    buffers.visible = layerVisible(Overlay.Radius);
    // Collapse the prisms onto the ground plane. The stencil blends each pixel once, even where shadows overlap.
    shadows.matrix.set(1, offset.x * rise, 0, 0, 0, 0, 0, shadowHeight, 0, offset.z * rise, 1, 0, 0, 0, 0, 1);
    shadows.matrixWorldNeedsUpdate = true;
    renderer.render(scene, camera);
    drawLabels();
    target.dataset.frames = String(++frames);
    target.dataset.cached = String(loaded.size);
    target.dataset.evicted = String(evicted);
    target.dataset.visible = String([...loaded.keys()].filter((id) => visible.has(id)).length);
    const failedCount = [...failed].filter((id) => needed.has(id)).length;
    const message = failedCount ? `${failedCount} chunks could not load. Switch to 2D and back to retry.` : ready ? "" : "Loading skyline…";
    if (status.textContent !== message) {
      status.textContent = message;
      status.hidden = !message;
    }
  }

  // Minutes after midnight, Bangkok time. Returns whether the sun is up.
  function setShadowTime(time: { minutes: number }) {
    const { minutes } = time;
    const hourAngle = ((minutes + equationOfTime + 4 * (lon - 105)) / 4 - 180) * radians; // UTC+7 meridian.
    const east = -Math.cos(declination) * Math.sin(hourAngle);
    const north = Math.cos(latitude) * Math.sin(declination) - Math.sin(latitude) * Math.cos(declination) * Math.cos(hourAngle);
    const up = Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle);
    sun.position.copy(gridNorth).multiplyScalar(north).addScaledVector(gridEast, east).setY(up);
    const strength = Math.min(1, Math.max(0, up) / 0.15);
    sun.intensity = 2.3 * strength;
    shadowMaterial.opacity = 0.44 * strength;
    shadows.visible = up > 0;
    offset.copy(sun.position).multiplyScalar(up > 0 ? -1 / up : 0);
    update();
    return shadows.visible;
  }

  function update() {
    viewDirty = true;
    requestRender();
  }

  function updateChunks() {
    camera.updateMatrixWorld();
    // Prefetch beyond the drawn edges. Three.js still clips meshes against the actual camera.
    streamProjection.copy(camera.projectionMatrix);
    streamProjection.elements[0] *= 0.9;
    streamProjection.elements[5] *= 0.9;
    frustum.setFromProjectionMatrix(projectionView.multiplyMatrices(streamProjection, camera.matrixWorldInverse));
    visible = new Set();
    const active = chunks
      .filter(({ id, bounds }) => {
        if (frustum.intersectsBox(bounds)) {
          visible.add(id);
          return true;
        }
        if (!shadows.visible) return false;
        const { min, max } = bounds;
        const dx = offset.x * max.y,
          dz = offset.z * max.y;
        shadowBounds.min.set(min.x + Math.min(0, dx), shadowHeight, min.z + Math.min(0, dz));
        shadowBounds.max.set(max.x + Math.max(0, dx), shadowHeight, max.z + Math.max(0, dz));
        return frustum.intersectsBox(shadowBounds);
      })
      .sort(
        (a, b) =>
          Number(visible.has(b.id)) - Number(visible.has(a.id)) || a.bounds.distanceToPoint(controls.target) - b.bounds.distanceToPoint(controls.target),
      );
    needed = new Set(active.map((c) => c.id));
    for (const id of failed) if (!needed.has(id)) failed.delete(id);
    for (const [id, { model, silhouette }] of loaded) {
      model.visible = visible.has(id);
      silhouette.visible = needed.has(id);
    }
    for (const { id, file } of active) {
      const cached = loaded.get(id);
      if (cached) {
        loaded.delete(id);
        loaded.set(id, cached);
        continue;
      }
      if (stillLoading.has(id) || failed.has(id)) continue;
      const request = new AbortController();
      const settled = () => {
        stillLoading.delete(id);
        requestRender();
      };
      stillLoading.set(id, request);
      const url = new URL(`3d/${file}`, assets);
      void fetch(url, { signal: request.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`${id}: HTTP ${response.status}`);
          return response.arrayBuffer();
        })
        .then((bytes) => loader.parseAsync(bytes, assets.href))
        .then((gltf) => {
          if (closed || request.signal.aborted) {
            free(gltf.scene);
            return;
          }
          const silhouette = new Group();
          const buildings: Mesh[] = [];
          gltf.scene.traverse((object) => {
            if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
            if (object.material.name === ChunkMaterial.Roads) {
              object.material.dispose();
              object.material = new MeshBasicMaterial({
                name: ChunkMaterial.Roads,
                color: "#e8e9e5",
                polygonOffset: true,
                polygonOffsetFactor: -1,
                polygonOffsetUnits: -1,
              });
            } else if (object.material.name === ChunkMaterial.Roofs || object.material.name === ChunkMaterial.Walls) {
              buildings.push(object);
              const shadow = new Mesh(object.geometry, shadowMaterial);
              shadow.frustumCulled = false; // The projected chunk bounds already account for the shear.
              shadow.renderOrder = 1;
              silhouette.add(shadow);
            }
          });
          if (rise < 1 && buildings.length) {
            for (const mesh of buildings) mesh.scale.y = rise;
            rising.set(gltf.scene, buildings);
          }
          gltf.scene.visible = visible.has(id);
          silhouette.visible = needed.has(id);
          skyline.add(gltf.scene);
          shadows.add(silhouette);
          loaded.set(id, { model: gltf.scene, silhouette });
          trimCache();
        })
        .catch(() => {
          if (!request.signal.aborted) failed.add(id);
        })
        .then(settled, settled);
    }
    trimCache();
  }

  function trimCache() {
    // Zooming in should not immediately evict the tiles from the wider view the user just left.
    cacheLimit = Math.max(cacheLimit, needed.size + 12);
    for (const [id, { model, silhouette }] of loaded) {
      if (loaded.size <= cacheLimit) break;
      if (needed.has(id)) continue;
      rising.delete(model);
      silhouette.removeFromParent(); // The model owns the shared geometry.
      free(model);
      loaded.delete(id);
      evicted++;
    }
  }

  function setScale() {
    const resolution = getScale();
    if (!resolution || !viewportHeight) return false;
    // The horizontal scale at the orbit target depends on distance, not tilt.
    const distance = (resolution * viewportHeight) / viewHeightPerMetre;
    controls.minDistance = Math.min(minDistance, distance);
    controls.maxDistance = Math.max(maxDistance, distance);
    camera.position.sub(controls.target).setLength(distance).add(controls.target);
    return controls.update();
  }

  function cameraChanged() {
    syncScale((controls.getDistance() * viewHeightPerMetre) / viewportHeight);
    update();
  }

  function resize() {
    if (closed || !target.clientHeight || !target.clientWidth) return;
    viewportHeight = target.clientHeight;
    camera.aspect = target.clientWidth / viewportHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(target.clientWidth, viewportHeight, false);
    if (!setScale()) update();
  }
  controls.addEventListener("change", cameraChanged);
  const observer = new ResizeObserver(resize);
  observer.observe(target);
  resize();

  function dispose() {
    closed = true;
    if (frame !== undefined) cancelAnimationFrame(frame);
    rising.clear();
    observer.disconnect();
    controls.removeEventListener("change", cameraChanged);
    controls.dispose();
    for (const request of stillLoading.values()) request.abort();
    stillLoading.clear();
    shadows.removeFromParent();
    shadowMaterial.dispose();
    free(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    labelPane.remove();
  }
  return { setScale, setShadowTime, dispose, renderOverlays: requestRender };
}
