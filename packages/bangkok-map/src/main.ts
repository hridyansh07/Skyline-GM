import "ol/ol.css";
import "./style.css";
import { sha256Hex, type RuleEngine } from "@gm-bangkok/sdk";
import Feature from "ol/Feature.js";
import Map from "ol/Map.js";
import View from "ol/View.js";
import { defaults as controls, ScaleLine } from "ol/control.js";
import { defaults as interactions } from "ol/interaction/defaults.js";
import { platformModifierKeyOnly } from "ol/events/condition.js";
import { extend } from "ol/extent.js";
import LineString from "ol/geom/LineString.js";
import Polygon from "ol/geom/Polygon.js";
import type MultiPolygon from "ol/geom/MultiPolygon.js";
import type Point from "ol/geom/Point.js";
import Draw from "ol/interaction/Draw.js";
import Modify from "ol/interaction/Modify.js";
import Snap from "ol/interaction/Snap.js";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import { transform } from "ol/proj.js";
import { Circle, Fill, Stroke, Style } from "ol/style.js";
import { CRS, point, projection, readContext, type EN } from "./context";
import { BuildingType, CanalUse, FarBonus, FeatureKind, HeightSource, LandmarkStatus, MapMode, Overlay, RowSource, Season, enumValues } from "./enums";
import { landmarkIcons } from "./icons";
import type { LandmarkAnchor } from "./layers";
import { lifeConfirmedRow, reconcileLife, reconciles, type ReconciledRow } from "./verified";
import lifeMap from "../fixtures/life-rama4-asoke-map.json";
import { planeLimit } from "./plane";
import { colors } from "./palette";
import { compass, drawSunChart, seasonLabels, seasons } from "./sun";
import { mapOverlays } from "./layers";
import { inZone, isValid, roadReference, waterDistance, type PlotDefinition, type PlotInput } from "./plot";
import { PlotBarriers, PlotBarrierError } from "./plot-barriers";
import { gridMinResolution, gridPrecisionM, gridStep, PlotGrid } from "./plot-grid";
import { FootprintChain } from "./plot-selection";
import { PlotSdkAdapter } from "./plot-sdk";
import { mountPlotRules, roadLabel, roadText } from "./plot-rules";
import { loadRules } from "./rules";
import { parseChoice, parseContext, parseManifest, ValidationError } from "./validate";
import bundle from "virtual:rule-bundle";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mapElement = el("map");
const skylineElement = el("skyline");
const skylineStatus = el("skyline-status");
const skylineTools = el("skyline-tools");
const shadowControl = el("shadow-control");
const shadowTime = el<HTMLInputElement>("shadow-time");
const shadowClock = el("shadow-clock");
const shadowPlay = el<HTMLButtonElement>("shadow-play");
const sunChart = document.getElementById("sun-chart") as unknown as SVGSVGElement;
const seasonToggles: { [D in Season]: HTMLInputElement } = {
  [Season.Summer]: el<HTMLInputElement>("shadow-summer"),
  [Season.Winter]: el<HTMLInputElement>("shadow-winter"),
};
const seasonReadouts: { [D in Season]: HTMLElement } = {
  [Season.Summer]: el("sun-summer"),
  [Season.Winter]: el("sun-winter"),
};
const hint = el("hint");
const clear = el<HTMLButtonElement>("clear");
const undo = el<HTMLButtonElement>("undo-plot");
const gridSpacing = el("grid-spacing");
const override = el<HTMLInputElement>("row-override");
const modes: { [M in MapMode]: HTMLButtonElement } = {
  [MapMode.Chain]: el<HTMLButtonElement>("chain"),
  [MapMode.Grid]: el<HTMLButtonElement>("grid"),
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
  zone: new Style({ fill: new Fill({ color: colors.zoneWash }), stroke: new Stroke({ color: colors.zone, width: 2, lineDash: [10, 5] }) }),
  road_surface: paint(colors.roadSurface, colors.roadEdge, 0.8),
  building: paint(colors.building, colors.buildingEdge, 0.7),
  water: paint(colors.water, colors.waterEdge, 1),
  selected: paint(colors.plotFill, colors.plot, 3),
  invalid: paint(colors.invalidFill, colors.invalid, 3),
  rejected: new Style({
    fill: new Fill({ color: colors.invalidFill }),
    stroke: new Stroke({ color: colors.invalid, width: 2.5, lineDash: [6, 4] }),
    image: new Circle({ radius: 5, fill: new Fill({ color: colors.invalid }), stroke: new Stroke({ color: "white", width: 1.5 }) }),
  }),
  road: paint("transparent", colors.roadPick, 1),
  facing: paint("transparent", colors.frontage, 5),
};

