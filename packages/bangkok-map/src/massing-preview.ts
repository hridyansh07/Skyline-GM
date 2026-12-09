// A small side-by-side render of the three building-type massings on the same
// footprint and height, so the user sees how each typology reads before
// placing one. It renders on demand only: on mount, resize and selection.
import {
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  RingGeometry,
  Scene,
  Vector2,
  WebGLRenderer,
} from "three";
import { BuildingType } from "./enums";
import { buildingMassing, disposeMassing } from "./massing";
import { colors } from "./palette";

export const previewTypes: BuildingType[] = [BuildingType.Condo, BuildingType.Office, BuildingType.Hotel];
export const previewEnvelope = { width: 40, depth: 30, height: 120 };
const spacing = 62;

export function mountMassingPreview(options: { target: HTMLElement; selected: BuildingType; onSelect: (type: BuildingType) => void }) {
  const { target, onSelect } = options;
  let selected = options.selected;
  const scene = new Scene();
  scene.background = new Color(colors.sky);
  scene.add(new HemisphereLight("#ffffff", "#b8b2a4", 2.2));
  const sun = new DirectionalLight("#fff3dc", 2.4);
  sun.position.set(-0.6, 1, 0.8);
  scene.add(sun);
  const ground = new Mesh(new CircleGeometry(900, 48), new MeshBasicMaterial({ color: colors.ground }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const models = previewTypes.map((type, i) => {
    const holder = new Group();
    holder.position.x = (i - 1) * spacing;
    holder.rotation.y = -0.35;
    const model = buildingMassing({ type, ...previewEnvelope });
    holder.add(model);
    const ring = new Mesh(new RingGeometry(27, 30, 48), new MeshBasicMaterial({ color: colors.plot }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.2;
    holder.add(ring);
    scene.add(holder);
    const materials: MeshStandardMaterial[] = [];
    model.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) materials.push(o.material);
    });
    return { type, holder, model, ring, materials };
  });
  const camera = new PerspectiveCamera(30, 2, 10, 2000);
  camera.position.set(0, 95, 285);
  camera.lookAt(0, 56, 0);
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.setAttribute("aria-hidden", "true");
  target.prepend(renderer.domElement);
  let frame: number | undefined;

  function render() {
    frame = undefined;
    for (const { type, ring, materials } of models) {
      const on = type === selected;
      ring.visible = on;
      for (const m of materials) {
        m.transparent = !on;
        m.opacity = on ? 1 : 0.32;
        m.depthWrite = on;
      }
    }
    renderer.render(scene, camera);
  }
  const requestRender = () => {
    if (frame === undefined) frame = requestAnimationFrame(render);
  };
  function resize() {
    const w = target.clientWidth;
    if (!w) return;
    const height = Math.round(w * 0.5);
    camera.aspect = w / height;
    camera.updateProjectionMatrix();
    renderer.setSize(w, height);
    requestRender();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(target);
  resize();

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  renderer.domElement.addEventListener("click", (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = models.find(({ model }) => raycaster.intersectObject(model, true).length);
    if (hit && hit.type !== selected) onSelect(hit.type);
  });

  return {
    select(type: BuildingType) {
      selected = type;
      requestRender();
    },
    dispose() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      for (const { model, ring } of models) {
        disposeMassing(model);
        ring.geometry.dispose();
        (ring.material as MeshBasicMaterial).dispose();
      }
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
