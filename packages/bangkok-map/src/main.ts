import "ol/ol.css";
import "./style.css";
import { sha256Hex } from "@gm-bangkok/sdk";
import Feature from "ol/Feature.js";
import Map from "ol/Map.js";
import View from "ol/View.js";
import { defaults as controls, ScaleLine } from "ol/control.js";
import { platformModifierKeyOnly } from "ol/events/condition.js";
import { extend } from "ol/extent.js";
import Polygon from "ol/geom/Polygon.js";
import type MultiPolygon from "ol/geom/MultiPolygon.js";
import type Point from "ol/geom/Point.js";
import Draw from "ol/interaction/Draw.js";
import Modify from "ol/interaction/Modify.js";
import Snap from "ol/interaction/Snap.js";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import { Fill, Stroke, Style } from "ol/style.js";
import { point, projection, readContext, type EN } from "./context";
import { BuildingType, CanalUse, FarBonus, FeatureKind, HeightSource, MapMode, Overlay, RowSource, enumValues } from "./enums";
import { mapOverlays } from "./layers";
import { inZone, isValid, roadReference, waterDistance, type PlotInput } from "./plot";
import { PlotSdkAdapter } from "./plot-sdk";
import { loadRules } from "./rules";
import { parseChoice, parseContext, parseManifest } from "./validate";
import bundle from "virtual:rule-bundle";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mapElement = el("map");
const skylineElement = el("skyline");
const skylineStatus = el("skyline-status");
const skylineTools = el("skyline-tools");
const shadowControl = el("shadow-control");
const shadowTime = el<HTMLInputElement>("shadow-time");
const shadowClock = el("shadow-clock");
const hint = el("hint");
const clear = el<HTMLButtonElement>("clear");
const override = el<HTMLInputElement>("row-override");
const modes: { [M in MapMode]: HTMLButtonElement } = {
  [MapMode.Draw]: el<HTMLButtonElement>("draw"),
  [MapMode.Edit]: el<HTMLButtonElement>("edit"),
  [MapMode.Road]: el<HTMLButtonElement>("road"),
};
const mapButton = el<HTMLButtonElement>("view-map");
const skylineButton = el<HTMLButtonElement>("view-skyline");
const layerMenu = el("map-layers");
const bonusInputs = document.querySelectorAll<HTMLInputElement>("#far-bonuses input");
const scale = el<HTMLSelectElement>("view-scale");
const scaleLabel = el("scale-label");
const assetURL = new URL(`${import.meta.env.BASE_URL}assets/`, document.baseURI);
const display = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const measurement = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const heightSources: { [H in HeightSource]: string } = {
  [HeightSource.Google2023]: "estimated from Google Open Buildings (2023)",
  [HeightSource.VerifiedOsm]: "OpenStreetMap, cross-checked against the EIA",
  [HeightSource.Bma]: "Bangkok Metropolitan Administration",
  [HeightSource.Fallback12m]: "default model height; no measured height available",
};
const canalUses: number[] = [CanalUse.IrrigationCanal, CanalUse.PerennialCanal, CanalUse.SeasonalCanal];
const twoDigits = (n: number) => (n < 10 ? "0" : "") + n;
skylineButton.disabled = true;

const paint = (fill: string, stroke?: string, width = 1) =>
  new Style({
    fill: new Fill({ color: fill }),
    stroke: stroke ? new Stroke({ color: stroke, width }) : undefined,
  });
const palette = {
  zone: paint("#f3c99d60", "#bd673d", 2),
  road_surface: paint("#fffdf5", "#dcd9ca", 0.8),
  building: paint("#babdb0", "#a9ac9d", 0.7),
  water: paint("#9dbfc5", "#83aab1", 1),
  selected: paint("#0f706d35", "#07615c", 3),
  invalid: paint("#cc593b38", "#ae3027", 3),
  road: paint("transparent", "#a6ada26b", 1),
  facing: paint("transparent", "#d85e30", 5),
};

