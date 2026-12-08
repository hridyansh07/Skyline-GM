import {
  Box3, BufferGeometry, Color, DirectionalLight, Frustum, Group, HemisphereLight, LineBasicMaterial, LineLoop,
  Matrix4, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry,
  Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { CRS, local, type EN, type Manifest } from './context';

function free(root: Object3D) {
  root.traverse(object => {
    if (object instanceof Mesh || object instanceof LineLoop) {
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    }
  });
  root.removeFromParent();
}

export function mountSkyline(target: HTMLElement, note: HTMLElement, manifest: Manifest, assets: URL, center: EN,
  plot: EN[] | undefined, stations: { id: string; en: EN }[], zone: EN[][][]) {
  if (manifest.crs !== CRS || !manifest.chunks.length) throw new Error('No metric skyline chunks available.');
  const scene = new Scene();
  scene.background = new Color('#d8e4e4');
  scene.add(new HemisphereLight('#ffffff', '#b0a99b', 2.1));
  const sun = new DirectionalLight('#fff0d5', 2.3);
  sun.position.set(-350, 800, 300);
  scene.add(sun);
  const ground = new Mesh(new PlaneGeometry(10000, 10000), new MeshStandardMaterial({ color: '#9fab9d' }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  scene.add(ground);
  for (const station of stations) {
    const mark = new Mesh(new SphereGeometry(8, 12, 8), new MeshStandardMaterial({ color: '#195e90' }));
    mark.name = station.id;
    mark.position.set(...local(station.en, manifest.origin, 8));
    scene.add(mark);
  }
  function outline(ring: EN[], color: string, height: number, depthTest: boolean) {
    const line = new LineLoop(new BufferGeometry().setFromPoints(ring.slice(0, -1)
      .map(en => new Vector3(...local(en, manifest.origin, height)))), new LineBasicMaterial({ color, depthTest }));
    if (!depthTest) line.renderOrder = 1;
    scene.add(line);
  }
  for (const polygon of zone) for (const ring of polygon) outline(ring, '#e26b2d', 0.2, true);
  if (plot) outline(plot, '#106257', 0.4, false);

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.domElement.setAttribute('aria-label', 'Orbit the site with drag; zoom with the scroll wheel');
  target.append(renderer.domElement);
  const camera = new PerspectiveCamera(47, 1, 1, 3200);
  const focus = new Vector3(...local(center, manifest.origin));
  camera.position.copy(focus).add(new Vector3(100, 510, 650));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(focus);
  controls.maxDistance = 1800;
  controls.minDistance = 85;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.update();

  const skyline = new Group();
  scene.add(skyline);
  const chunks = manifest.chunks.map(chunk => ({ ...chunk, bounds: new Box3(
    new Vector3(...chunk.box3.slice(0, 3)), new Vector3(...chunk.box3.slice(3, 6))),
  }));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const stillLoading = new Map<string, AbortController>();
  const loaded = new Map<string, Group>();
  const failed = new Set<string>();
  const frustum = new Frustum();
  const projectionView = new Matrix4();
  const limit = 48;
  let frames = 0, evicted = 0, closed = false;
  let visible = new Set<string>();

  function render() {
    if (closed) return;
    renderer.render(scene, camera);
    target.dataset.frames = String(++frames);
    target.dataset.cached = String(loaded.size);
    target.dataset.evicted = String(evicted);
    target.dataset.visible = String([...loaded.keys()].filter(id => visible.has(id)).length);
    note.textContent = failed.size ? `${failed.size} chunks could not load. Switch to 2D and back to retry.` :
      stillLoading.size ? 'Loading visible buildings…' : 'Skyline context · Drag to orbit · Scroll to zoom · Blue: MRT';
  }

  function update() {
    if (closed) return;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const active = chunks.filter(c => frustum.intersectsBox(c.bounds))
      .sort((a,b) => a.bounds.distanceToPoint(controls.target)-b.bounds.distanceToPoint(controls.target)).slice(0, limit);
    visible = new Set(active.map(c => c.id));
    for (const id of failed) if (!visible.has(id)) failed.delete(id);
    for (const [id, request] of stillLoading) if (!visible.has(id)) { request.abort(); stillLoading.delete(id); }
    for (const [id, mesh] of loaded) mesh.visible = visible.has(id);
    for (const { id, file } of active) {
      const cached = loaded.get(id);
      if (cached) { loaded.delete(id); loaded.set(id, cached); continue; }
      if (stillLoading.has(id) || failed.has(id)) continue;
      const request = new AbortController();
      stillLoading.set(id, request);
      const url = new URL(`3d/${file}`, assets);
      void fetch(url, { signal: request.signal }).then(response => {
        if (!response.ok) throw new Error(`${id}: HTTP ${response.status}`);
        return response.arrayBuffer();
      }).then(bytes => loader.parseAsync(bytes, assets.href)).then(gltf => {
        if (closed || request.signal.aborted) { free(gltf.scene); return; }
        skyline.add(gltf.scene);
        loaded.set(id, gltf.scene);
        while (loaded.size > limit) {
          const old = [...loaded].find(([key]) => !visible.has(key));
          if (!old) break;
          free(old[1]);
          loaded.delete(old[0]);
          evicted++;
        }
      }).catch(() => { if (!request.signal.aborted) failed.add(id); }).finally(() => {
        if (stillLoading.get(id) === request) { stillLoading.delete(id); render(); }
      });
    }
    render();
  }

  function resize() {
    if (closed || !target.clientHeight || !target.clientWidth) return;
    camera.aspect = target.clientWidth / target.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(target.clientWidth, target.clientHeight, false);
    update();
  }
  controls.addEventListener('change', update);
  const observer = new ResizeObserver(resize);
  observer.observe(target);
  resize();

  return () => {
    closed = true;
    observer.disconnect();
    controls.removeEventListener('change', update);
    controls.dispose();
    for (const request of stillLoading.values()) request.abort();
    stillLoading.clear();
    free(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
