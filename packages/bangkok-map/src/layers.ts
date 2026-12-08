import GeometryCircle from "ol/geom/Circle.js";
import type LineString from "ol/geom/LineString.js";
import Point from "ol/geom/Point.js";
import type Polygon from "ol/geom/Polygon.js";
import Feature from "ol/Feature.js";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import { Circle, Fill, Stroke, Style, Text } from "ol/style.js";
import type { EN } from "./context";

const majorRoads: Record<string, string> = {
  "ถนนพระรามที่ 4": "Rama IV Rd",
  ถนนพระราม4: "Rama IV Rd",
  "ถนนพรามที่ 4": "Rama IV Rd",
  ถนนรัชดาภิเษก: "Ratchadaphisek Rd",
  "ถนน ณ ระนอง": "Na Ranong Rd",
  ถนนสุนทรโกษา: "Sunthon Kosa Rd",
  ถนนเกษมราษฎร์: "Kasem Rat Rd",
  "ถนน เกษมราษฎร์": "Kasem Rat Rd",
};
const landmarkNames = {
  "Queen Sirikit National Convention Center": "Queen Sirikit Convention Center",
  "FYI Center": "FYI Center",
  "Life Rama 4–Asoke": "Life Rama 4–Asoke",
  ตลาดคลองเตย: "Khlong Toei Market",
};
const stationNames: Record<string, string> = { "station-92": "Queen Sirikit NCC", "station-93": "Khlong Toei" };
export const mrtRadius = 500;

function label(text: string, color: string, options?: ConstructorParameters<typeof Text>[0]) {
  return new Text({ text, fill: new Fill({ color }), stroke: new Stroke({ color: "#fffdf3", width: 3 }), font: "600 12px system-ui, sans-serif", ...options });
}

export function mapOverlays(roads: VectorSource, buildings: VectorSource, stations: VectorSource) {
  const roadStyles = new Map<string, Style>();
  const roadNames = new VectorLayer({
    source: roads,
    declutter: true,
    renderOrder: (a, b) => (b.getGeometry() as LineString).getLength() - (a.getGeometry() as LineString).getLength(),
    style: (f, resolution) => {
      const name = f.get("name")?.trim();
      const major = majorRoads[name];
      if (!name || (!major && resolution > 1.25)) return;
      const text = major ?? name;
      if (!roadStyles.has(text)) roadStyles.set(text, new Style({ text: label(text, "#40483f", { placement: "line" }) }));
      return roadStyles.get(text);
    },
  });

  const landmarkAnchors = Object.entries(landmarkNames).flatMap(([sourceName, text]) => {
    const footprints = buildings.getFeatures().filter((f) => f.get("name") === sourceName);
    const footprint = footprints.sort((a, b) => (b.getGeometry() as Polygon).getArea() - (a.getGeometry() as Polygon).getArea())[0];
    if (!footprint) return [];
    const geometry = footprint.getGeometry() as Polygon;
    const en = geometry.getInteriorPoint().getCoordinates().slice(0, 2) as EN;
    return [
      {
        text,
        en,
        geometry,
        footprintId: String(footprint.getId()),
        multipleFootprints: footprints.length > 1,
        height: footprint.get("height_m") as number,
        heightSource: footprint.get("height_source") as string,
      },
    ];
  });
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
            text: label(stationNames[id] ?? f.get("name"), "#173947", { offsetY: -14 }),
          }),
        );
      return stationStyles.get(id);
    },
  });

  const stationAnchors = stations.getFeatures().map((station) => ({
    text: stationNames[String(station.getId())] ?? (station.get("name") as string),
    en: (station.getGeometry() as Point).getCoordinates() as EN,
    height: 16,
  }));
  const radius = new VectorLayer({
    visible: false,
    source: new VectorSource({ wrapX: false, features: stationAnchors.map(({ en }) => new Feature(new GeometryCircle(en, mrtRadius))) }),
    style: new Style({ fill: new Fill({ color: "#417cab19" }), stroke: new Stroke({ color: "#316a99", width: 1.6, lineDash: [6, 4] }) }),
  });
  const roadAnchors = roads
    .getFeatures()
    .flatMap((f) => {
      const text = majorRoads[f.get("name")?.trim()];
      const line = f.getGeometry() as LineString;
      return text ? [{ text, en: line.getCoordinateAt(0.5) as EN, length: line.getLength(), height: 0 }] : [];
    })
    .sort((a, b) => b.length - a.length);
  return { roadNames, landmarks, mrt, radius, anchors: { mrt: stationAnchors, landmarks: landmarkAnchors, roadNames: roadAnchors } };
}
