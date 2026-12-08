"""Build and validate the browser's metric context from recorded public sources."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
from math import isfinite
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import urlopen

import duckdb
import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.features import geometry_mask
from rasterio.windows import from_bounds
from shapely import STRtree, force_2d, from_wkb, make_valid, set_precision, transform, union_all
from shapely.geometry import LineString, Point, box, mapping, shape


DATA = Path(__file__).resolve().parents[3] / '.data'
CACHE = DATA / 'map-sources'
ASSETS = DATA / 'map-public/assets'
CRS = 'EPSG:32647'
ZONE = 'พ.3-27'
VERSION = 'BCP_2013_BE2556'
ARCGIS = 'https://cpudgiportal.bangkok.go.th/arcgis/rest/services/'
PLAN = ARCGIS + quote('ข้อมูลผังเมือง_2556') + '/MapServer/0'
BASE = ARCGIS + quote('แผนที่ฐานปี_2562') + '/MapServer/'
HDX = 'https://production-raw-data-api.s3.amazonaws.com/ISO3/THA/_layers/osm/buildings.parquet'
GOOGLE = 'https://storage.googleapis.com/open-buildings-temporal-data/v1/manifests/31_EPSG_32647_2023_06_30.json'
TO_UTM = Transformer.from_crs('EPSG:4326', CRS, always_xy=True).transform
# WGS84 extent of BMA's พ.3-27 map sheet, padded by ~40–70 m, independent of the UTM input.
EXPECTED_ZONE = (100.5523, 13.7106, 100.5705, 13.7261)
# OSM way height cross-checked against the approved EIA in research/reference-buildings.md.
VERIFIED_OSM_HEIGHTS = {'way/1249861556': 135.75}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = path.with_suffix('.pending')
    pending.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    pending.replace(path)


def cached_json(name, url):
    path = CACHE / f'{name}.json'
    if not path.exists():
        with urlopen(url, timeout=60) as response:
            data = json.load(response)
        require('error' not in data, f'{name}: {data.get("error")}')
        write_json(path, data)
    return json.loads(path.read_text(encoding='utf-8'))


def arcgis(name, url, fields, *, bounds=None, where='1=1', sr=32647):
    meta = cached_json(f'{name}-layer', f'{url}?f=json')
    native = meta['extent']['spatialReference']
    native_srid = native.get('latestWkid', native['wkid'])
    params = dict(f='geojson', where=where, outFields=fields, outSR=sr, returnZ='false',
                  orderByFields='OBJECTID')
    if bounds is not None:
        params.update(geometry=','.join(map(str, bounds)), geometryType='esriGeometryEnvelope',
                      spatialRel='esriSpatialRelIntersects', inSR=32647)
    rows = []
    while True:
        query = urlencode({**params, 'resultOffset': len(rows)})
        result = cached_json(f'{name}-{sr}-{len(rows)}', f'{url}/query?{query}')
        require(result.get('type') == 'FeatureCollection', f'{name}: missing feature collection')
        if sr != 4326:
            require(result.get('crs', {}).get('properties', {}).get('name') == f'EPSG:{sr}',
                    f'{name}: ArcGIS did not declare EPSG:{sr} output')
        page = result['features']
        rows.extend(page)
        if not result.get('properties', {}).get('exceededTransferLimit', result.get('exceededTransferLimit', False)):
            break
        require(page, f'{name}: empty continuation page')
    ids = [row['properties']['OBJECTID'] for row in rows]
    require(len(ids) == len(set(ids)), f'{name}: duplicate OBJECTIDs across pages')
    print(f'ArcGIS {name}: native EPSG:{native_srid} → EPSG:{sr}, {len(rows)} features')
    return rows


def parts(geom, kind):
    if geom.is_empty:
        return
    if geom.geom_type == kind:
        yield geom
    elif hasattr(geom, 'geoms'):
        for part in geom.geoms:
            yield from parts(part, kind)


def feature(kind, id_, geom, **props):
    return {'type': 'Feature', 'id': id_, 'geometry': mapping(geom),
            'properties': {'kind': kind, **props}}


def hdx_footprints(bounds):
    cache = CACHE / 'hdx-window.parquet'
    with duckdb.connect(config={'extension_directory': str(DATA / 'duckdb')}) as db:
        if not cache.exists():
            db.execute("SET custom_extension_repository='https://extensions.duckdb.org'")
            db.execute('INSTALL httpfs')
            db.execute('LOAD httpfs')
            west, south, east, north = Transformer.from_crs(CRS, 'EPSG:4326', always_xy=True).transform_bounds(*bounds)
            db.execute('''CREATE TEMP TABLE selected_footprints AS SELECT id, coalesce(name_en, name, name_th) AS name, geom
                          FROM read_parquet(?) WHERE bbox.xmax >= ? AND bbox.ymax >= ?
                          AND bbox.xmin <= ? AND bbox.ymin <= ? ORDER BY id''', [HDX, west, south, east, north])
            db.execute('COPY selected_footprints TO ? (FORMAT PARQUET)', [str(cache)])
        rows = db.execute('SELECT id, name, geom FROM read_parquet(?) ORDER BY id', [str(cache)]).fetchall()
    require(rows, 'HDX query returned no footprints')
    print(f'DuckDB HDX bbox query: {len(rows)} candidate footprints')
    return [(id_, name, transform(force_2d(from_wkb(wkb)), TO_UTM, interleaved=False)) for id_, name, wkb in rows]


def road_coverage(center_rows, surface, extent):
    roads, unknown = [], 0
    for row in center_rows:
        p = row['properties']
        for part_i, line in enumerate(parts(shape(row['geometry']).intersection(extent), 'LineString')):
            if line.length < 2:
                continue
            # Choose the narrowest successful cross-section away from each segment's end junctions.
            measurements = []
            for fraction in (0.25, 0.5, 0.75):
                at = line.length * fraction
                point = line.interpolate(at)
                a, b = line.interpolate(at - 0.8), line.interpolate(at + 0.8)
                dx, dy = b.x - a.x, b.y - a.y
                length = (dx**2 + dy**2)**0.5
                if length < 0.01:
                    continue
                nx, ny = -dy / length, dx / length
                cross = LineString([(point.x - 65*nx, point.y - 65*ny), (point.x + 65*nx, point.y + 65*ny)])
                for span in parts(surface.intersection(cross), 'LineString'):
                    if span.distance(point) < 1e-5 and 3 <= span.length <= 60:
                        endpoints = [tuple(span.coords[0]), tuple(span.coords[-1])]
                        measurements.append((span.length, endpoints, (dx/length, dy/length)))
            measure = min(measurements) if measurements else None
            unknown += measure is None
            official = p['RC_RWIDTH']
            roads.append(feature('road', f'road-{p["OBJECTID"]}-{part_i}', set_precision(line, 0.001),
                                 name=p['RC_LNAME'], width_m=round(measure[0], 3) if measure else None,
                                 row_edges=measure[1] if measure else None, row_direction=measure[2] if measure else None,
                                 bma_width_m=official if official is not None and 3 <= official <= 60 else None))
    print(f'ROW: {len(roads) - unknown}/{len(roads)} measured across surveyed road edges; {unknown} require a manual ROW')
    return roads


def height_rasters(bounds):
    manifest = cached_json('google-height-manifest', GOOGLE)
    band = next(i for i, b in enumerate(manifest['bands'], 1) if b['id'] == 'building_height')
    rasters = []
    for tileset in manifest['tilesets']:
        for source in tileset['sources']:
            affine, size = source['affineTransform'], source['dimensions']
            x, y = affine['translateX'], affine['translateY']
            tile_bounds = (x, y + size['height']*affine['scaleY'], x + size['width']*affine['scaleX'], y)
            if not box(*tile_bounds).intersects(box(*bounds)):
                continue
            url = (manifest['uriPrefix'] + source['uris'][0]).replace('gs://', 'https://storage.googleapis.com/')
            local = CACHE / ('crop-' + source['uris'][0].split('/')[-1])
            if not local.exists():
                with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='2'):
                    with rasterio.open(url) as ds:
                        require(ds.crs.to_epsg() == 32647, f'unexpected Google raster datum: {ds.crs}')
                        window = from_bounds(*bounds, transform=ds.transform).round_offsets().round_lengths()
                        window = window.intersection(rasterio.windows.Window(0, 0, ds.width, ds.height))
                        data = ds.read(band, window=window, masked=True).astype('float32').filled(np.nan)
                        pending = local.with_suffix('.pending')
                        with rasterio.open(pending, 'w', driver='GTiff', crs=ds.crs, count=1, dtype='float32',
                                           height=data.shape[0], width=data.shape[1], nodata=np.nan,
                                           transform=ds.window_transform(window), compress='deflate') as crop:
                            crop.write(data, 1)
                        pending.replace(local)
            with rasterio.open(local) as ds:
                rasters.append((ds.read(1), ds.transform, ds.bounds))
            print(f'Google 2023 height pixels: {url}')
    require(rasters, 'no Google height tile intersects the padded zone')
    return rasters


def median_height(polygon, rasters):
    samples = []
    for data, affine, raster_bounds in rasters:
        if not box(*raster_bounds).intersects(polygon):
            continue
        window = from_bounds(*polygon.bounds, transform=affine)
        rows, cols = window.toslices()
        window_data = data[rows, cols]
        if not window_data.size:
            continue
        mask = geometry_mask([polygon], window_data.shape, affine * affine.translation(cols.start, rows.start), invert=True)
        values = window_data[mask & np.isfinite(window_data) & (window_data > 0)]
        if values.size:
            samples.append(values)
    return round(float(np.median(np.concatenate(samples))), 2) if samples else None


def build(no_heights):
    where = "LUP_SUBZONE = 'พ.๓-๒๗'"
    fields = 'OBJECTID,LUP_ZONE,LUP_SUBZONE'
    native = arcgis('zone', PLAN, fields, where=where)
    wgs84 = arcgis('zone', PLAN, fields, where=where, sr=4326)
    require(len(native) == len(wgs84) == 1, 'expected one enacted BMA sub-zone feature')
    zone = shape(native[0]['geometry'])
    zone_wgs84 = shape(wgs84[0]['geometry'])
    require(box(*EXPECTED_ZONE).covers(zone_wgs84), 'datum guard: WGS84 sub-zone is outside Bangkok map sheet')
    error = zone.hausdorff_distance(transform(zone_wgs84, TO_UTM, interleaved=False))
    require(error < 0.1, f'datum guard: native/WGS84 zone mismatch {error:.3f} m')
    require(zone.covers(Point(TO_UTM(100.5617, 13.7201))), 'datum guard: independent EIA site outside verified zone')
    print(f'Datum: {ZONE} UTM bbox {tuple(round(v, 3) for v in zone.bounds)}; native vs WGS84 ≤ {error:.4f} m; EIA site inside')
    minx, miny, maxx, maxy = zone.bounds
    extent = box(minx-500, miny-500, maxx+500, maxy+500)
    layers = {'road': (15, 'OBJECTID'), 'center': (6, 'OBJECTID,RC_LNAME,RC_RWIDTH'),
              'water': (16, 'OBJECTID,HY_PNAME,HY_USE'), 'station': (2, 'OBJECTID,MS_NAME'),
              'building': (3, 'OBJECTID,BL_NAME,BL_HEIGHT,HEIGHT')}
    with ThreadPoolExecutor() as workers:
        downloaded = dict(workers.map(lambda item: (item[0], arcgis(item[0], BASE + str(item[1][0]), item[1][1],
                                                                   bounds=extent.bounds)), layers.items()))
    records = [feature('zone', ZONE, set_precision(zone, 0.001), zone_code=ZONE, plan_revision=VERSION)]
    repairs = Counter()

    def normalized(geom, label):
        if not geom.is_valid:
            repairs[label] += 1
            geom = make_valid(geom)
        return geom

    surfaces = []
    for key, kind in [('road', 'road_surface'), ('water', 'water')]:
        for row in downloaded[key]:
            properties = row['properties']
            geom = normalized(shape(row['geometry']), key).intersection(extent)
            if key == 'road':
                surfaces.extend(parts(geom, 'Polygon'))
            for i, poly in enumerate(parts(set_precision(geom, 0.01), 'Polygon')):
                records.append(feature(kind, f'{kind}-{properties["OBJECTID"]}-{i}', poly,
                                       name=properties.get('HY_PNAME'), water_type=properties.get('HY_USE')))
    records.extend(road_coverage(downloaded['center'], union_all(surfaces), extent))
    for row in downloaded['station']:
        p = row['properties']
        records.append(feature('station', f'station-{p["OBJECTID"]}', shape(row['geometry']), name=p['MS_NAME']))

    # Prefer current OSM footprints, then fill gaps with surveyed BMA outlines.
    osm = [(id_, name, poly) for id_, name, geometry in hdx_footprints(extent.bounds)
           for poly in parts(set_precision(normalized(geometry, 'HDX').intersection(extent), 0.01), 'Polygon')]
    osm_polys = [poly for _, _, poly in osm]
    osm_tree = STRtree(osm_polys)
    buildings = [(f'osm-{id_}-{i}', name, poly, VERIFIED_OSM_HEIGHTS.get(id_), None)
                 for i, (id_, name, poly) in enumerate(osm)]
    for row in downloaded['building']:
        p = row['properties']
        geometry = normalized(shape(row['geometry']), 'BMA buildings').intersection(extent)
        for i, poly in enumerate(parts(set_precision(geometry, 0.01), 'Polygon')):
            if any(poly.intersection(osm_polys[j]).area > min(poly.area, osm_polys[j].area) * 0.2
                   for j in osm_tree.query(poly)):
                continue
            heights = (p['BL_HEIGHT'], p['HEIGHT'])
            height = next((h for h in heights if isinstance(h, (int, float)) and 0 < h < 400), None)
            buildings.append((f'bma-{p["OBJECTID"]}-{i}', p['BL_NAME'], poly, None, height))

    rasters = [] if no_heights else height_rasters(extent.bounds)
    for id_, name, poly, verified_osm_height, bma_height in buildings:
        raster_height = median_height(poly, rasters)
        source = 'verified_osm' if verified_osm_height else 'google_2023' if raster_height else 'bma' if bma_height else 'fallback_12m'
        records.append(feature('building', id_, poly, name=name,
                               height_m=verified_osm_height or raster_height or bma_height or 12,
                               height_source=source, raster_height_m=raster_height if verified_osm_height else None))
        if verified_osm_height:
            print(f'Context height control {name}: Google 2023 median {raster_height} m; using documented OSM height {verified_osm_height} m')

    counts = Counter(r['properties']['kind'] for r in records)
    for kind in ('zone', 'road', 'road_surface', 'water', 'station', 'building'):
        require(counts[kind] > 0, f'missing {kind} layer')
    for record in records:
        geom = shape(record['geometry'])
        label = record['id']
        require(geom.is_valid and not geom.is_empty and all(isfinite(v) for v in geom.bounds), f'{label}: invalid geometry')
        require(extent.buffer(0.03).covers(geom), f'{label}: spatial extent check failed')
        require(not geom.geom_type.endswith('Polygon') or geom.area > 0, f'{label}: empty footprint')
        width = record['properties'].get('width_m')
        require(width is None or 3 <= width <= 60, f'{label}: unrealistic measured ROW')

    # The anchors are coordinates copied from real features, never synthetic control points.
    stations = [r for r in records if r['properties']['kind'] == 'station'][:3]
    corners = [r for r in records if r['properties']['kind'] == 'building'][:5]
    anchors = [{'feature': r['id'], 'en': r['geometry']['coordinates']} for r in stations]
    anchors.extend({'feature': r['id'], 'en': r['geometry']['coordinates'][0][0]} for r in corners)
    print(f'Topology, extent, positive areas and realistic ROW: PASS {len(records)} features {dict(counts)}; repairs {dict(repairs)}')
    print(f'Height provenance: {dict(Counter(r["properties"]["height_source"] for r in records if r["properties"]["kind"] == "building"))}')
    write_json(ASSETS / '2d/zone-context.geojson', {'type': 'FeatureCollection',
               'crs': {'type': 'name', 'properties': {'name': CRS}}, 'zoneCode': ZONE, 'planRevision': VERSION,
               'sources': {'zone': PLAN, 'basemap': BASE, 'buildings': HDX, 'heights': None if no_heights else GOOGLE},
               'anchors': anchors, 'features': records})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--without-google-heights', action='store_true', help='explicitly build context without the 2023 raster')
    build(parser.parse_args().without_google_heights)
