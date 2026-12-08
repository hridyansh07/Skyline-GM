import type { FeatureCollection, LineString, MultiPolygon, Point, Polygon } from 'geojson';
import GeoJSON from 'ol/format/GeoJSON.js';
import { get } from 'ol/proj.js';
import { register } from 'ol/proj/proj4.js';
import proj4 from 'proj4';

export const CRS = 'EPSG:32647';
export type EN = [easting: number, northing: number];
export type XYZ = [x: number, y: number, z: number];

export function projection() {
  if (!get(CRS)) {
    proj4.defs(CRS, '+proj=utm +zone=47 +datum=WGS84 +units=m +no_defs');
    register(proj4);
    get(CRS)!.setExtent([166000, 0, 834000, 9400000]);
  }
  return get(CRS)!;
}

export function readContext(context: Context) {
  if (context.crs?.properties.name !== CRS || context.planRevision !== 'BCP_2013_BE2556') {
    throw new Error('Expected the enacted 2013 Bangkok plan in EPSG:32647.');
  }
  return new GeoJSON().readFeatures(context, { dataProjection: projection(), featureProjection: projection() });
}

export const local = ([e, n]: EN, origin: EN, height = 0): XYZ => [e - origin[0], height, origin[1] - n];

export type Context = FeatureCollection<Polygon | MultiPolygon | LineString | Point, ContextProperties> & {
  crs: { type: 'name'; properties: { name: string } };
  zoneCode: string;
  planRevision: 'BCP_2013_BE2556';
  anchors: { feature: string; en: EN }[];
};

type ContextProperties =
  | { kind: 'zone'; zone_code: string }
  | { kind: 'road'; name: string | null; width_m: number | null; bma_width_m: number | null;
      row_edges: [EN, EN] | null; row_direction: EN | null }
  | { kind: 'building'; name: string | null; height_m: number; height_source: string }
  | { kind: 'road_surface' | 'water' | 'station'; name: string | null; water_type?: string | null };

export interface Manifest {
  crs: typeof CRS;
  zoneCode: string;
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
