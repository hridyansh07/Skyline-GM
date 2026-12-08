import GeometryCircle from "ol/geom/Circle.js";
import type LineString from "ol/geom/LineString.js";
import Point from "ol/geom/Point.js";
import type Polygon from "ol/geom/Polygon.js";
import Feature from "ol/Feature.js";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import { Circle, Fill, Stroke, Style, Text } from "ol/style.js";
import { point, type EN } from "./context";
import { Landmark, MajorRoad, Overlay, Station, type HeightSource } from "./enums";

// BMA road names, including their misspellings in the data, by English label.
const majorRoads = new Map<string, MajorRoad>([
  ["ถนนพระรามที่ 4", MajorRoad.Rama4],
  ["ถนนพระราม4", MajorRoad.Rama4],
  ["ถนนพรามที่ 4", MajorRoad.Rama4],
  ["ถนนรัชดาภิเษก", MajorRoad.Ratchadaphisek],
  ["ถนน ณ ระนอง", MajorRoad.NaRanong],
  ["ถนนสุนทรโกษา", MajorRoad.SunthonKosa],
  ["ถนนเกษมราษฎร์", MajorRoad.KasemRat],
  ["ถนน เกษมราษฎร์", MajorRoad.KasemRat],
]);
// Landmarks with their labels, in the order the picker and the skyline list them.
const landmarkLabels: [Landmark, string][] = [
  [Landmark.QueenSirikitConventionCenter, "Queen Sirikit Convention Center"],
  [Landmark.FyiCenter, "FYI Center"],
  [Landmark.LifeRama4Asoke, "Life Rama 4–Asoke"],
  [Landmark.KhlongToeiMarket, "Khlong Toei Market"],
];
const stationNames = new Map<string, string>([
  [Station.QueenSirikitNcc, "Queen Sirikit NCC"],
  [Station.KhlongToei, "Khlong Toei"],
]);
export const mrtRadius = 500;

export interface LandmarkAnchor {
  text: string;
  en: EN;
  geometry: Polygon;
  footprintId: string;
  multipleFootprints: boolean;
  height: number;
  heightSource: HeightSource;
}

const majorRoad = (name: string | undefined) => (name ? majorRoads.get(name) : undefined);

function label(text: string, color: string, options?: ConstructorParameters<typeof Text>[0]) {
  return new Text({ text, fill: new Fill({ color }), stroke: new Stroke({ color: "#fffdf3", width: 3 }), font: "600 12px system-ui, sans-serif", ...options });
}

export function mapOverlays(options: { roads: VectorSource; buildings: VectorSource; stations: VectorSource }) {
  const { roads, buildings, stations } = options;
  const roadStyles = new Map<string, Style>();
  const roadNames = new VectorLayer({
    source: roads,
    declutter: true,
    renderOrder: (a, b) => (b.getGeometry() as LineString).getLength() - (a.getGeometry() as LineString).getLength(),
    style: (f, resolution) => {
      const name: string | undefined = f.get("name")?.trim();
      const major = majorRoad(name);
      if (!name || (!major && resolution > 1.25)) return;
      const text = major ?? name;
      if (!roadStyles.has(text)) roadStyles.set(text, new Style({ text: label(text, "#40483f", { placement: "line" }) }));
      return roadStyles.get(text);
    },
  });

  const landmarkAnchors: LandmarkAnchor[] = [];
  for (const [sourceName, text] of landmarkLabels) {
    const footprints = buildings.getFeatures().filter((f) => f.get("name") === sourceName);
    const footprint = footprints.sort((a, b) => (b.getGeometry() as Polygon).getArea() - (a.getGeometry() as Polygon).getArea())[0];
    if (!footprint) continue;
    const geometry = footprint.getGeometry() as Polygon;
    const en = geometry.getInteriorPoint().getCoordinates().slice(0, 2) as EN;
    landmarkAnchors.push({
      text,
      en,
      geometry,
      footprintId: String(footprint.getId()),
      multipleFootprints: footprints.length > 1,
      height: footprint.get("height_m") as number,
      heightSource: footprint.get("height_source") as HeightSource,
    });
  }
  const landmarks = new VectorLayer({
    declutter: true,
    source: new VectorSource({
      wrapX: false,
      features: landmarkAnchors.map(({ text, en }) => {
        const marker = new Feature(new Point(en));
        marker.set("landmark", text);
        marker.setStyle(new Style({ text: label(text, "#6a4130") }));
        return marker;
      }),
    }),
  });

  const stationStyles = new Map<string, Style>();
  const mrt = new VectorLayer({
    source: stations,
    declutter: true,
    style: (f) => {
      const id = String(f.getId());
      if (!stationStyles.has(id))
        stationStyles.set(
          id,
          new Style({
            image: new Circle({ radius: 5, fill: new Fill({ color: "#185b81" }), stroke: new Stroke({ color: "white", width: 2 }) }),
            text: label(stationNames.get(id) ?? f.get("name"), "#173947", { offsetY: -14 }),
          }),
        );
      return stationStyles.get(id);
    },
  });

  const stationAnchors = stations.getFeatures().map((station) => ({
    text: stationNames.get(String(station.getId())) ?? (station.get("name") as string),
    en: (station.getGeometry() as Point).getCoordinates() as EN,
    height: 16,
  }));
  const radius = new VectorLayer({
    visible: false,
    source: new VectorSource({ wrapX: false, features: stationAnchors.map(({ en }) => new Feature(new GeometryCircle(en, mrtRadius))) }),
    style: new Style({ fill: new Fill({ color: "#417cab19" }), stroke: new Stroke({ color: "#316a99", width: 1.6, lineDash: [6, 4] }) }),
  });
  const roadAnchors: { text: string; en: EN; length: number; height: number }[] = [];
  for (const f of roads.getFeatures()) {
    const text = majorRoad(f.get("name")?.trim());
    const line = f.getGeometry() as LineString;
    if (text) roadAnchors.push({ text, en: point(line.getCoordinateAt(0.5)), length: line.getLength(), height: 0 });
  }
  roadAnchors.sort((a, b) => b.length - a.length);
  return {
    [Overlay.RoadNames]: roadNames,
    [Overlay.Landmarks]: landmarks,
    [Overlay.Mrt]: mrt,
    [Overlay.Radius]: radius,
    anchors: { [Overlay.Mrt]: stationAnchors, [Overlay.Landmarks]: landmarkAnchors, [Overlay.RoadNames]: roadAnchors },
  };
}
