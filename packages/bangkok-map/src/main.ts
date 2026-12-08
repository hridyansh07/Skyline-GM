import 'ol/ol.css';
import './style.css';
import Feature from 'ol/Feature.js';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import { defaults as controls, ScaleLine } from 'ol/control.js';
import { platformModifierKeyOnly } from 'ol/events/condition.js';
import Polygon from 'ol/geom/Polygon.js';
import type MultiPolygon from 'ol/geom/MultiPolygon.js';
import type Point from 'ol/geom/Point.js';
import Draw from 'ol/interaction/Draw.js';
import Modify from 'ol/interaction/Modify.js';
import Snap from 'ol/interaction/Snap.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import { Circle, Fill, Stroke, Style, Text } from 'ol/style.js';
import { projection, readContext, type Context, type EN } from './context';
import { inZone, isValid, roadReference, waterDistance, type PlotInput } from './plot';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mapElement = el('map');
const skylineElement = el('skyline');
const notes = el('skyline-note');
const hint = el('hint');
const clear = el<HTMLButtonElement>('clear');
const override = el<HTMLInputElement>('row-override');
const modes = { draw: el<HTMLButtonElement>('draw'), edit: el<HTMLButtonElement>('edit'), road: el<HTMLButtonElement>('road') };
const mapButton = el<HTMLButtonElement>('view-map');
const skylineButton = el<HTMLButtonElement>('view-skyline');
const assetURL = new URL(`${import.meta.env.BASE_URL}assets/`, document.baseURI);
const display = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
skylineButton.disabled = true;

const paint = (fill: string, stroke?: string, width = 1) => new Style({
  fill: new Fill({ color: fill }), stroke: stroke ? new Stroke({ color: stroke, width }) : undefined,
});
const palette = {
  zone: paint('#f3c99d60', '#bd673d', 2), road_surface: paint('#fffdf5', '#dcd9ca', 0.8),
  building: paint('#babdb0', '#a9ac9d', 0.7), water: paint('#9dbfc5', '#83aab1', 1),
  selected: paint('#0f706d35', '#07615c', 3), invalid: paint('#cc593b38', '#ae3027', 3),
  road: paint('transparent', '#a6ada26b', 1), facing: paint('transparent', '#d85e30', 5),
};
const stationNames: Record<string, string> = { 'station-92': 'Queen Sirikit NCC', 'station-93': 'Khlong Toei' };

