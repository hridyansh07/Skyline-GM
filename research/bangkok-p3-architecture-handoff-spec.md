# Bangkok `พ.3` Regulatory Envelope & 3D Concept Tool — Architecture & Handoff Spec

**Control Record:** General Machines / Silicon Bricks — Generalist Assignment (48-Hour Sprint)

**Target Scope:** Single Bangkok Commercial Zone — **`พ.3`** (2013 Bangkok Comprehensive Plan, B.E. 2556)

**Runtime Target:** Browser-only, smooth on a standard/low-spec laptop (no backend compute required at runtime)

**Autonomy & Living-Spec Note:** The decisions below are **starting defaults**, not immutable mandates. If implementation surfaces a real constraint (e.g., a dataset quirk, performance bottleneck, or simpler library path), any "FOR" or "AGAINST" call can be revisited and reversed—just document the reason and trade-off so it feeds cleanly into the final One-Pager.

## 1. Control Alignment: Brief Requirements Mapped to System Deliverables

Every engineering choice in this spec maps directly to the hard constraints of the assignment brief:

| Brief Requirement                                                              | Concrete System Implementation                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Any plot shape, drawn on a map**                                             | OpenLayers 2D Canvas editor with vertex/edge snapping (`Snap` added last) and `traceSource` against real parcel/road outlines. Supports concave/irregular polygons.                                                                                                                                                         |
| **Inputs: plot, location/zone, facing road, building type**                    | User draws/edits plot on 2D map, selects facing road edge (inherits BMA ROW width or allows manual override), selects building type (e.g., Condo, Commercial/Office, Hotel), and toggles applicable FAR bonuses.                                                                                                            |
| **Accurate allowed space (every rule visibly changes it, floor areas add up)** | Pure TypeScript on-demand geometry solver: inward 2D setbacks (`clipper-lib` / `polygon-clipping`), Building Control Act Clause 44 **2:1 daylight plane** half-space clipping, FAR/OSR caps, and exact floor-plate area summation.                                                                                          |
| **At least two concept designs that fit + pass/fail checklist**                | Parametric massing generator inside the solved 3D envelope producing ≥ 2 distinct architectural options (e.g., **Option A: Podium + Tower** vs. **Option B: Mid-Rise Full-Plate / Courtyard**), each returning a live pass/fail compliance checklist (FAR, OSR, Setbacks, Max Height, 2:1 Daylight Plane, Road-Width Gate). |
| **Real 3D site (actual surrounding buildings & roads, not an empty grid)**     | Offline ETL bakes real `พ.3` surrounding buildings, roads, and transit context into local metric `.glb` skyline chunks (Meshopt-compressed) lazy-loaded by viewport `Box3`.                                                                                                                                                 |
| **Live updates, no reload, smooth on a normal laptop**                         | Event-driven Three.js rendering (0% idle GPU/CPU), pre-allocated `BufferGeometry` updated in place (`< 1 ms` solve time), and clean WebGL teardown/pause when returning to 2D.                                                                                                                                              |

## 2. Starting Decisions (FOR) — Default Path (Reversible with Evidence)

1. **Unified Metric CRS (`EPSG:32647` — WGS84 / UTM Zone 47N):**
   - All offline ETL, spatial math, setbacks, and 3D coordinates operate in meters on `EPSG:32647`, shifted to a shared local zone origin `(0, 0, 0)` for Three.js (`Float32Array` precision without WebGL jitter).
   - Avoid running area, setback, or distance calculations in Web Mercator (`EPSG:3857`).

2. **Pure TypeScript On-Demand Geometry Solver (No WASM by default):**
   - Because the surrounding skyline is baked offline into static chunks, the browser only solves **one** active plot envelope + 2 concept massings on demand.
   - `clipper-lib` / `polygon-clipping` (concave-safe 2D setbacks) + ~100-line TS 3D half-space clipper (2:1 road plane) + `earcut` (triangulation) runs in `< 1 ms` in plain JS/TS.

3. **Dual-View Split Architecture (2D OpenLayers Canvas + Standalone 3D Three.js):**
   - **2D View:** OpenLayers standard **2D Canvas** renderer (CPU-safe, avoids WebGL software-fallback cliffs on budget laptops). Handles basemap, plot drawing, vertex snapping, road selection, and 2D setback previews.
   - **3D View:** Standalone **Three.js** (`WebGL2`) viewport—_not_ a 3D slippy map. Renders the lazy-loaded static `.glb` skyline chunks + 1 dynamic pre-allocated `BufferGeometry` for the legal envelope + 1 dynamic massing group for the selected concept design.
   - **Lifecycle:** Dispose or cleanly pause the Three.js renderer when hidden; avoid running two live WebGL contexts simultaneously.

