import GeometryCircle from "ol/geom/Circle.js";
import type LineString from "ol/geom/LineString.js";
import Point from "ol/geom/Point.js";
import type Polygon from "ol/geom/Polygon.js";
import Feature from "ol/Feature.js";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import { Fill, Icon, Stroke, Style, Text } from "ol/style.js";
import { point, type EN } from "./context";
import { Landmark, LandmarkStatus, MajorRoad, Overlay, Station, type HeightSource } from "./enums";
import { landmarkIcons, mrtIcon, svgURL } from "./icons";
import { colors } from "./palette";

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
// Every landmark is locked to the committed snapshot. Life Rama 4–Asoke is also
// verified: its EIA figures are the golden fixture the rule engine reproduces.
const landmarkStatus: { [L in Landmark]: LandmarkStatus } = {
  [Landmark.QueenSirikitConventionCenter]: LandmarkStatus.Locked,
  [Landmark.FyiCenter]: LandmarkStatus.Locked,
  [Landmark.LifeRama4Asoke]: LandmarkStatus.Verified,
  [Landmark.KhlongToeiMarket]: LandmarkStatus.Locked,
};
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
  status: LandmarkStatus;
}

const majorRoad = (name: string | undefined) => (name ? majorRoads.get(name) : undefined);

function label(text: string, color: string, options?: ConstructorParameters<typeof Text>[0]) {
  return new Text({
    text,
    fill: new Fill({ color }),
    stroke: new Stroke({ color: colors.halo, width: 3 }),
    font: "600 12px system-ui, sans-serif",
    ...options,
  });
}

const icon = (svg: string, size: number) => new Icon({ src: svgURL(svg, size * 2), width: size, height: size });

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
      status: landmarkStatus[sourceName],
    });
  }
  // A brass outline and fill on the footprint, then a lock or seal badge with the name.
  const lockedFootprint = new Style({
    fill: new Fill({ color: colors.landmarkFill }),
    stroke: new Stroke({ color: colors.landmark, width: 2 }),
  });
  const landmarks = new VectorLayer({
    declutter: true,
    source: new VectorSource({
      wrapX: false,
      features: ([] as Feature[]).concat(
        ...landmarkAnchors.map(({ text, en, geometry, status }) => {
          const outline = new Feature(geometry.clone());
          outline.set("landmark", text);
          outline.setStyle(lockedFootprint);
          const marker = new Feature(new Point(en));
          marker.set("landmark", text);
          marker.setStyle(
            new Style({
              image: icon(landmarkIcons[status], 20),
              text: label(text, colors.landmark, { offsetY: -19, font: "650 12px system-ui, sans-serif" }),
            }),
          );
          return [outline, marker];
        }),
      ),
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
            image: icon(mrtIcon, 22),
            text: label(stationNames.get(id) ?? f.get("name"), colors.transit, { offsetY: -21, font: "650 12px system-ui, sans-serif" }),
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
    style: new Style({
      fill: new Fill({ color: colors.transitWash }),
      stroke: new Stroke({ color: colors.transit, width: 1.6, lineDash: [2, 5], lineCap: "round" }),
    }),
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