async function start() {
  const response = await fetch(new URL('2d/zone-context.geojson', assetURL));
  if (!response.ok) throw new Error('Run the offline context build to generate the map assets.');
  const context: Context = await response.json();
  const features = readContext(context);
  const layerSource = (kind: string) => new VectorSource({ features: features.filter(f => f.get('kind') === kind), wrapX: false });
  const zone = layerSource('zone');
  const roads = layerSource('road');
  const surfaces = layerSource('road_surface');
  const buildings = layerSource('building');
  const water = layerSource('water');
  const stations = layerSource('station');
  const canals = water.getFeatures().filter(f => [8510, 9512, 9513].includes(f.get('water_type')));
  const stationStyle = new globalThis.Map<string, Style>();
  const plotStore = new VectorSource<Feature<Polygon>>({ wrapX: false });
  let selectedRoad: Feature | undefined;
  let mode: keyof typeof modes | undefined;
  let payload: PlotInput | null = null;
  const plotLayer = new VectorLayer({ source: plotStore, style: f => f.get('invalid') ? palette.invalid : palette.selected });
  const roadLayer = new VectorLayer({ source: roads, style: f => f === selectedRoad ? palette.facing :
    (mode === 'road' ? palette.road : undefined) });
  const view = new View({ projection: projection(), center: context.anchors[0].en, resolution: 2, minResolution: 0.08, maxResolution: 18,
    enableRotation: false });
  const map = new Map({
    target: mapElement, view, controls: controls({ rotate: false, attribution: false }).extend([new ScaleLine()]),
    layers: [new VectorLayer({ source: zone, style: palette.zone }),
      new VectorLayer({ source: water, style: palette.water }), new VectorLayer({ source: surfaces, style: palette.road_surface }),
      new VectorLayer({ source: buildings, style: palette.building }), roadLayer,
      new VectorLayer({ source: stations, style: f => {
        const id = String(f.getId());
        if (!stationStyle.has(id)) stationStyle.set(id, new Style({
          image: new Circle({ radius: 5, fill: new Fill({ color: '#185b81' }), stroke: new Stroke({ color: 'white', width: 2 }) }),
          text: new Text({ text: stationNames[id] ?? f.get('name'), offsetY: -14, font: '600 12px system-ui',
            fill: new Fill({ color: '#173947' }), stroke: new Stroke({ color: '#f9f8ee', width: 3 }) }),
        }));
        return stationStyle.get(id);
      }}), plotLayer],
  });
  const zoneGeometry = zone.getFeatures()[0]?.getGeometry() as Polygon | MultiPolygon | undefined;
  if (!zoneGeometry) throw new Error('The enacted zone has no geometry.');
  view.fit(zoneGeometry, { padding: [85, 65, 65, 65] });
  const trace = new VectorSource({ features: [...buildings.getFeatures(), ...surfaces.getFeatures()], wrapX: false });
  const draw = new Draw({ source: plotStore, type: 'Polygon', stopClick: true,
    trace: platformModifierKeyOnly, traceSource: trace });
  const modify = new Modify({ source: plotStore });
  map.addInteraction(draw);
  map.addInteraction(modify);
  // OpenLayers handles interactions in reverse insertion order. Snap must receive the pointer first.
  const snap = new Snap({ source: trace, pixelTolerance: 9, edge: true, vertex: true });
  map.addInteraction(snap);

  function setMode(next?: typeof mode) {
    mode = next;
    draw.setActive(mode === 'draw');
    modify.setActive(mode === 'edit');
    snap.setActive(mode === 'draw' || mode === 'edit');
    roadLayer.changed();
    for (const [name, button] of Object.entries(modes)) button.setAttribute('aria-pressed', String(mode === name));
    hint.textContent = mode === 'draw' ? 'Click vertices; click the first point to close. Ctrl/⌘-click to trace an outline.' :
      mode === 'edit' ? 'Drag an edge or vertex to edit. Alt-click a vertex to remove it.' :
      mode === 'road' ? 'Click the road centreline your plot faces.' : 'Draw a plot inside the orange zone to begin.';
  }

  function update() {
    const plotFeature = plotStore.getFeatures()[0];
    const plot = plotFeature?.getGeometry();
    const valid = !!plot && isValid(plot);
    plotFeature?.set('invalid', !valid);
    const scoped = valid && inZone(plot, zoneGeometry!);
    const measured = selectedRoad?.get('width_m') as number | null | undefined;
    const manual = override.valueAsNumber;
    const hasOverride = override.validity.valid && Number.isFinite(manual) && manual > 0;
    const row = hasOverride ? manual : override.value || override.validity.badInput ? null : measured ?? null;
    const roadLabel = selectedRoad && (selectedRoad.get('name')?.trim() || `Road segment ${selectedRoad.getId()}`);
    el('road-name').textContent = roadLabel || 'None selected';
    override.disabled = !selectedRoad;
    override.placeholder = measured == null ? (selectedRoad ? 'Enter surveyed width' : 'Choose a road first') : String(measured);
    el('row-source').textContent = !override.validity.valid ? 'Enter a positive width in metres.' : row == null ?
      (selectedRoad ? 'No reliable measured width. Enter a surveyed ROW.' : 'ROW is the full width between road boundaries.') :
      `${display.format(row)} m · ${hasOverride ? 'manual override' : 'BMA map estimate'}`;
    let transit: number | null = null;
    let canal: number | null = null;
    if (valid) {
      for (const station of stations.getFeatures()) {
        const p = (station.getGeometry() as Point).getCoordinates();
        const q = plot.getClosestPoint(p);
        const distance = plot.intersectsCoordinate(p) ? 0 : Math.hypot(p[0]-q[0], p[1]-q[1]);
        transit = transit === null ? distance : Math.min(transit, distance);
      }
      for (const f of canals) {
        const distance = waterDistance(plot, f.getGeometry() as Polygon);
        canal = canal === null ? distance : Math.min(canal, distance);
      }
    }
    el('area').textContent = valid ? `${display.format(plot.getArea())} m²` : plot ? 'Invalid plot' : '—';
    el('zone').textContent = scoped ? context.zoneCode : valid ? 'Outside / crosses boundary' : '—';
    el('transit').textContent = transit === null ? '—' : `${display.format(transit)} m`;
    el('canal').textContent = canal === null ? '—' : `${display.format(canal)} m`;
    modes.draw.disabled = mapElement.hidden;
    modes.edit.disabled = mapElement.hidden || !plot;
    modes.road.disabled = mapElement.hidden || !valid;
    clear.disabled = mapElement.hidden || !plot;

    payload = valid ? { plan_revision: context.planRevision, zone_code: scoped ? context.zoneCode : null,
      building_type: el<HTMLSelectElement>('building').value as PlotInput['building_type'],
      bonus_flags: [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked')].map(i => i.value) as PlotInput['bonus_flags'],
      plot_utm: plot.getCoordinates()[0] as EN[], plot_area_m2: plot.getArea(), facing_road_id: selectedRoad ? String(selectedRoad.getId()) : null,
      road_row_m: row, road_row_source: row === null ? null : hasOverride ? 'manual' : 'survey_geometry',
      road_reference: selectedRoad && row !== null ? roadReference(selectedRoad, plot, row) : null,
      transit_dist_m: transit, canal_dist_m: canal,
    } : null;
    mapElement.dispatchEvent(new CustomEvent<PlotInput | null>('plot-input', { detail: payload }));
  }

  setMode();
  modes.draw.disabled = false;
  skylineButton.disabled = false;
  for (const [name, button] of Object.entries(modes)) button.onclick = () => setMode(name as keyof typeof modes);
  plotStore.on('addfeature', e => {
    for (const old of plotStore.getFeatures()) if (old !== e.feature) plotStore.removeFeature(old);
    selectedRoad = undefined;
    override.value = '';
    setMode('edit');
    update();
  });
  modify.on('modifyend', () => { selectedRoad = undefined; override.value = ''; roadLayer.changed(); update(); });
  map.on('singleclick', e => {
    if (mode !== 'road') return;
    const road = roads.getClosestFeatureToCoordinate(e.coordinate);
    const at = road?.getGeometry()?.getClosestPoint(e.coordinate);
    if (!road || !at || Math.hypot(at[0]-e.coordinate[0], at[1]-e.coordinate[1]) > 9*view.getResolution()!) {
      hint.textContent = 'No road at that point. Zoom in and click a centreline.';
      return;
    }
    selectedRoad = road;
    override.value = '';
    roadLayer.changed();
    hint.textContent = 'Road selected. Confirm the width against your survey.';
    update();
  });
  clear.onclick = () => { plotStore.clear(); selectedRoad = undefined; override.value = ''; setMode(); update(); };
  override.oninput = update;
  el('building').onchange = update;
  document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(i => i.onchange = update);
  mapElement.addEventListener('keydown', e => { if (e.key === 'Escape') setMode(); });

  let dispose: (() => void) | undefined;
  let generation = 0;
  mapButton.onclick = () => {
    if (!mapElement.hidden) return;
    generation++;
    dispose?.();
    dispose = undefined;
    skylineElement.hidden = notes.hidden = true;
    mapElement.hidden = el('legend').hidden = false;
    mapButton.setAttribute('aria-pressed', 'true');
    skylineButton.setAttribute('aria-pressed', 'false');
    map.setTarget(mapElement);
    map.updateSize();
    hint.textContent = 'Choose a map tool to continue.';
    update();
  };
  skylineButton.onclick = async () => {
    if (skylineButton.getAttribute('aria-pressed') === 'true') return;
    const request = ++generation;
    map.setTarget(undefined);
    mapElement.hidden = el('legend').hidden = true;
    skylineElement.hidden = notes.hidden = false;
    notes.textContent = 'Loading skyline…';
    mapButton.setAttribute('aria-pressed', 'false');
    skylineButton.setAttribute('aria-pressed', 'true');
    hint.textContent = 'Switch to the 2D map to edit your plot or pick a road.';
    update();
    try {
      const [module, result] = await Promise.all([import('./skyline'), fetch(new URL('3d/manifest.json', assetURL))]);
      if (!result.ok) throw new Error('Skyline assets are missing. Run the offline chunk build.');
      const manifest = await result.json();
      if (request !== generation) return;
      dispose = module.mountSkyline(skylineElement, notes, manifest, assetURL,
        (view.getCenter() ?? context.anchors[0].en) as EN, payload?.plot_utm,
        stations.getFeatures().map(f => ({ id: String(f.getId()), en: (f.getGeometry() as Point).getCoordinates() as EN })),
        (zoneGeometry instanceof Polygon ? [zoneGeometry.getCoordinates()] : zoneGeometry.getCoordinates()) as EN[][][]);
    } catch (error) {
      if (request === generation) notes.textContent = error instanceof Error ? error.message : String(error);
    }
  };
}

start().catch(error => { hint.textContent = `Map unavailable: ${error instanceof Error ? error.message : String(error)}`; });
