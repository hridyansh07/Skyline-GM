# Bangkok พ.3-27 map and skyline

This package builds a local, browser-only site study from the enacted 2013 BMA map. It covers the Rama IV / Khlong Toei sub-zone around the documented Life Rama 4–Asoke site. The 2D view edits one plot and reports spatial inputs. The 3D view shows surveyed and estimated context, not a legal envelope.

## Build from the repository root

Use Node 22.12+ and pnpm 10. The build reads the committed snapshot and rule bundle; it does not fetch map data.

```sh
pnpm install --frozen-lockfile
pnpm map:build
pnpm --filter @gm-bangkok/map run preview
pnpm map:reference
```

The [asset manifest](public/assets/snapshot.json) records byte hashes, data sources and the UTC dates of their original cached responses. Vite verifies all committed snapshot files and the pinned rule bundle before packaging them. The browser checks the context hash before drawing and the SDK checks the content-hashed rule bundle before evaluating.

To intentionally refresh the snapshot, install `scripts/requirements.txt` into a Python 3.12+ environment, run `scripts/context.py`, then run `pnpm map:chunks`. These offline-build tools stage output under `.data/map-public/assets`; missing caches require network access and will fetch from the sources. Copy reviewed output to `public/assets`, refresh the per-file manifest from the cached source dates, and commit both together. Neither the normal build nor the app runs the ETL.