4. **Event-Driven Rendering (Zero Idle Loop):**
   - No continuous `requestAnimationFrame` spin loop. Call `renderer.render(scene, camera)` strictly on `OrbitControls` `change`, chunk load completion, or solver state updates.

5. **Offline Static Skyline Chunking (`.glb` + Meshopt):**
   - Partition the `พ.3` zone into uniform metric grid cells (e.g., `250 m × 250 m`), merge static buildings per cell, compress with `EXT_meshopt_compression` (~29 KB decoder, fast decode, stays quantized in VRAM), and emit `manifest.json` with world-space `Box3` bounds for viewport frustum lazy-loading + LRU disposal.
   - If facade textures are added later, prefer **KTX2 / Basis Universal** (stays compressed in VRAM) over WebP/PNG.

6. **Versioned Legal Rules (`2013 BCP` Baseline):**
   - Tag all rules with `effective_from` and `plan_revision` (`BCP_2013_BE2556`). Keep 2013 enacted law separate from 4th Revision (2027) draft rules.

7. **Two-Tier Differential Testing:**
   - **Tier 1 (Exact Legal Oracle):** 10–20 post-May 16, 2013 approved buildings in `พ.3` from **Smart EIA Plus** (`eia.onep.go.th`). Assert `EIA_Height <= Solver_MaxHeight` and `EIA_GFA <= Solver_MaxGFA`.
   - **Tier 2 (Bulk Fuzzing Oracle):** **Google Open Buildings 2.5D Temporal** heights overlaid across the `พ.3` sub-zone to catch missing road widths or canal setbacks (~3–5 m tolerance).

## 3. Deprioritized Paths (AGAINST) — Avoid Unless a Blocker Forces a Pivot

| Deprioritized Option                                                           | Why We Are Skipping It Initially                                                                                                                 |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Land Deeds / _Chanote_ Ingestion**                                           | Out of scope. We are evaluating regulatory buildability for arbitrary user-drawn plots, not building a legal cadastre or ownership registry.     |
| **Rust/C++ WASM Geometry Core**                                                | Overkill for single-plot on-demand solving. Adds toolchain friction and WASM ↔ JS boundary plumbing for negligible gain over pure TS (`< 1 ms`). |
| **Full 3D Slippy-Map Engines (CesiumJS / `ol-cesium` / MapLibre 3D Basemaps)** | Heavy bundle and ~250+ MB VRAM footprint from streaming 3D tiles; MapLibre `fill-extrusion` cannot render sloped 2:1 daylight planes anyway.     |
| **Draco Compression for Lazy Chunks**                                          | Larger decoder (~250–345 KB) and slower decode than Meshopt; decompresses to full float32 in VRAM.                                               |
| **Continuous 60 fps `requestAnimationFrame` Loop**                             | Burns battery and throttles integrated GPUs on normal laptops when the user is simply reading compliance tables.                                 |
| **Unversioned / Mixed Zoning Datasets**                                        | Bangkok is mid-transition (2013 BCP vs. 4th Revision). Mixing datasets corrupts differential testing against post-2013 real buildings.           |

## 4. Target Zone (`พ.3` — 2013 BCP) Statutory Baselines

- **Zone Class:** `พ.3` (Red — Commercial / _พาณิชยกรรม_, sub-zones `พ.3-1` to `พ.3-43`; strong test candidates: **Rama 9** or **Si Phraya `พ.3-25`**).
- **Base FAR:** `≤ 7 : 1` (up to `8.4 : 1` with max `+20%` FAR Bonus for public open space, stormwater detention, green building, or public parking within 500 m of mass transit stations).
- **Base OSR:** `≥ 4.5%` of total floor area (≥ 50% water-permeable).
- **Road-Width & Height Gates (Building Control Act, Ministerial Reg. No. 55):**
  - Setbacks: `1/10` of road ROW width for 10–20 m roads; `≥ 2 m` for roads `> 20 m`.
  - High-rise / large building gates: `≥ 10 m` public road ROW (and `≥ 18 m` for `≥ 30,000 m²` GFA).
  - **Clause 44 (2:1 Daylight Plane):** Max height at any point `≤ 2 ×` perpendicular horizontal distance to the _opposite_ boundary of the nearest public road.
  - Secondary checks: `6 m` canal/waterway setback (Section 50) and `6 m` fire-truck perimeter clearance for high-rise/large buildings.