async function start() {
  const contextURL = new URL("2d/zone-context.geojson", assetURL);
  contextURL.searchParams.set("sha256", bundle.contextSha256);
  const response = await fetch(contextURL);
  if (!response.ok) throw new Error(`Could not load 2d/zone-context.geojson (HTTP ${response.status}).`);
  const bytes = await response.arrayBuffer();
  const text = new TextDecoder().decode(bytes);
  const sha256 = globalThis.crypto?.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => ("0" + b.toString(16)).slice(-2)).join("")
    : sha256Hex(text);
  if (sha256 !== bundle.contextSha256) throw new Error("2d/zone-context.geojson does not match the committed snapshot's SHA-256.");
  const context = parseContext({ json: JSON.parse(text) });
  const features = readContext(context);
  const adapter = new PlotSdkAdapter({ context, features, snapshotSha256: sha256 });
  const evaluate = async (input: Parameters<RuleEngine["evaluate"]>[0]) => (await loadRules()).evaluate(input);
  const rulePanel = mountPlotRules({ map: mapElement, panel: el("plot-rules") });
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
    const verified = landmark.status === LandmarkStatus.Verified;
    el("landmark-lock").dataset.status = landmark.status;
    el("landmark-lock").querySelector(".lock-icon")!.innerHTML = landmarkIcons[landmark.status];
    el("landmark-lock-text").textContent = verified ? "Verified · locked reference" : "Locked reference";
    el("landmark-lock").title =
      `Read-only. Height and outline come from the committed map snapshot (sha256 ${bundle.contextSha256.slice(0, 12)}…) and cannot be edited here.`;
    el("landmark-verified").hidden = !verified;
    if (verified) showVerified(landmark);
    study.hidden = true;
    landmarkDetails.hidden = false;
    landmarkTitle.focus();
  }
  // The verified card replays the approved design once, then animates its figures in each time it opens.
  let reconciled: ReturnType<typeof reconcileLife> | undefined;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const digits = (row: ReconciledRow) => Math.min(3, Math.max(0, Math.ceil(-Math.log10(2 * row.tolerance))));
  const figure = (value: number, row: ReconciledRow) =>
    new Intl.NumberFormat("en", { minimumFractionDigits: digits(row), maximumFractionDigits: digits(row) }).format(value);
  function countUp(cell: HTMLElement, row: ReconciledRow, delay: number) {
    cell.textContent = figure(reducedMotion.matches ? row.computed : 0, row);
    if (reducedMotion.matches) return;
    let start: number | undefined;
    const frame = (time: number) => {
      start ??= time + delay;
      const t = Math.min(1, Math.max(0, (time - start) / 700));
      cell.textContent = figure(row.computed * (1 - (1 - t) ** 3), row);
      if (t < 1 && cell.isConnected) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  function showVerified(landmark: LandmarkAnchor) {
    const card = el("landmark-verified");
    const summary = el("verified-summary");
    card.dataset.state = "pending";
    el("verified-model").textContent = "";
    el("reconcile-rows").replaceChildren();
    card.querySelector(".verified-seal")!.innerHTML = landmarkIcons[LandmarkStatus.Verified];
    summary.textContent = "Replaying the approved design through the rule engine…";
    reconciled ??= reconcileLife();
    reconciled.then(
      ({ rows, bundle: info, approvedHeight }) => {
        if (card.hidden || landmarkTitle.textContent !== landmark.text) return;
        const matched = rows.filter(reconciles).length;
        card.dataset.state = matched === rows.length ? "verified" : "mismatch";
        summary.textContent =
          matched === rows.length
            ? `All ${rows.length} figures from the approved EIA match what our rule engine computes for the same design.`
            : `${matched} of ${rows.length} EIA figures match the rule engine. Check the rows marked ✕.`;
        el("reconcile-rows").replaceChildren(
          ...rows.map((row, i) => {
            const tr = document.createElement("tr");
            tr.style.animationDelay = `${120 + i * 90}ms`;
            const name = document.createElement("th");
            name.scope = "row";
            name.innerHTML = `<span></span><small></small>`;
            name.firstElementChild!.textContent = row.label;
            name.lastElementChild!.textContent = `${row.unit} · ${row.rule}${row.page === null ? "" : ` · p.${row.page}`}`;
            const published = document.createElement("td");
            published.textContent = figure(row.published, row);
            const computed = document.createElement("td");
            computed.className = reconciles(row) ? "match" : "differs";
            const value = document.createElement("span");
            const mark = document.createElement("b");
            mark.textContent = reconciles(row) ? "✓" : "✕";
            mark.title = reconciles(row)
              ? `Within the EIA's precision (±${row.tolerance})`
              : `Differs by ${measurement.format(row.computed - row.published)} ${row.unit}`;
            computed.append(value, mark);
            countUp(value, row, 120 + i * 90);
            tr.append(name, published, computed);
            return tr;
          }),
        );
        el("verified-model").textContent =
          `Model check: the skyline draws this tower at ${measurement.format(landmark.height)} m; the approved helideck is at +${measurement.format(approvedHeight)} m ` +
          `(${display.format((Math.abs(approvedHeight - landmark.height) / approvedHeight) * 100)}% apart).`;
        el("verified-bundle").textContent = `Rules ${info.id}@${info.version}, sha256 ${info.sha256.slice(0, 12)}….`;
      },
      (error: unknown) => {
        card.dataset.state = "error";
        summary.textContent = `The rule engine could not replay this design: ${error instanceof Error ? error.message : String(error)}`;
      },
    );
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
  const frontage = new VectorSource<Feature<LineString>>({ wrapX: false });
  const rejected = new Feature<Polygon | LineString | Point>();
  const blockedCentreline = new Feature<LineString>();
  blockedCentreline.setStyle(paint("transparent", colors.invalid, 3));
  const barriers = new PlotBarriers({
    source: new VectorSource({ features: [...roads.getFeatures(), ...surfaces.getFeatures(), ...water.getFeatures(), ...stations.getFeatures()] }),
  });
  const grid = new PlotGrid({ barriers });
  const chain = new FootprintChain({ roads, barriers });
  let definition: PlotDefinition | undefined;
  let selectedRoad: Feature | undefined;
  let mode: MapMode | undefined;
  let payload: PlotInput | null = null;
  const plotLayer = new VectorLayer({ source: plotStore, style: (f) => (f.get("invalid") ? palette.invalid : palette.selected) });
  const roadLayer = new VectorLayer({ source: roads, style: (f) => (f === selectedRoad ? palette.facing : mode === MapMode.Road ? palette.road : undefined) });
  const coverage = extend(extend(buildings.getExtent()!, surfaces.getExtent()!), water.getExtent()!);
  const mapMaxResolution = 18;
  const normalMaxZoom = Math.log2(mapMaxResolution / 0.08);
  const view = new View({
    projection: projection(),
    center: context.anchors[0].en,
    resolution: 2,
    maxZoom: normalMaxZoom,
    maxResolution: mapMaxResolution,
    extent: coverage,
    smoothExtentConstraint: false,
    smoothResolutionConstraint: false,
    enableRotation: false,
  });
  const map = new Map({
    target: mapElement,
    view,
    controls: controls({ rotate: false, attribution: false }).extend([new ScaleLine({ target: el("map-scale-bar") })]),
    // The map pane has a tabindex for keyboard use, which makes OpenLayers' own defaults ignore
    // wheel zoom and drag until the map has focus. The map fills the pane, so react without it.
    interactions: interactions({ onFocusOnly: false }),
    layers: [
      new VectorLayer({ source: zone, style: palette.zone }),
      new VectorLayer({ source: water, style: palette.water }),
      new VectorLayer({ source: surfaces, style: palette.road_surface }),
      new VectorLayer({ source: buildings, style: palette.building }),
      overlays.radius,
      roadLayer,
      grid.dots,
      new VectorLayer({ source: new VectorSource({ features: [rejected, blockedCentreline], wrapX: false }), style: palette.rejected }),
      plotLayer,
      new VectorLayer({ source: frontage, style: palette.facing }),
      grid.sketch,
      overlays.roadNames,
      overlays.landmarks,
      overlays.mrt,
    ],
  });
  const zoneGeometry = zone.getFeatures()[0]?.getGeometry() as Polygon | MultiPolygon | undefined;
  if (!zoneGeometry) throw new Error("The enacted zone has no geometry.");
  const zoneRings = (zoneGeometry instanceof Polygon ? [zoneGeometry.getCoordinates()] : zoneGeometry.getCoordinates()) as EN[][][];
  // The map starts hidden behind the skyline, so fit to the pane's size rather than the map's.
  const pane = mapElement.parentElement!;
  view.fit(zoneGeometry, { size: [pane.clientWidth, pane.clientHeight], padding: [85, 65, 65, 65] });
  const trace = new VectorSource({ features: [...buildings.getFeatures(), ...surfaces.getFeatures()], wrapX: false });
  const draw = new Draw({ source: plotStore, type: "Polygon", stopClick: true, trace: platformModifierKeyOnly, traceSource: trace });
  const modify = new Modify({ source: plotStore });
  map.addInteraction(draw);
  map.addInteraction(modify);
  // OpenLayers handles interactions in reverse insertion order. Snap must receive the pointer first.
  const snap = new Snap({ source: trace, pixelTolerance: 9, edge: true, vertex: true });
  map.addInteraction(snap);

  function say(text: string, error = false) {
    hint.toggleAttribute("data-error", error);
    hint.textContent = text;
  }

  function syncTools() {
    const mapHidden = Boolean(mapElement.hidden);
    const plot = plotStore.getFeatures()[0]?.getGeometry();
    const drafting = mode === MapMode.Grid && grid.size > 0;
    // The three ways to define a plot stay available in 3D; choosing one opens the 2D map.
    modes[MapMode.Chain].disabled = modes[MapMode.Grid].disabled = modes[MapMode.Draw].disabled = false;
    modes[MapMode.Edit].disabled = mapHidden || !plot || !!definition;
    modes[MapMode.Road].disabled = mapHidden || !plot || !!definition || !isValid(plot);
    clear.disabled = mapHidden || (!plot && !drafting);
    undo.hidden = mapHidden || (mode !== MapMode.Chain && mode !== MapMode.Grid);
    undo.disabled = !(drafting || (mode === MapMode.Chain && chain.current));
    gridSpacing.hidden = mapHidden || mode !== MapMode.Grid;
    if (!gridSpacing.hidden) {
      const step = gridStep({ resolution: view.getResolution()! });
      gridSpacing.textContent = `${step} m between dots${grid.size ? ` · ${grid.size} ${grid.size === 1 ? "vertex" : "vertices"}` : ""} · Zoom in for finer spacing (down to 1 mm).`;
    }
  }

  function clearRejection() {
    rejected.setGeometry(undefined);
    blockedCentreline.setGeometry(undefined);
  }

  function syncPlotFields() {
    el("legacy-plot-fields").hidden = !!definition || mode === MapMode.Chain || mode === MapMode.Grid;
  }

  function setMode(next?: typeof mode) {
    if (mode === MapMode.Grid && next !== mode) {
      grid.reset();
      view.setMaxZoom(normalMaxZoom);
    } else if (mode !== MapMode.Grid && next === MapMode.Grid) {
      view.setMaxZoom(Math.ceil(Math.log2(mapMaxResolution / gridMinResolution)));
    }
    mode = next;
    clearRejection();
    draw.setActive(mode === MapMode.Draw);
    modify.setActive(mode === MapMode.Edit);
    snap.setActive(mode === MapMode.Draw || mode === MapMode.Edit);
    grid.dots.setVisible(mode === MapMode.Grid);
    grid.sketch.setVisible(mode === MapMode.Grid);
    roadLayer.changed();
    for (const name of enumValues(MapMode)) modes[name].setAttribute("aria-pressed", String(mode === name));
    syncPlotFields();
    say(
      mode === MapMode.Draw
        ? "Click vertices; click the first point to close. Ctrl/⌘-click to trace an outline."
        : mode === MapMode.Edit
          ? "Drag an edge or vertex to edit. Alt-click a vertex to remove it."
          : mode === MapMode.Road
            ? "Click the road centreline your plot faces."
            : mode === MapMode.Chain
              ? "Click building footprints to join them across open space. The map has no legal parcel boundaries."
              : mode === MapMode.Grid
                ? "Click dots in order, then click the first dot to close. Keep the plot clear of mapped roads and waterways."
                : "Choose a map tool to define a plot.",
    );
    syncTools();
  }

  function update() {
    const plotFeature = plotStore.getFeatures()[0];
    const plot = plotFeature?.getGeometry();
    const valid = !!plot && plot.getArea() >= 1 && (!!definition || isValid(plot));
    plotFeature?.set("invalid", !valid);
    const scoped = valid && inZone({ plot, zone: zoneGeometry! });
    const measured = selectedRoad?.get("width_m") as number | null | undefined;
    const manual = override.valueAsNumber;
    const hasOverride = override.validity.valid && Number.isFinite(manual) && manual >= 1 && manual <= 100;
    const badOverride = (override.value !== "" || override.validity.badInput) && !hasOverride;
    const row = hasOverride ? manual : override.value || override.validity.badInput ? null : (measured ?? null);
    const roadName = selectedRoad?.get("name")?.trim();
    el("road-name").textContent = selectedRoad ? roadName || "Unnamed road " : "None selected";
    if (selectedRoad && !roadName) el("road-name").append(Object.assign(document.createElement("small"), { textContent: String(selectedRoad.getId()) }));
    override.disabled = !selectedRoad;
    override.placeholder = measured == null ? (selectedRoad ? "Enter surveyed width" : "Choose a road first") : String(measured);
    el("row-source").toggleAttribute("data-error", badOverride);
    el("row-source").textContent = badOverride
      ? "Enter a ROW between 1 and 100 m. The override was not applied."
      : row == null
        ? selectedRoad
          ? "No reliable measured width. Enter a surveyed ROW."
          : "ROW is the full width between road boundaries."
        : `${display.format(row)} m · ${hasOverride ? "manual override" : "survey estimate"}`;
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
    el("area").textContent = valid ? `${display.format(plot.getArea())} m²` : plot ? (plot.getArea() < 1 ? "Invalid plot (under 1 m²)" : "Invalid plot") : "—";
    el("zone").textContent = scoped ? context.zoneCode : valid ? "Outside / crosses boundary" : "—";
    el("transit").textContent = transit === null ? "—" : `${display.format(transit)} m`;
    el("canal").textContent = canal === null ? "—" : `${display.format(canal)} m`;
    syncTools();

    const buildingType = definition
      ? null
      : parseChoice({ path: "#building", value: el<HTMLSelectElement>("building").value, values: enumValues(BuildingType) });
    const roadId = selectedRoad ? String(selectedRoad.getId()) : null;
    let sdk: PlotInput["sdk"] = null;
    if (scoped) {
      // Capture the plot so a later design request cannot evaluate a different outline.
      sdk = adapter.prepare({
        polygon: plot.clone(),
        definition,
        buildingType: buildingType ?? BuildingType.Condo,
        overrides: roadId ? { roads: { [roadId]: hasOverride ? { row: manual } : { include: true } } } : undefined,
        evaluate,
      });
    }
    payload = valid
      ? {
          plan_revision: context.planRevision,
          zone_code: scoped ? context.zoneCode : null,
          building_type: buildingType,
          bonus_flags: definition
            ? []
            : [...bonusInputs].filter((i) => i.checked).map((i) => parseChoice({ path: "#far-bonuses", value: i.value, values: enumValues(FarBonus) })),
          plot_utm: plot.getCoordinates()[0] as EN[],
          plot_area_m2: plot.getArea(),
          facing_road_id: roadId,
          road_row_m: row,
          road_row_source: row === null ? null : hasOverride ? RowSource.Manual : RowSource.SurveyGeometry,
          road_reference: selectedRoad && row !== null ? roadReference({ road: selectedRoad, plot, width: row }) : null,
          transit_dist_m: transit,
          canal_dist_m: canal,
          ...(definition && { definition: structuredClone(definition) }),
          sdk,
        }
      : null;
    mapElement.dispatchEvent(new CustomEvent<PlotInput | null>("plot-input", { detail: payload }));
  }

  function describePlot() {
    el("definition-details").hidden = !definition;
    syncPlotFields();
    el("adjacent-roads").hidden = definition?.method !== MapMode.Chain;
    frontage.clear();
    if (definition?.method === MapMode.Chain) {
      const { footprintIds, roads, cornerPairs } = definition;
      el("definition-summary").textContent = `${footprintIds.length} ${footprintIds.length === 1 ? "footprint" : "footprints"} selected`;
      el("adjacent-road-count").textContent = roads.length ? `Adjacent roads · ${roads.length}` : "No mapped frontage found";
      const items = roads.map(({ name, frontageM, nearEdges }) => {
        const item = document.createElement("li");
        item.append(roadLabel(name), ` · ${measurement.format(frontageM)} m frontage`);
        frontage.addFeatures(nearEdges.map((line) => new Feature(new LineString(line))));
        return item;
      });
      el("adjacent-road-list").replaceChildren(...items);
      const names = new globalThis.Map(roads.map(({ id, name }) => [id, name]));
      el("corner-roads").textContent = cornerPairs.length
        ? `Corner: ${cornerPairs.map(([a, b]) => `${roadText(names.get(a)!)} + ${roadText(names.get(b)!)}`).join("; ")}`
        : "";
    } else if (definition?.method === MapMode.Grid) {
      el("definition-summary").textContent = "Dot-grid plot";
    }
  }

  function replacePlot({ polygon, source }: { polygon?: Polygon; source?: PlotDefinition }) {
    definition = source;
    selectedRoad = undefined;
    override.value = "";
    roadLayer.changed();
    plotStore.clear();
    if (polygon) plotStore.addFeature(new Feature(polygon));
    describePlot();
    update();
  }

  setMode();
  skylineButton.disabled = false;
  for (const name of enumValues(MapMode))
    modes[name].onclick = () => {
      if (mapElement.hidden) showMap();
      setMode(name);
    };
  draw.on("drawend", () => {
    chain.clear();
    definition = undefined;
    describePlot();
  });
  plotStore.on("addfeature", (e) => {
    if (definition) return;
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
  map.on("pointermove", (e) => {
    if (mode === MapMode.Grid && !e.dragging) grid.preview({ coordinate: point(e.coordinate), resolution: view.getResolution()! });
  });
  mapElement.addEventListener("pointerleave", () => {
    if (mode === MapMode.Grid) grid.clearPreview();
  });
  // A rapid second click is another vertex/footprint in these tools, not a zoom.
  map.on("dblclick", () => mode !== MapMode.Chain && mode !== MapMode.Grid);
  map.on("click", (e) => {
    if (mode === MapMode.Chain || mode === MapMode.Grid) {
      clearRejection();
      try {
        const coordinate = point(e.coordinate);
        if (mode === MapMode.Chain) {
          const area = (f: Feature) => (f.getGeometry() as Polygon).getArea();
          const footprint = buildings
            .getFeaturesAtCoordinate(coordinate)
            .sort((a, b) => area(a) - area(b) || String(a.getId()).localeCompare(String(b.getId())))[0];
          if (!footprint) {
            say("No footprint here. Click inside a grey building outline.", true);
            return;
          }
          const previous = chain.current;
          const selection = chain.add({ feature: footprint });
          if (selection !== previous) replacePlot({ polygon: selection.polygon, source: selection.definition });
          say(
            selection === previous
              ? "That footprint is already selected. Choose another footprint or undo the last addition."
              : "Click another footprint to extend the outline, or undo the last addition.",
          );
        } else {
          const polygon = grid.add({ coordinate, resolution: view.getResolution()! });
          if (polygon) {
            chain.clear();
            replacePlot({ polygon, source: { method: MapMode.Grid, precisionM: gridPrecisionM } });
            say("Plot closed. Start another outline or clear this plot.");
          } else {
            say("Click the next dot, or click the first dot to close.");
            syncTools();
          }
        }
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        if (error instanceof PlotBarrierError) {
          rejected.setGeometry(error.geometry);
          blockedCentreline.setGeometry(error.centreline);
          if (mode === MapMode.Grid) grid.clearPreview();
        }
        say(error.issues[0]!.message, true);
      }
    }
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
    hint.textContent = "Road selected. Confirm the width against your survey, then open 3D to see its 2:1 height plane.";
    update();
  });
  clear.onclick = () => {
    chain.clear();
    grid.reset();
    replacePlot({});
    setMode(mode === MapMode.Grid || mode === MapMode.Chain ? mode : undefined);
  };
  undo.onclick = () => {
    if (mode === MapMode.Grid) grid.undo();
    else if (mode === MapMode.Chain) {
      const selection = chain.undo();
      replacePlot({ polygon: selection?.polygon, source: selection?.definition });
    }
    setMode(mode);
  };
  override.oninput = update;
  // The building-type models: three buttons and a lazily loaded 3D preview, kept in step with the select.
  const buildingSelect = el<HTMLSelectElement>("building");
  const typeButtons = [...document.querySelectorAll<HTMLButtonElement>("#massing-preview button")];
  let preview: { select(type: BuildingType): void } | undefined;
  function chooseType(type: BuildingType) {
    if (buildingSelect.value !== type) {
      buildingSelect.value = type;
      update();
    }
    for (const button of typeButtons) button.setAttribute("aria-pressed", String(button.dataset.type === type));
    preview?.select(type);
  }
  const selectedType = () => parseChoice({ path: "#building", value: buildingSelect.value, values: enumValues(BuildingType) });
  buildingSelect.onchange = () => chooseType(selectedType());
  for (const button of typeButtons)
    button.onclick = () => chooseType(parseChoice({ path: "#massing-preview", value: button.dataset.type ?? "", values: enumValues(BuildingType) }));
  void import("./massing-preview").then(({ mountMassingPreview }) => {
    preview = mountMassingPreview({ target: el("massing-preview"), selected: selectedType(), onSelect: chooseType });
  });
  bonusInputs.forEach((i) => (i.onchange = update));
  mapElement.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setMode();
  });

  let skyline: ReturnType<typeof import("./skyline").mountSkyline> | undefined;
  for (const [id, layer, key] of [
    ["layer-landmarks", overlays[Overlay.Landmarks], "landmark-key"],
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
    if (mode === MapMode.Grid) syncTools();
  });
  const [longitude, latitude] = point(transform(context.anchors[0].en, CRS, "EPSG:4326"));
  // `minutes` may be fractional while the day plays; the slider keeps its 5-minute steps.
  function updateShadowTime(minutes = shadowTime.valueAsNumber) {
    if (!skyline) return;
    const whole = Math.floor(minutes);
    const clock = `${twoDigits(Math.floor(whole / 60))}:${twoDigits(whole % 60)}`;
    const positions = skyline.setShadowTime({ minutes });
    const spoken: string[] = [];
    for (const season of seasons) {
      const at = positions.get(season)!;
      const text = at.altitude > 0 ? `${Math.round(at.altitude)}° ${compass(at.azimuth)}` : "Sun down";
      seasonReadouts[season].textContent = text;
      spoken.push(
        `${seasonLabels[season]}: ${at.altitude > 0 ? `sun ${Math.round(at.altitude)} degrees high in the ${compass(at.azimuth)}` : "sun below horizon"}`,
      );
    }
    shadowClock.textContent = clock;
    shadowTime.setAttribute("aria-valuetext", `${clock} Bangkok time. ${spoken.join(". ")}`);
    drawSunChart({ svg: sunChart, latitude, longitude, minutes, visible: (season) => seasonToggles[season].checked });
  }
  shadowTime.oninput = () => {
    stopPlaying();
    updateShadowTime();
  };
  for (const season of seasons)
    seasonToggles[season].onchange = () => {
      skyline?.setSeason({ season, visible: seasonToggles[season].checked });
      updateShadowTime(playing ? playMinutes : undefined);
    };
  // Plays one day, 06:00 to 19:00, in about 13 seconds, then stops at sunset.
  let playing: number | undefined;
  let playMinutes = 0;
  let lastFrame: number | undefined;
  function stopPlaying() {
    if (playing !== undefined) cancelAnimationFrame(playing);
    playing = lastFrame = undefined;
    shadowPlay.setAttribute("aria-pressed", "false");
    shadowPlay.setAttribute("aria-label", "Play the day");
  }
  function playFrame(time: number) {
    const min = Number(shadowTime.min),
      max = Number(shadowTime.max);
    playMinutes = Math.max(min, Math.min(max, playMinutes + (lastFrame === undefined ? 0 : Math.min(100, time - lastFrame) * 0.06)));
    lastFrame = time;
    shadowTime.value = String(playMinutes);
    updateShadowTime(playMinutes);
    if (playMinutes >= max) stopPlaying();
    else playing = requestAnimationFrame(playFrame);
  }
  shadowPlay.onclick = () => {
    if (playing !== undefined) return stopPlaying();
    // Play resumes from the slider; at sunset it starts the day again.
    playMinutes = shadowTime.valueAsNumber >= Number(shadowTime.max) ? Number(shadowTime.min) : shadowTime.valueAsNumber;
    shadowPlay.setAttribute("aria-pressed", "true");
    shadowPlay.setAttribute("aria-label", "Pause");
    playing = requestAnimationFrame(playFrame);
  };
  let generation = 0;
  function showMap() {
    if (!mapElement.hidden) return;
    stopPlaying();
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
    setMode(mode);
    update();
  }
  mapButton.onclick = showMap;
  skylineButton.onclick = () => {
    if (skylineButton.getAttribute("aria-pressed") !== "true") void showSkyline();
  };
  async function showSkyline() {
    const request = ++generation;
    setMode();
    map.setTarget(undefined);
    mapElement.hidden = el("map-key").hidden = true;
    skylineElement.hidden = skylineTools.hidden = skylineStatus.hidden = false;
    skylineStatus.textContent = "Loading skyline…";
    mapButton.setAttribute("aria-pressed", "false");
    skylineButton.setAttribute("aria-pressed", "true");
    scaleLabel.textContent = "Scale at orbit focus";
    scale.disabled = true;
    say("Orbit the skyline, or choose a tool to draw a plot on the 2D map.");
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
        zone: zoneRings,
        anchors: overlays.anchors,
        layerVisible: (key) => overlays[key].getVisible(),
        inspectLandmark,
        getScale,
        syncScale,
      });
      for (const season of seasons) skyline.setSeason({ season, visible: seasonToggles[season].checked });
      // A drawn plot with a facing road shows the MR 55 cl.44 plane that road sets.
      const reference = payload?.road_reference;
      if (payload && reference && payload.road_row_m !== null && selectedRoad) {
        const name = selectedRoad.get("name")?.trim() || `unnamed road ${selectedRoad.getId()}`;
        skyline.showPlane({
          ring: payload.plot_utm,
          near: reference.near,
          opposite: reference.opposite,
          caption: `2:1 from the far side of ${name} (${display.format(payload.road_row_m)} m ROW)`,
        });
      }
      shadowControl.hidden = false;
      updateShadowTime();
      scale.disabled = false;
    } catch (error) {
      if (request === generation) skylineStatus.textContent = error instanceof Error ? error.message : String(error);
    }
  }
  // The verified card's demo: Life's plot proxy under the plane from Rama IV at its confirmed ROW,
  // with the tower's roof measured against the plane at its corner nearest the road.
  el("show-plane").onclick = async () => {
    const road = roads.getFeatureById(lifeMap.rama4Id);
    const ring = lifeMap.plot.map((c) => point(c));
    const reference = road && roadReference({ road, plot: new Polygon([ring]), width: lifeConfirmedRow() });
    const life = overlays.anchors.landmarks.find(({ status }) => status === LandmarkStatus.Verified);
    if (!reference || !life) throw new Error("The Life plot proxy or its Rama IV cross-section is missing from the snapshot.");
    // On a narrow screen the button sits below the map, so bring the 3D view into sight.
    if (window.matchMedia("(max-width: 700px)").matches) skylineElement.parentElement!.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!mapElement.hidden || !skyline) await showSkyline();
    const corners = life.geometry.getCoordinates()[0]!.map((c) => point(c));
    const nearest = corners.reduce((a, b) => (planeLimit({ ...reference, at: b }) < planeLimit({ ...reference, at: a }) ? b : a));
    skyline?.showPlane({
      ring,
      near: reference.near,
      opposite: reference.opposite,
      caption: `2:1 from the far side of Rama IV (${lifeConfirmedRow()} m confirmed ROW)`,
      probe: { en: nearest, height: life.height, name: life.text },
    });
  };
  if (import.meta.env.VITE_MAP_REFERENCE_FIXTURES === "1") {
    const { referenceCases } = await import("./reference-replay");
    rulePanel.unlockReferences({
      cases: referenceCases,
      prepare({ source, buildingType }) {
        setMode();
        chain.clear();
        if ("measurements" in source) {
          replacePlot({});
          return adapter.prepare({ ...source, buildingType, evaluate });
        }
        showMap();
        replacePlot({ polygon: source.polygon });
        // Adding the proxy outline enters Edit mode; a replayed reference is read-only.
        setMode();
        view.fit(source.polygon, { padding: [95, 95, 95, 95], maxZoom: normalMaxZoom });
        return payload?.sdk;
      },
    });
  }
  // The skyline is the opening view.
  await showSkyline();
}

start().catch((error) => {
  const message = `Map unavailable: ${error instanceof Error ? error.message : String(error)}`;
  hint.textContent = message;
  hint.toggleAttribute("data-error", true);
  skylineStatus.hidden = false;
  skylineStatus.toggleAttribute("data-error", true);
  skylineStatus.textContent = message;
});