async function start() {
  const contextURL = new URL("2d/zone-context.geojson", assetURL);
  contextURL.searchParams.set("sha256", bundle.contextSha256);
  const response = await fetch(contextURL);
  if (!response.ok) throw new Error("The committed map snapshot is missing.");
  const bytes = await response.arrayBuffer();
  const text = new TextDecoder().decode(bytes);
  const sha256 = globalThis.crypto?.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => ("0" + b.toString(16)).slice(-2)).join("")
    : sha256Hex(text);
  if (sha256 !== bundle.contextSha256) throw new Error("Map context SHA-256 does not match the committed snapshot.");
  const context = parseContext({ json: JSON.parse(text) });
  const features = readContext(context);
  const adapter = new PlotSdkAdapter({ context, features, snapshotSha256: sha256 });
  const layerSource = (kind: FeatureKind) => new VectorSource({ features: features.filter((f) => f.get("kind") === kind), wrapX: false });
  const zone = layerSource(FeatureKind.Zone);
  const roads = layerSource(FeatureKind.Road);
  const surfaces = layerSource(FeatureKind.RoadSurface);
  const buildings = layerSource(FeatureKind.Building);
  const water = layerSource(FeatureKind.Water);
  const stations = layerSource(FeatureKind.Station);
  const canals = water.getFeatures().filter((f) => canalUses.includes(f.get("water_type")));
  const overlays = mapOverlays({ roads, buildings, stations });
  const landmarkPicker = el<HTMLSelectElement>("select-landmark");
  const landmarkDetails = el("landmark-details");
  const study = el("site-study");
  const landmarkTitle = el("landmark-title");
  let returnFocus: HTMLElement | undefined;
  for (const { text } of overlays.anchors.landmarks) landmarkPicker.add(new Option(text, text));
  el("landmark-picker").hidden = !overlays.anchors.landmarks.length;

  function inspectLandmark(name: string) {
    const landmark = overlays.anchors.landmarks.find(({ text }) => text === name);
    if (!landmark) return;
    if (landmarkDetails.hidden && document.activeElement instanceof HTMLElement) returnFocus = document.activeElement;
    landmarkPicker.value = name;
    landmarkTitle.textContent = name;
    el("landmark-height").textContent = `${measurement.format(landmark.height)} m`;
    el("landmark-area").textContent = `${display.format(landmark.geometry.getArea())} m²`;
    const footprintSource = landmark.footprintId.startsWith("osm-") ? "OpenStreetMap" : "Bangkok Metropolitan Administration";
    el("landmark-sources").textContent =
      `Height: ${heightSources[landmark.heightSource]}. ` +
      `Footprint: ${footprintSource}${landmark.multipleFootprints ? " (largest mapped building, not the whole site)" : ""}.`;
    el("landmark-eia").hidden = !landmark.footprintId.startsWith("osm-way/1249861556-");
    study.hidden = true;
    landmarkDetails.hidden = false;
    landmarkTitle.focus();
  }
  landmarkPicker.onchange = () => {
    if (landmarkPicker.value) inspectLandmark(landmarkPicker.value);
    else closeLandmark();
  };
  function closeLandmark() {
    landmarkDetails.hidden = true;
    study.hidden = false;
    landmarkPicker.value = "";
    (returnFocus?.isConnected && returnFocus.getClientRects().length ? returnFocus : landmarkPicker).focus();
  }
  el("back-to-study").onclick = closeLandmark;
  const plotStore = new VectorSource<Feature<Polygon>>({ wrapX: false });
  let selectedRoad: Feature | undefined;
  let mode: MapMode | undefined;
  let payload: PlotInput | null = null;
  const plotLayer = new VectorLayer({ source: plotStore, style: (f) => (f.get("invalid") ? palette.invalid : palette.selected) });
  const roadLayer = new VectorLayer({ source: roads, style: (f) => (f === selectedRoad ? palette.facing : mode === MapMode.Road ? palette.road : undefined) });
  const coverage = extend(extend(buildings.getExtent()!, surfaces.getExtent()!), water.getExtent()!);
  const view = new View({
    projection: projection(),
    center: context.anchors[0].en,
    resolution: 2,
    minResolution: 0.08,
    maxResolution: 18,
    extent: coverage,
    smoothExtentConstraint: false,
    smoothResolutionConstraint: false,
    enableRotation: false,
  });
  const map = new Map({
    target: mapElement,
    view,
    controls: controls({ rotate: false, attribution: false }).extend([new ScaleLine({ target: el("map-scale-bar") })]),
    layers: [
      new VectorLayer({ source: zone, style: palette.zone }),
      new VectorLayer({ source: water, style: palette.water }),
      new VectorLayer({ source: surfaces, style: palette.road_surface }),
      new VectorLayer({ source: buildings, style: palette.building }),
      overlays.radius,
      roadLayer,
      plotLayer,
      overlays.roadNames,
      overlays.landmarks,
      overlays.mrt,
    ],
  });
  const zoneGeometry = zone.getFeatures()[0]?.getGeometry() as Polygon | MultiPolygon | undefined;
  if (!zoneGeometry) throw new Error("The enacted zone has no geometry.");
  view.fit(zoneGeometry, { padding: [85, 65, 65, 65] });
  const trace = new VectorSource({ features: [...buildings.getFeatures(), ...surfaces.getFeatures()], wrapX: false });
  const draw = new Draw({ source: plotStore, type: "Polygon", stopClick: true, trace: platformModifierKeyOnly, traceSource: trace });
  const modify = new Modify({ source: plotStore });
  map.addInteraction(draw);
  map.addInteraction(modify);
  // OpenLayers handles interactions in reverse insertion order. Snap must receive the pointer first.
  const snap = new Snap({ source: trace, pixelTolerance: 9, edge: true, vertex: true });
  map.addInteraction(snap);

  function setMode(next?: typeof mode) {
    mode = next;
    draw.setActive(mode === MapMode.Draw);
    modify.setActive(mode === MapMode.Edit);
    snap.setActive(mode === MapMode.Draw || mode === MapMode.Edit);
    roadLayer.changed();
    for (const name of enumValues(MapMode)) modes[name].setAttribute("aria-pressed", String(mode === name));
    hint.textContent =
      mode === MapMode.Draw
        ? "Click vertices; click the first point to close. Ctrl/⌘-click to trace an outline."
        : mode === MapMode.Edit
          ? "Drag an edge or vertex to edit. Alt-click a vertex to remove it."
          : mode === MapMode.Road
            ? "Click the road centreline your plot faces."
            : "Draw a plot inside the orange zone to begin.";
  }

  function update() {
    const plotFeature = plotStore.getFeatures()[0];
    const plot = plotFeature?.getGeometry();
    const valid = !!plot && isValid(plot);
    plotFeature?.set("invalid", !valid);
    const scoped = valid && inZone({ plot, zone: zoneGeometry! });
    const measured = selectedRoad?.get("width_m") as number | null | undefined;
    const manual = override.valueAsNumber;
    const hasOverride = override.validity.valid && Number.isFinite(manual) && manual > 0;
    const row = hasOverride ? manual : override.value || override.validity.badInput ? null : (measured ?? null);
    const roadLabel = selectedRoad && (selectedRoad.get("name")?.trim() || `Road segment ${selectedRoad.getId()}`);
    el("road-name").textContent = roadLabel || "None selected";
    override.disabled = !selectedRoad;
    override.placeholder = measured == null ? (selectedRoad ? "Enter surveyed width" : "Choose a road first") : String(measured);
    el("row-source").textContent = !override.validity.valid
      ? "Enter a positive width in metres."
      : row == null
        ? selectedRoad
          ? "No reliable measured width. Enter a surveyed ROW."
          : "ROW is the full width between road boundaries."
        : `${display.format(row)} m · ${hasOverride ? "manual override" : "BMA map estimate"}`;
    let transit: number | null = null;
    let canal: number | null = null;
    if (valid) {
      for (const station of stations.getFeatures()) {
        const p = point((station.getGeometry() as Point).getCoordinates());
        const q = point(plot.getClosestPoint(p));
        const distance = plot.intersectsCoordinate(p) ? 0 : Math.hypot(p[0] - q[0], p[1] - q[1]);
        transit = transit === null ? distance : Math.min(transit, distance);
      }
      for (const f of canals) {
        const distance = waterDistance({ plot, water: f.getGeometry() as Polygon });
        canal = canal === null ? distance : Math.min(canal, distance);
      }
    }
    el("area").textContent = valid ? `${display.format(plot.getArea())} m²` : plot ? "Invalid plot" : "—";
    el("zone").textContent = scoped ? context.zoneCode : valid ? "Outside / crosses boundary" : "—";
    el("transit").textContent = transit === null ? "—" : `${display.format(transit)} m`;
    el("canal").textContent = canal === null ? "—" : `${display.format(canal)} m`;
    const mapHidden = Boolean(mapElement.hidden); // boolean | "until-found" in the DOM types
    modes[MapMode.Draw].disabled = mapHidden;
    modes[MapMode.Edit].disabled = mapHidden || !plot;
    modes[MapMode.Road].disabled = mapHidden || !valid;
    clear.disabled = mapHidden || !plot;

    const buildingType = parseChoice({ path: "#building", value: el<HTMLSelectElement>("building").value, values: enumValues(BuildingType) });
    const roadId = selectedRoad ? String(selectedRoad.getId()) : null;
    let sdk: PlotInput["sdk"] = null;
    if (scoped) {
      // Capture this draw/edit so a later design request cannot evaluate a different plot.
      const polygon = plot.clone();
      const roadOverrides = roadId ? { [roadId]: hasOverride ? { row: manual } : { include: true } } : {};
      sdk = {
        preview: adapter.derive({ polygon, buildingType, overrides: { roads: roadOverrides } }),
        async evaluate({ design, overrides }) {
          const roads = { ...roadOverrides, ...overrides?.roads };
          if (roadId) roads[roadId] = { ...roadOverrides[roadId], ...overrides?.roads?.[roadId] };
          const built = adapter.build({ polygon, buildingType, design, overrides: { ...overrides, roads } });
          const evaluation = (await loadRules()).evaluate(built.input);
          return { ...built, evaluation };
        },
      };
    }
    payload = valid
      ? {
          plan_revision: context.planRevision,
          zone_code: scoped ? context.zoneCode : null,
          building_type: buildingType,
          bonus_flags: [...bonusInputs]
            .filter((i) => i.checked)
            .map((i) => parseChoice({ path: "#far-bonuses", value: i.value, values: enumValues(FarBonus) })),
          plot_utm: plot.getCoordinates()[0] as EN[],
          plot_area_m2: plot.getArea(),
          facing_road_id: roadId,
          road_row_m: row,
          road_row_source: row === null ? null : hasOverride ? RowSource.Manual : RowSource.SurveyGeometry,
          road_reference: selectedRoad && row !== null ? roadReference({ road: selectedRoad, plot, width: row }) : null,
          transit_dist_m: transit,
          canal_dist_m: canal,
          sdk,
        }
      : null;
    mapElement.dispatchEvent(new CustomEvent<PlotInput | null>("plot-input", { detail: payload }));
  }

  setMode();
  modes[MapMode.Draw].disabled = false;
  skylineButton.disabled = false;
  for (const name of enumValues(MapMode)) modes[name].onclick = () => setMode(name);
  plotStore.on("addfeature", (e) => {
    for (const old of plotStore.getFeatures()) if (old !== e.feature) plotStore.removeFeature(old);
    selectedRoad = undefined;
    override.value = "";
    setMode(MapMode.Edit);
    update();
  });
  modify.on("modifyend", () => {
    selectedRoad = undefined;
    override.value = "";
    roadLayer.changed();
    update();
  });
  map.on("singleclick", (e) => {
    if (!mode && overlays.landmarks.getVisible()) {
      const name = map.forEachFeatureAtPixel(e.pixel, (f) => f.get("landmark") as string, { layerFilter: (layer) => layer === overlays.landmarks });
      const footprint = overlays.anchors.landmarks.find((landmark) => landmark.geometry.intersectsCoordinate(e.coordinate));
      if (name || footprint) inspectLandmark(name ?? footprint!.text);
      return;
    }
    if (mode !== MapMode.Road) return;
    const click = point(e.coordinate);
    const road = roads.getClosestFeatureToCoordinate(click);
    const at = road?.getGeometry()?.getClosestPoint(click);
    if (!road || !at || Math.hypot(point(at)[0] - click[0], point(at)[1] - click[1]) > 9 * view.getResolution()!) {
      hint.textContent = "No road at that point. Zoom in and click a centreline.";
      return;
    }
    selectedRoad = road;
    override.value = "";
    roadLayer.changed();
    hint.textContent = "Road selected. Confirm the width against your survey.";
    update();
  });
  clear.onclick = () => {
    plotStore.clear();
    selectedRoad = undefined;
    override.value = "";
    setMode();
    update();
  };
  override.oninput = update;
  el("building").onchange = update;
  bonusInputs.forEach((i) => (i.onchange = update));
  mapElement.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setMode();
  });

  let skyline: ReturnType<typeof import("./skyline").mountSkyline> | undefined;
  for (const [id, layer, key] of [
    ["layer-landmarks", overlays[Overlay.Landmarks]],
    ["layer-mrt", overlays[Overlay.Mrt], "mrt-key"],
    ["layer-radius", overlays[Overlay.Radius], "radius-key"],
  ] as const) {
    const toggle = el<HTMLInputElement>(id);
    const setVisibility = () => {
      layer.setVisible(toggle.checked);
      if (key) el(key).hidden = !toggle.checked;
      skyline?.renderOverlays();
    };
    toggle.onchange = setVisibility;
    setVisibility();
  }
  layerMenu.hidden = false;

  const getScale = () => Number(scale.value);
  function syncScale(resolution: number, requested = getScale()) {
    if (requested) scale.value = Math.abs(resolution - requested) > 1e-4 ? "" : String(requested);
  }
  function setMapScale(resolution: number) {
    if (!resolution) return;
    view.setResolution(resolution);
    syncScale(view.getResolution()!, resolution);
  }
  scale.disabled = false;
  scale.onchange = () => {
    if (mapElement.hidden) skyline?.setScale();
    else setMapScale(getScale());
  };
  view.on("change:resolution", () => {
    if (!mapElement.hidden) syncScale(view.getResolution()!);
  });
  function updateShadowTime() {
    if (!skyline) return;
    const minutes = shadowTime.valueAsNumber;
    const clock = `${twoDigits(Math.floor(minutes / 60))}:${twoDigits(minutes % 60)}`;
    const daylight = skyline.setShadowTime({ minutes });
    shadowClock.textContent = clock + (daylight ? "" : " · No sun");
    shadowTime.setAttribute("aria-valuetext", `${clock} Bangkok time${daylight ? "" : ", sun below horizon"}`);
  }
  shadowTime.oninput = updateShadowTime;
  let generation = 0;
  mapButton.onclick = () => {
    if (!mapElement.hidden) return;
    generation++;
    skyline?.dispose();
    skyline = undefined;
    const resolution = getScale();
    skylineElement.hidden = skylineTools.hidden = shadowControl.hidden = skylineStatus.hidden = true;
    mapElement.hidden = el("map-key").hidden = false;
    mapButton.setAttribute("aria-pressed", "true");
    skylineButton.setAttribute("aria-pressed", "false");
    map.setTarget(mapElement);
    map.updateSize();
    setMapScale(resolution);
    scaleLabel.textContent = "Zoom scale";
    scale.disabled = false;
    hint.textContent = "Choose a map tool to continue.";
    update();
  };
  skylineButton.onclick = async () => {
    if (skylineButton.getAttribute("aria-pressed") === "true") return;
    const request = ++generation;
    map.setTarget(undefined);
    mapElement.hidden = el("map-key").hidden = true;
    skylineElement.hidden = skylineTools.hidden = skylineStatus.hidden = false;
    skylineStatus.textContent = "Loading skyline…";
    mapButton.setAttribute("aria-pressed", "false");
    skylineButton.setAttribute("aria-pressed", "true");
    scaleLabel.textContent = "Scale at orbit focus";
    scale.disabled = true;
    hint.textContent = "Switch to the 2D map to edit your plot or pick a road.";
    update();
    try {
      const [module, result] = await Promise.all([import("./skyline"), fetch(new URL("3d/manifest.json", assetURL))]);
      if (!result.ok) throw new Error("Skyline assets are missing. Run the offline chunk build.");
      const manifest = parseManifest({ json: await result.json() });
      if (request !== generation) return;
      skyline = module.mountSkyline({
        target: skylineElement,
        status: skylineStatus,
        shadowControl,
        manifest,
        assets: assetURL,
        center: point(view.getCenter() ?? context.anchors[0].en),
        plot: payload?.plot_utm,
        zone: (zoneGeometry instanceof Polygon ? [zoneGeometry.getCoordinates()] : zoneGeometry.getCoordinates()) as EN[][][],
        anchors: overlays.anchors,
        layerVisible: (key) => overlays[key].getVisible(),
        inspectLandmark,
        getScale,
        syncScale,
      });
      shadowControl.hidden = false;
      updateShadowTime();
      scale.disabled = false;
    } catch (error) {
      if (request === generation) skylineStatus.textContent = error instanceof Error ? error.message : String(error);
    }
  };
}

start().catch((error) => {
  hint.textContent = `Map unavailable: ${error instanceof Error ? error.message : String(error)}`;
});