## 5. Data Sources & Offline ETL Contract

| Layer                              | Source / Endpoint                                                                                                     | Format & ETL Handling                                                                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Zoning (`พ.3-x`)**               | BMA CPUD (`cpudgiportal.bangkok.go.th`)                                                                               | Export GeoJSON/GeoPackage; clip to target `พ.3-x` sub-zone.                                                                                                                                     |
| **Road ROW Widths & 1:1,000 Base** | BMA GIS REST (`bmagis.bangkok.go.th/arcgis/rest/services?f=pjson`, `cpudgiportal.bangkok.go.th/arcgis/rest/services`) | Query via bbox (`f=geojson`). Compute perpendicular ROW `width_m` from opposing road-edge lines. **Check for legacy `Indian 1975` (`EPSG:24047`) datum and transform cleanly to `EPSG:32647`.** |
| **Building Footprints**            | HDX OSM Thailand GeoParquet (`data.humdata.org/dataset/hotosm_tha_buildings`) + Overture Maps                         | Range-read `bbox(พ.3-x) + 500 m` buffer. Fuse missing outlines.                                                                                                                                 |
| **Transit & Waterways**            | OSM Overpass API / BMA GIS layers                                                                                     | BTS/MRT stations (for 500 m FAR-bonus radius) + canal edges.                                                                                                                                    |
| **Context Heights (Bulk)**         | Google Open Buildings 2.5D Temporal (HDX GeoTIFF)                                                                     | Sample median height onto each context building footprint for 3D skyline extrusion.                                                                                                             |
| **Differential Test Oracle**       | Smart EIA Plus (`eia.onep.go.th`)                                                                                     | Manually extract 10–20 post-2013 `พ.3` buildings (site area, ROW width, GFA, height, floors, OSR, FAR bonus) into `tests/fixtures/eia-p3-oracle.json`.                                          |

### Offline ETL Outputs (Static Assets Served to Browser)

1. `assets/2d/zone-context.fgb` (or compact GeoJSON): `พ.3` boundary, road ROW segments with `width_m`, transit points, canal edges, and building footprints in `EPSG:32647`.
2. `assets/3d/manifest.json` + `assets/3d/chunks/chunk_x_y.glb`: `250 m × 250 m` Meshopt-compressed static skyline chunks shifted to local origin `(0, 0, 0)`.

## 6. Static 3D Chunk Generation & Map Verification Strategy

### How Static 3D Chunks Are Built (Offline Script)

A single local build script (Node/TS with `earcut` + `@gltf-transform/core`, or Python with `shapely` + `trimesh` + `gltfpack`) generates the static 3D site:

1. **Origin Shift:** Compute the centroid `(origin_e, origin_n)` of the target `พ.3` sub-zone in `EPSG:32647` and save it in `manifest.json`. Subtract `(origin_e, origin_n)` from every building and road vertex so all 3D coordinates sit near `(0, 0, 0)`.
2. **Grid Assignment:** Assign each context building footprint to a `250 m × 250 m` cell `(cx, cy)` based on its centroid (`Math.floor(localX / 250)`, `Math.floor(localY / 250)`).
3. **Extrusion & Axis Swizzle:** Extrude each 2D footprint from `z = 0` to its sampled `height_m` (fallback default e.g. `12 m` if missing). Swizzle `(easting, height, -northing)` for Three.js Y-up space, generate flat face normals, and merge all buildings in cell `(cx, cy)` into one geometry (plus an optional flat road-ribbon mesh at `y = 0.05` so roads read clearly).
4. **Export & Compress:** Write `chunk_cx_cy.glb`, run `gltfpack -i raw.glb -o chunk_cx_cy.glb -cc` (or `gltf-transform meshopt`) to apply `EXT_meshopt_compression`, and record `{ id, file, box3: [minX, minY, minZ, maxX, maxY, maxZ], buildingCount, byteSize }` in `manifest.json`.

### How 2D & 3D Maps and Chunks Are Verified (Beyond Eyeballing Google Maps)

Verification is split into **automated programmatic checks** (run in the ETL/build script) and **targeted visual spot-checks** (using Google Maps / Street View):