Data credits: Bangkok Metropolitan Administration (CPUD zoning and base layers; redistribution terms to confirm); © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, distributed by HOT through [HDX](https://data.humdata.org/dataset/hotosm_tha_buildings); Google Open Buildings 2.5D Temporal heights (CC BY 4.0). Confirm applicable terms and add visible map attribution before public deployment.

## Checks and data choices

- `context.py` checks the published WGS84 zone extent, native/projected consistency, the documented EIA site, positive polygon areas, valid topology and measured ROW range. It uses DuckDB's range reads for HDX footprints and fills gaps with BMA's 2019 surveyed outlines instead of Overture. The same BMA base supplies road polygons and centrelines, waterways and MRT positions. All BMA layers used declared native EPSG:32647.
- The ROW estimate is the narrowest eligible perpendicular cross-section through surveyed road surface at three points along a centreline segment. It does not establish public boundaries or the legal ROW. Unmeasured segments have no default. For example, the local Rama IV estimate is about 21.6 m, while the Life Rama 4–Asoke EIA cites a 30 m district confirmation. Use the manual override when you have a survey.
- The skyline uses median [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/) heights from the original 2023 COG, then a surveyed height if usable, then a labeled 12 m fallback. The repository documents a 135.75 m OSM height for Life Rama 4–Asoke, corroborated by the EIA's 136.35 m roof level. Its 66 m raster median is retained as provenance and does not set the render height. This is a context correction, not a solver oracle result.
- `pnpm map:chunks --verify` reopens every emitted GLB and checks Meshopt, finite vertices, the 500,000 B limit, roof-height levels, per-chunk footprint-area agreement, and manifest bounds within 1 cm. It also checks 2D geometry against five decoded GLB corners and two station anchors. The production build runs this check before packaging. Meshopt compresses local Float32 positions without additional position quantization: the output meets the size budget and preserves the small building outlines used in the area gate.

## Views

- The app opens on the **3D skyline**. Choosing a plot tool opens the 2D map; plot tools and the `plot-input` event are unchanged.
- **Sun and shadows** casts building shadows for summer and winter at the same Bangkok clock time, in rust and navy, with a sky chart of both sun paths. Each season is its solstice (21 June, 21 December), which brackets the sun's yearly range: in summer the noon sun stands about 80° high in the north, in winter about 53° in the south. Each season can be hidden. The play button runs one day from 06:00 to 19:00 and stops; shadows fade in after the opening rise. On software WebGL (SwiftShader) the skyline renders without MSAA, because stencil-tested shadows do not draw into a multisampled buffer there.
- Landmarks are **locked**: a brass outline and padlock in 2D and 3D, and a read-only chip in the sidebar. Life Rama 4–Asoke is **verified**: its card replays the golden fixture's approved design through the pinned rule bundle and lists each EIA figure beside the engine's value, with rule and PDF page. The card reads the figures from `packages/engine/golden/life-rama4-asoke.json`; it does not copy them.
- MRT stations use a generic metro icon. One palette (`src/palette.ts`, mirrored in `style.css`) gives each hue one meaning: teal plot, terracotta zone, indigo transit, brass landmarks, amber frontage.
- `src/massing.ts` builds an illustrative massing per building type (condominium, office, hotel) in the skyline's local metres with its base at y = 0, ready to place with `local()`. The sidebar previews all three on one envelope; they show typology, not a design or legal limit.

- **Height plane.** With a drawn plot and a picked facing road, the skyline grows the MR 55 cl.44 plane over the plot: 2 m of height per metre from the road's opposite boundary, with a rung every 20 m. The verified card's button flies to Life Rama 4–Asoke and shows the plane from Rama IV at the fixture's 30 m confirmed ROW, with the tower's room under it at its corner nearest the road. It uses one road and the approximate near edge, ignores cl.45/46 and other roads, and is not an evaluated envelope.

## Plot definition tools

- **Chain footprints** uses mapped building outlines as proxies because the snapshot has no deed boundaries. Click inside an outline to start, then click adjoining outlines. Their geometric union must be one continuous polygon with no holes. An edge or an overlap can join footprints, but a point contact or a gap cannot. The tool refuses a union that overlaps a surveyed road surface or contains part of a mapped road centreline. Refusals leave the current plot unchanged. `Undo last` removes the last accepted footprint.
- Chain mode reports each mapped road with estimated frontage against the **outside boundary of the union**. It looks for outward-facing edges near and aligned with the estimated road edge, groups named segments by mapped name and unnamed parts by source feature, and keeps the longest continuous frontage per road. It records corner pairs when frontage approaches the same plot corner from different sides, regardless of measured ROW. Orange strokes show the contributing road-edge estimates. These are candidates for survey confirmation, not legal frontage or public-access determinations.
- **Dot grid** joins the visible dots with straight segments. Click the first dot to close, or `Undo last` to adjust the draft. The grid is aligned to UTM 47N and shows fewer dots when zoomed out; zoom in for a spacing down to 1 mm, the snapshot's finest geometry quantization. This is coordinate precision, not survey accuracy. Dot snapping ignores the basemap and refuses self-intersecting or zero-area outlines without losing the draft.

Both tools emit the closed UTM ring in `plot-input.detail.plot_utm` and the input method in `detail.definition`. Chain definitions also carry the original footprint IDs, grouped road segment IDs, approximate contact spans and corner-pair IDs. The event leaves `detail.sdk` null for these two tools. Use **Draw plot** for the existing SDK workflow.

## Rule-engine handoff

For **Draw plot**, the map element's `plot-input` event includes `detail.sdk` for valid plots wholly inside enacted พ.3-27. `sdk.preview` has the derived plot data and candidate roads. Call `await sdk.evaluate({ design, overrides })` to get `{ input, provenance, evaluation }` from the in-browser SDK. Supply the building dimensions and optionally a closed UTM 47N footprint and roof coordinates. The footprint supplies plan area, setbacks and pair dimensions; roof coordinates supply distances to the candidate roads. Surveyed values can replace those measurements. Building floor area, height, storeys, open space and retention are design inputs; the editor does not invent them. The existing bonus flags do not imply design retention or earn unmapped bonuses.

- The adapter uses the same UTM 47N snapshot features as the renderer. It approximates road edges with piecewise centreline offsets from the sampled road-surface cross-section. For frontage it looks for outward-facing site edges within 2 m of the approximate road edge and within 30° of its direction. It uses the longest continuous frontage on each road. Segment aliases can be adjusted by feature ID. Check mapped candidates against a survey, especially where the road is curved, its near line is asymmetrical, or a centreline runs alongside an alley or driveway the map cannot classify.
- ROW defaults to the narrowest measured `width_m` on the adjacent segments of the grouped road. `bma_width_m` remains separate, including when absent or disputed. An unmeasured road requires a manual ROW. A manual ROW does not move an already sampled near edge; when no sample exists, the adapter uses half the confirmed ROW as an approximate centreline offset. Use the per-road overrides for legal distances, status, frontage and inclusion. A BMA attribute can help identify an unmeasured candidate but never fills the SDK's ROW field.
- Road status starts `unknown`. A nearby mapped junction proposes an onward ROW, but `connectsToRow` stays `null` until the caller confirms continuous public access. Station distance is to a station **point**, not the platform edge specified in cl.37; use a confirmed platform distance for tier conclusions. The snapshot does not establish any ≥80 m road exception; provide confirmed road/access dimensions if relevant.
- For cl.46 the adapter looks for road contacts meeting at a plot corner. For cl.45 it looks for contacts on opposite-facing plot edges with overlapping spans. If more than one pair could apply, the SDK's single-pair fields require a confirmed pair or explicit `null`. The adapter emits a validation issue rather than picking a favorable road. Unknown public status remains the SDK's two-case calculation.
- Green area defaults to actual floor area. Condo maps to `Use.Condominium`; hotel and office map to `Use.Other`, and the separate hotel and office use prohibitions remain `not-evaluated`. No rule, engine input, or golden expectation changes here.

`pnpm map:reference` compares a visibly plausible drawn Life site proxy, its mapped OSM footprint and the unchanged Life EIA fixture. The snapshot has neither deed nor roof geometry. The script flags the GIS/EIA discrepancies and separately replays the EIA measurements, changing only Rama IV's ROW between the control and the 181.18 m case. Knightsbridge (พ.3-31) and Niche Pride (พ.3-6) are outside the map's พ.3-27 coverage. The geometry solver, results UI and design generators remain downstream.
