import type { FeatureCollection, LineString, MultiPolygon, Point, Polygon } from "geojson";
import GeoJSON from "ol/format/GeoJSON.js";
import { get } from "ol/proj.js";
import { register } from "ol/proj/proj4.js";
import proj4 from "proj4";
import type { FeatureKind, HeightSource, PlanRevision, ZoneCode } from "./enums";

export const CRS = "EPSG:32647";
export type EN = [easting: number, northing: number];
export type XYZ = [x: number, y: number, z: number];

export function projection() {
  if (!get(CRS)) {
    proj4.defs(CRS, "+proj=utm +zone=47 +datum=WGS84 +units=m +no_defs");
    register(proj4);
    get(CRS)!.setExtent([166000, 0, 834000, 9400000]);
  }
  return get(CRS)!;
}

// OpenLayers features for a context that parseContext has validated.
export function readContext(context: Context) {
  return new GeoJSON().readFeatures(context, { dataProjection: projection(), featureProjection: projection() });
}

export const local = ([e, n]: EN, origin: EN, height = 0): XYZ => [e - origin[0], height, origin[1] - n];

// A coordinate with at least easting and northing; OpenLayers types them as number[].
export function point(c: ArrayLike<number> | undefined): EN {
  if (!c || c.length < 2) throw new RangeError("Expected an [easting, northing] coordinate");
  return c as unknown as EN;
}

// The vertex at index i of a ring or line, which must exist.
export const vertex = (points: ArrayLike<ArrayLike<number>>, i: number): EN => point(points[i]);

export type Context = FeatureCollection<Polygon | MultiPolygon | LineString | Point, ContextProperties> & {
  crs: { type: "name"; properties: { name: typeof CRS } };
  zoneCode: ZoneCode;
  planRevision: PlanRevision;
  sources: { zone: string; basemap: string; buildings: string; heights: string | null };
  anchors: [Anchor, ...Anchor[]]; // the first sets the initial map centre
};

export interface Anchor {
  feature: string; // a feature id
  en: EN; // a coordinate copied from that feature
}

type ContextProperties =
  | { kind: FeatureKind.Zone; zone_code: ZoneCode; plan_revision: PlanRevision }
  | { kind: FeatureKind.Road; name: string | null; width_m: number | null; bma_width_m: number | null; row_edges: [EN, EN] | null; row_direction: EN | null }
  | { kind: FeatureKind.Building; name: string | null; height_m: number; height_source: HeightSource; raster_height_m: number | null }
  | { kind: FeatureKind.RoadSurface | FeatureKind.Water; name: string | null; water_type: number | null }
  | { kind: FeatureKind.Station; name: string };

export interface Manifest {
  crs: typeof CRS;
  zoneCode: ZoneCode;
  origin: EN;
  cellSize_m: number;
  chunks: {
    id: string;
    file: string;
    box3: [...XYZ, ...XYZ];
    buildingCount: number;
    byteSize: number;
  }[];
}
