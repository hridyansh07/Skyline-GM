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
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import earcut, { flatten } from "earcut";
import { transform } from "ol/proj.js";
import { CRS, local, point, type EN, type Manifest } from "./context";
import { ChunkMaterial, Overlay, type Season } from "./enums";
import { landmarkIcons, mrtIcon, svgURL } from "./icons";
import { mrtRadius, type mapOverlays } from "./layers";
import { colors } from "./palette";
import { heightPlane, planeLimit } from "./plane";
import { seasonColors, seasons, sunPosition, type SunPosition } from "./sun";

type Anchors = ReturnType<typeof mapOverlays>["anchors"];
type LabelKind = Overlay.Mrt | Overlay.Landmarks | Overlay.RoadNames;
const labelOrder: LabelKind[] = [Overlay.Mrt, Overlay.Landmarks, Overlay.RoadNames];
const shadowHeight = 0.12;
const shadowOpacity = 0.42;

function free(root: Object3D) {
  root.traverse((object) => {
    if (object instanceof Mesh || object instanceof LineLoop || object instanceof Sprite) {
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    }
  });
  root.removeFromParent();
}

// SwiftShader (Chrome's software WebGL, used when the GPU is blocked or absent)
// discards stencil-tested draws into a multisampled buffer, so the shadows vanish.
// There the skyline renders without MSAA; hardware keeps antialiasing.
function softwareRenderer() {
  const probe = document.createElement("canvas").getContext("webgl");
  if (!probe) return false;
  const info = probe.getExtension("WEBGL_debug_renderer_info");
  const name = String(probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER));
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader/i.test(name);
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
  scene.background = new Color(colors.sky);
  scene.add(new HemisphereLight("#ffffff", "#b8b2a4", 2.1));
  const sun = new DirectionalLight("#fff0d5", 2.3);
  scene.add(sun);
  const [lon, lat] = point(transform(manifest.origin, CRS, "EPSG:4326"));
  const [northE, northN] = point(transform([lon, lat + 0.01], "EPSG:4326", CRS));
  const gridNorth = new Vector3(northE - manifest.origin[0], 0, manifest.origin[1] - northN).normalize();
  const gridEast = new Vector3(-gridNorth.z, 0, gridNorth.x);
  // One shadow layer per season. Each layer tints a pixel at most once (its own stencil
  // value), so where both seasons shade the ground the two tints mix instead of stacking.
  const shadowLayers = seasons.map((day, i) => {
    const group = new Group();
    group.visible = false;
    group.matrixAutoUpdate = false;
    const material = new MeshBasicMaterial({
      color: seasonColors[day],
      transparent: true,
      opacity: shadowOpacity,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      stencilWrite: true,
      stencilFunc: NotEqualStencilFunc,
      stencilRef: i + 1,
      stencilZPass: ReplaceStencilOp,
    });
    scene.add(group);
    // strength: how far the sun is up (0 to 1); visible: whether the user shows this season.
    return { day, group, material, offset: new Vector3(), strength: 0, visible: true };
  });
  const ground = new Mesh(new PlaneGeometry(24000, 24000), new MeshStandardMaterial({ color: colors.ground }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  scene.add(ground);
  const textures = new TextureLoader();
  let iconsLoading = 0;
  // A screen-sized icon: sizeAttenuation off keeps it the same size at every distance.
  const sprites: { sprite: Sprite; px: number; height: number; rises: boolean }[] = [];
  function badge(svg: string, px: number, at: Vector3, rises: boolean) {
    iconsLoading++;
    const loadedIcon = () => {
      iconsLoading--;
      requestRender();
    };
    const map = textures.load(svgURL(svg, 96), loadedIcon, undefined, loadedIcon);
    map.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, depthWrite: false }));
    sprite.center.set(0.5, 0);
    sprite.position.copy(at);
    sprite.renderOrder = 3;
    sprites.push({ sprite, px, height: at.y, rises });
    return sprite;
  }
  const stations = new Group(),
    buffers = new Group(),
    landmarks = new Group();
  scene.add(stations, buffers, landmarks);
  for (const { en } of anchors.mrt) {
    stations.add(badge(mrtIcon, 26, new Vector3(...local(en, manifest.origin, 0.5)), false));
    const fill = new Mesh(
      new CircleGeometry(mrtRadius, 96),
      new MeshBasicMaterial({ color: colors.transit, transparent: true, opacity: 0.07, depthWrite: false }),
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(...local(en, manifest.origin, 0.03));
    buffers.add(fill);
    const points = Array.from({ length: 96 }, (_, i) => {
      const angle = (2 * Math.PI * i) / 96;
      return new Vector3(mrtRadius * Math.cos(angle), 0, mrtRadius * Math.sin(angle));
    });
    const edge = new LineLoop(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({ color: colors.transit }));
    edge.position.set(...local(en, manifest.origin, 0.13));
    buffers.add(edge);
  }
  function loop(ring: EN[], color: string, height: number, depthTest: boolean) {
    const line = new LineLoop(
      new BufferGeometry().setFromPoints(ring.slice(0, -1).map((en) => new Vector3(...local(en, manifest.origin, height)))),
      new LineBasicMaterial({ color, depthTest, depthWrite: depthTest, transparent: !depthTest }),
    );
    if (!depthTest) line.renderOrder = 2;
    return line;
  }
  const outline = (ring: EN[], color: string, height: number, depthTest: boolean) => scene.add(loop(ring, color, height, depthTest));
  // Locked landmarks: a brass ring at the ground and at the roof, and a lock or seal badge on top.
  const roofRings: { line: LineLoop; height: number }[] = [];
  for (const { en, geometry, height, status: landmarkStatus } of anchors.landmarks) {
    const ring = geometry.getCoordinates()[0] as EN[];
    landmarks.add(loop(ring, colors.landmark, 0.3, true));
    const roof = loop(ring, colors.verified, 0, true);
    roofRings.push({ line: roof, height });
    landmarks.add(roof, badge(landmarkIcons[landmarkStatus], 24, new Vector3(...local(en, manifest.origin, height)), true));
  }
  const zoneFill = new MeshBasicMaterial({ color: colors.zone3d, opacity: 0.2, transparent: true, depthWrite: false, side: DoubleSide });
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
    for (const ring of polygon) outline(ring, colors.zone, 0.2, true);
  }
  if (plot) outline(plot, colors.plot, 0.4, false);

  const renderer = new WebGLRenderer({ antialias: !softwareRenderer(), powerPreference: "low-power", stencil: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.domElement.setAttribute("aria-label", "Orbit the site with drag; zoom with the scroll wheel");
  target.append(renderer.domElement);
  const labelPane = document.createElement("div");
  labelPane.className = "skyline-labels";
  target.append(labelPane);
  // Station and landmark names sit above their badges; road names sit on the road.
  const labels: { kind: LabelKind; element: HTMLElement; point: Vector3; height: number; lift: number; width: number; heightPx: number }[] = [];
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
      labels.push({
        kind,
        element,
        point,
        height: kind === Overlay.Mrt ? 0 : anchor.height,
        lift: kind === Overlay.RoadNames ? 5 : 32,
        width: element.offsetWidth,
        heightPx: element.offsetHeight,
      });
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
  const loaded = new Map<string, { model: Group; silhouettes: Group[] }>();
  const failed = new Set<string>();
  const frustum = new Frustum();
  const streamProjection = new Matrix4();
  const projectionView = new Matrix4();
  const shadowBounds = new Box3();
  let frames = 0,
    evicted = 0,
    closed = false,
    ready = false,
    revealed = false;
  let cacheLimit = 48;
  let visible = new Set<string>();
  let needed = new Set<string>();
  let frame: number | undefined;
  let viewDirty = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rising = new Map<Group, Mesh[]>();
  let introStart: number | undefined;
  let rise = reducedMotion.matches ? 1 : 0.03;

  // The height plane over a plot, if shown. It grows from the ground while the camera flies to it.
  let plane: { group: Group; labels: { element: HTMLElement; point: Vector3 }[]; start?: number; grow: number } | undefined;
  let flight: { start?: number; fromTarget: Vector3; toTarget: Vector3; fromCamera: Vector3; toCamera: Vector3 } | undefined;
  const metres = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

  function clearPlane() {
    if (!plane) return;
    free(plane.group);
    for (const { element } of plane.labels) element.remove();
    plane = undefined;
    update();
  }

  // Shows the MR 55 cl.44 plane over `ring` and flies to it. `probe` compares one building's roof with the plane above it.
  function showPlane(options: { ring: EN[]; near: EN; opposite: EN; caption: string; probe?: { en: EN; height: number; name: string } }) {
    clearPlane();
    const { ring, near, opposite, caption, probe } = options;
    const { group, low, high } = heightPlane({ ring, near, opposite, origin: manifest.origin });
    const tag = (text: string, en: EN, height: number, className: string) => {
      const element = document.createElement("span");
      element.className = `plane-label ${className}`;
      element.textContent = text;
      labelPane.append(element);
      return { element, point: new Vector3(...local(en, manifest.origin, height)) };
    };
    const labels = [
      tag(`${metres.format(high.height)} m at the back`, high.en, high.height, "high"),
      tag(`${caption} · ${metres.format(low.height)} m at the front`, low.en, low.height, "low"),
    ];
    if (probe) {
      const limit = planeLimit({ near, opposite, at: probe.en });
      const tick = new LineLoop(
        new BufferGeometry().setFromPoints([
          new Vector3(...local(probe.en, manifest.origin, probe.height)),
          new Vector3(...local(probe.en, manifest.origin, limit)),
        ]),
        new LineBasicMaterial({ color: colors.verified, depthTest: false, transparent: true }),
      );
      tick.renderOrder = 6;
      group.add(tick);
      const room = limit - probe.height;
      labels.push(tag(`${probe.name}: ${metres.format(Math.abs(room))} m ${room >= 0 ? "under" : "over"} the plane`, probe.en, limit, "probe"));
    }
    const grow = reducedMotion.matches ? 1 : 0.001;
    group.scale.y = grow;
    scene.add(group);
    plane = { group, labels, grow };

    // Look across the plot from the road side, so the plane visibly rises away from the road.
    const centre = new Vector3();
    for (const en of ring.slice(0, -1)) centre.add(new Vector3(...local(en, manifest.origin)));
    centre.divideScalar(ring.length - 1).setY(high.height * 0.42);
    const row = Math.hypot(opposite[0] - near[0], opposite[1] - near[1]);
    const toward = new Vector3((opposite[0] - near[0]) / row, 0, -(opposite[1] - near[1]) / row);
    const side = new Vector3(-toward.z, 0, toward.x);
    const span = Math.max(...ring.map((en) => new Vector3(...local(en, manifest.origin)).setY(centre.y).distanceTo(centre)));
    // Far enough that the plane's high edge, above the target, stays in frame.
    const distance = Math.min(maxDistance, Math.max(320, span * 3.4, high.height * 2.7));
    const direction = toward.multiplyScalar(0.75).addScaledVector(side, 0.45).setY(0.5).normalize();
    flight = {
      fromTarget: controls.target.clone(),
      toTarget: centre,
      fromCamera: camera.position.clone(),
      toCamera: centre.clone().addScaledVector(direction, distance),
    };
    requestRender();
  }

  function drawPlaneLabels() {
    if (!plane) return;
    const width = target.clientWidth;
    for (const { element, point } of plane.labels) {
      projected
        .copy(point)
        .setY(point.y * plane.grow)
        .project(camera);
      const x = ((projected.x + 1) * width) / 2,
        y = ((1 - projected.y) * viewportHeight) / 2;
      element.hidden = plane.grow < 0.6 || projected.z < -1 || projected.z > 1 || x < 0 || x > width || y < 60 || y > viewportHeight;
      element.style.transform = `translate(${x - element.offsetWidth / 2}px,${y - element.offsetHeight - 8}px)`;
    }
  }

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
      const top = y - label.heightPx - label.lift,
        bottom = y - label.lift;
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
    if (flight) {
      flight.start ??= time;
      const t = reducedMotion.matches ? 1 : Math.min(1, (time - flight.start) / 1500);
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased);
      camera.position.lerpVectors(flight.fromCamera, flight.toCamera, eased);
      controls.update();
      if (t < 1) requestRender();
      else flight = undefined;
    }
    if (plane && plane.grow < 1) {
      plane.start ??= time + 450;
      const t = Math.min(1, Math.max(0, (time - plane.start) / 1700));
      plane.grow = Math.max(0.001, 1 - (1 - t) ** 3);
      plane.group.scale.y = plane.grow;
      requestRender();
    }
    const pending = [...stillLoading.keys()].some((id) => needed.has(id));
    ready ||= !pending;
    // Chunks, shaders and icons arrive over several frames. The canvas and labels stay transparent
    // until one frame has drawn all of them, then fade in together as the buildings start to rise.
    const complete = ready && !iconsLoading;
    if (rise < 1 && rising.size && (introStart !== undefined || revealed)) {
      introStart ??= time + 180;
      const progress = reducedMotion.matches ? 1 : Math.min(1, Math.max(0, (time - introStart) / 1350));
      rise = 1 - 0.97 * (1 - progress) ** 2;
      for (const meshes of rising.values()) for (const mesh of meshes) mesh.scale.y = rise;
      if (progress < 1) requestRender();
      else rising.clear();
    }
    stations.visible = layerVisible(Overlay.Mrt);
    buffers.visible = layerVisible(Overlay.Radius);
    landmarks.visible = layerVisible(Overlay.Landmarks);
    for (const { sprite, px, height, rises } of sprites) {
      // Without size attenuation a sprite's scale is a fraction of the viewport height, divided by the projection's y scale.
      const scale = (2 * px) / (camera.projectionMatrix.elements[5]! * Math.max(1, viewportHeight));
      sprite.scale.set(scale, scale, 1);
      sprite.position.y = rises ? height * rise : height;
    }
    for (const { line, height } of roofRings) line.position.y = height * rise + 0.3;
    // Collapse the prisms onto the ground plane. The stencil blends each pixel once per season, even where shadows overlap.
    // While the buildings rise, their roofs sit just above the ground and the shadow pass
    // would tint them; the shadows fade in over the second half of the rise instead.
    const fade = Math.min(1, Math.max(0, (rise - 0.5) / 0.5)) ** 2;
    for (const { group, material, offset, strength, visible } of shadowLayers) {
      material.opacity = shadowOpacity * strength * fade;
      group.visible = visible && material.opacity > 0;
      group.matrix.set(1, offset.x * rise, 0, 0, 0, 0, 0, shadowHeight, 0, offset.z * rise, 1, 0, 0, 0, 0, 1);
      group.matrixWorldNeedsUpdate = true;
    }
    renderer.render(scene, camera);
    drawLabels();
    drawPlaneLabels();
    if (complete && !revealed) {
      revealed = true;
      renderer.domElement.classList.add("revealed");
      labelPane.classList.add("revealed");
      requestRender();
    }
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

  // Minutes after midnight, Bangkok time, the same clock time in each season.
  // Returns where the sun is in each season. The lighting follows the first season with the sun up.
  function setShadowTime(time: { minutes: number }) {
    const { minutes } = time;
    const positions = new Map<Season, SunPosition>();
    let lit: SunPosition | undefined;
    for (const layer of shadowLayers) {
      const sunAt = sunPosition({ day: layer.day, minutes, latitude: lat, longitude: lon });
      positions.set(layer.day, sunAt);
      const up = sunAt.up;
      layer.strength = Math.min(1, Math.max(0, up) / 0.15);
      layer.offset
        .copy(gridNorth)
        .multiplyScalar(sunAt.north)
        .addScaledVector(gridEast, sunAt.east)
        .multiplyScalar(up > 0 ? -1 / up : 0);
      if (!lit && up > 0) lit = sunAt;
    }
    const light = lit ?? positions.get(shadowLayers[0]!.day)!;
    sun.position.copy(gridNorth).multiplyScalar(light.north).addScaledVector(gridEast, light.east).setY(light.up);
    sun.intensity = 2.3 * Math.min(1, Math.max(0, light.up) / 0.15);
    update();
    return positions;
  }

  // Shows or hides one season's shadows.
  function setSeason(options: { season: Season; visible: boolean }) {
    const layer = shadowLayers.find(({ day }) => day === options.season);
    if (!layer) return;
    layer.visible = options.visible;
    update();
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
        const { min, max } = bounds;
        // Shadows still fading in count, so their chunks are loaded when the fade ends.
        return shadowLayers.some(({ offset, strength, visible }) => {
          if (!visible || !strength) return false;
          const dx = offset.x * max.y,
            dz = offset.z * max.y;
          shadowBounds.min.set(min.x + Math.min(0, dx), shadowHeight, min.z + Math.min(0, dz));
          shadowBounds.max.set(max.x + Math.max(0, dx), shadowHeight, max.z + Math.max(0, dz));
          return frustum.intersectsBox(shadowBounds);
        });
      })
      .sort(
        (a, b) =>
          Number(visible.has(b.id)) - Number(visible.has(a.id)) || a.bounds.distanceToPoint(controls.target) - b.bounds.distanceToPoint(controls.target),
      );
    needed = new Set(active.map((c) => c.id));
    for (const id of failed) if (!needed.has(id)) failed.delete(id);
    for (const [id, { model, silhouettes }] of loaded) {
      model.visible = visible.has(id);
      for (const silhouette of silhouettes) silhouette.visible = needed.has(id);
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
          const silhouettes = shadowLayers.map(() => new Group());
          const buildings: Mesh[] = [];
          gltf.scene.traverse((object) => {
            if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
            if (object.material.name === ChunkMaterial.Roads) {
              object.material.dispose();
              object.material = new MeshBasicMaterial({
                name: ChunkMaterial.Roads,
                color: colors.roads3d,
                polygonOffset: true,
                polygonOffsetFactor: -1,
                polygonOffsetUnits: -1,
              });
            } else if (object.material.name === ChunkMaterial.Roofs || object.material.name === ChunkMaterial.Walls) {
              buildings.push(object);
              shadowLayers.forEach(({ material }, i) => {
                const shadow = new Mesh(object.geometry, material);
                shadow.frustumCulled = false; // The projected chunk bounds already account for the shear.
                shadow.renderOrder = 1;
                silhouettes[i]!.add(shadow);
              });
            }
          });
          if (rise < 1 && buildings.length) {
            for (const mesh of buildings) mesh.scale.y = rise;
            rising.set(gltf.scene, buildings);
          }
          gltf.scene.visible = visible.has(id);
          skyline.add(gltf.scene);
          silhouettes.forEach((silhouette, i) => {
            silhouette.visible = needed.has(id);
            shadowLayers[i]!.group.add(silhouette);
          });
          loaded.set(id, { model: gltf.scene, silhouettes });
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
    for (const [id, { model, silhouettes }] of loaded) {
      if (loaded.size <= cacheLimit) break;
      if (needed.has(id)) continue;
      rising.delete(model);
      for (const silhouette of silhouettes) silhouette.removeFromParent(); // The model owns the shared geometry.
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
  // A drag or scroll takes over from a flight in progress.
  const stopFlight = () => (flight = undefined);
  controls.addEventListener("start", stopFlight);
  const observer = new ResizeObserver(resize);
  observer.observe(target);
  resize();

  function dispose() {
    closed = true;
    if (frame !== undefined) cancelAnimationFrame(frame);
    rising.clear();
    observer.disconnect();
    controls.removeEventListener("change", cameraChanged);
    controls.removeEventListener("start", stopFlight);
    flight = undefined;
    controls.dispose();
    for (const request of stillLoading.values()) request.abort();
    stillLoading.clear();
    for (const { group, material } of shadowLayers) {
      group.removeFromParent();
      material.dispose();
    }
    free(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    labelPane.remove();
  }
  return { setScale, setShadowTime, setSeason, showPlane, clearPlane, dispose, renderOverlays: requestRender };
}
