# Bangkok พ.3-27 map and skyline

This package builds a local, browser-only site study from the enacted 2013 BMA map. It covers the Rama IV / Khlong Toei sub-zone around the documented Life Rama 4–Asoke site. The 2D view edits one plot and reports spatial inputs. The 3D view shows surveyed and estimated context, not a legal envelope.

## Build from the repository root

Use Node 22.12+ and Python 3.12+. The first context build needs network access to BMA ArcGIS, HDX, the DuckDB extension repository, and Google Cloud Storage. No credentials are needed for these sources.

```sh
npm ci
python3 -m venv .data/map-venv
.data/map-venv/bin/pip install -r packages/bangkok-map/scripts/requirements.txt
.data/map-venv/bin/python packages/bangkok-map/scripts/context.py
npm -w @skyline-gm/bangkok-map run chunks
npm -w @skyline-gm/bangkok-map run build
npm -w @skyline-gm/bangkok-map run preview
```

The Python build caches the ArcGIS responses, HDX bbox subset and Google raster window in `.data/map-sources`. Remove that cache to fetch fresh source snapshots. `--without-google-heights` is an explicit degraded mode; the default build fails if the raster is unavailable. Generated files live in `.data/map-public/assets`; Vite copies them into `packages/bangkok-map/dist`. They are regenerated locally rather than committed. Review upstream redistribution terms, especially for the BMA layers, before publishing that directory.

## Checks and data choices

- `context.py` checks the published WGS84 zone extent, native/projected consistency, the documented EIA site, positive polygon areas, valid topology and measured ROW range. It uses DuckDB's range reads for HDX footprints and fills gaps with BMA's 2019 surveyed outlines instead of Overture. The same BMA base supplies road polygons and centrelines, waterways and MRT positions. All BMA layers used declared native EPSG:32647.
- The ROW estimate is the narrowest eligible perpendicular cross-section through surveyed road surface at three points along a centreline segment. It does not establish public boundaries or the legal ROW. Unmeasured segments have no default. For example, the local Rama IV estimate is about 21.6 m, while the Life Rama 4–Asoke EIA cites a 30 m district confirmation. Use the manual override when you have a survey.
- The skyline uses median [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/) heights from the original 2023 COG, then a surveyed height if usable, then a labeled 12 m fallback. The repository documents a 135.75 m OSM height for Life Rama 4–Asoke, corroborated by the EIA's 136.35 m roof level. Its 66 m raster median is retained as provenance and does not set the render height. This is a context correction, not a solver oracle result.
- `npm -w @skyline-gm/bangkok-map run chunks -- --verify` reopens every emitted GLB and checks Meshopt, finite vertices, the 500,000 B limit, roof-height levels, per-chunk footprint-area agreement, and manifest bounds within 1 cm. It also checks 2D geometry against five decoded GLB corners and two station anchors. The production build runs this check before packaging. Meshopt compresses local Float32 positions without additional position quantization: the output meets the size budget and preserves the small building outlines used in the area gate.

## Rule-engine handoff

The editor dispatches `plot-input` events on the map element. [`PlotInput`](src/plot.ts) is the proposed map-side contract. The zone is `null` if a plot crosses or falls outside the target polygon; an invalid plot emits `null` for the entire payload. Transit is the shortest distance from the plot to a station point in the data, and canal distance is to a surveyed canal polygon. Missing values stay `null`. `road_reference` describes a sampled cross-section and tangent, not a complete statutory frontage model. Confirm the distance origins, permitted uses, bonus eligibility and frontage geometry with the rules owner before consuming this contract for a legal calculation.

The legal document ETL supplies provenance, and this branch has no executable cited rule schema to reconcile with. The geometry solver, binding-face buffers, concepts, checklists, Smart EIA differential and bulk-height fuzzing gates remain downstream of that reconciliation. Draft plan values are not mixed into the enacted data. No public deployment is configured.