1. **Automated 2D Spatial & Datum Sanity Checks:**
   - **Datum Shift Guard:** Assert all `พ.3` geometries fall inside the expected `EPSG:32647` bounding box for the target Bangkok district. An un-transformed `Indian 1975` layer shifts by ~300–500 m and fails this check immediately.
   - **Topology & Attribute Checks:** Assert `ST_IsValid` / zero self-intersections, non-zero polygon areas, and realistic road ROW widths (`3 m <= width_m <= 60 m`).
2. **Automated 3D Chunk & Geometry Checks:**
   - **Manifest Integrity:** Parse every `.glb` in CI/build, assert zero `NaN`/`Infinity` vertices, verify `manifest.json` `Box3` bounds match actual mesh bounds within `1 cm`, and enforce a per-chunk size budget (e.g., `< 500 KB` compressed).
   - **Area & Height Conservation:** Sum the top-cap triangle areas of extruded buildings in each chunk and assert they match the source 2D GeoJSON footprint areas within `0.1%`.
3. **Automated 2D ↔ 3D Coordinate Sync Check:**
   - Sample 5–10 known anchor points (e.g., road intersections and building corners) in `EPSG:32647`. Assert that converting them to OpenLayers 2D canvas coordinates and Three.js local `(e - origin_e, 0, -(n - origin_n))` lands on the exact same feature—catching axis flips or mirrored North/South bugs before rendering.
4. **Targeted Visual Spot-Check (Google Maps / Street View):**
   - Do _not_ manually verify every street. Instead, pick **3–5 anchor landmarks** in your `พ.3` sub-zone (a major arterial intersection, a BTS/MRT station, and 2–3 towers from your Smart EIA oracle) and visually compare your 2D + 3D views side-by-side against Google Maps 3D / Street View to confirm orientation, road frontage alignment, and believable skyline proportions.

## 7. Three.js Dynamic Envelope Data Contract

The single dynamic envelope and concept massings write into pre-allocated `BufferGeometry` attributes (swizzled to Three.js Y-up: `(easting, z, -northing)`):

- `position`: `Float32Array` (`itemSize: 3`) — local meters relative to zone/plot origin.
- `normal`: `Float32Array` (`itemSize: 3`) — flat face normals (non-indexed vertices for crisp 90° walls and 2:1 cut planes).
- `color`: `Uint8Array` (`itemSize: 3`, `normalized: true`) — per-face RGB encoding the binding constraint (e.g., 2:1 daylight plane vs. setback vs. height cap).
- Update via `geometry.setDrawRange(0, activeVerts)` and `attr.addUpdateRange(0, activeVerts * 3)` with `DynamicDrawUsage`.

## 8. Parallel Workstream Interfaces & Reconciliation Gate

To keep parallel threads decoupled while avoiding integration drift:

1. **Thread A — PDF-to-Decision-Tree ETL (In Progress):**
   - **Output Contract:** Emits a versioned JSON rule schema (`rules/bcp-2013-p3.json`) mapping `(zone_code, building_type, road_row_m, transit_dist_m, bonus_flags)` → `{ max_far, min_osr_pct, setbacks_m, max_height_m, daylight_slope, high_rise_allowed, citations[] }`.

2. **Thread B — Antigravity Map & 3D Implementation (Consumes This Spec):**
   - **Phase 1 (Immediate):** Run offline DuckDB/`ogr2ogr` ETL for the chosen `พ.3` sub-zone → run automated 2D datum/topology verification → emit `assets/2d/zone-context.fgb`.
   - **Phase 2 (Immediate):** Build OpenLayers 2D Canvas map (render context, draw/snap/edit arbitrary plot, select facing road, spot-check 3–5 landmarks against Google Maps).
   - **Reconciliation Gate (Sync Point between Thread A & Thread B):** Freeze the exact TypeScript interface between `rules/bcp-2013-p3.json` and the map engine's plot/road/transit query output. Verify that every spatial input required by the decision tree (e.g., facing road ROW width, nearest transit distance, canal proximity) is actually produced by the 2D map, and every geometric output required by the solver (setbacks, slope, FAR/OSR caps) is returned by the rules engine.
   - **Phase 3 (Post-Reconciliation):** Wire the pure TS geometry solver + ≥ 2 parametric concept design generators + pass/fail checklist against the reconciled rule schema.
   - **Phase 4 (Post-Reconciliation):** Run the static `.glb` chunk builder + automated chunk verification, mount the standalone Three.js 3D viewport, run Smart EIA differential tests, and deploy the public link.
