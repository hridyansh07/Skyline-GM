# Reference buildings (ground truth for the rule engine)

Each approved building is a test case. Our rules must reproduce the limits that the consultant calculated and the government approved.

## 1. Life Rama 4–Asoke (AP): fully documented

- **Source:** ONEP Smart EIA, record id 10223, report no. 15250.
  - Approval letter ทส 1010.5/9696, dated 2021-07-08 (approved under the 2013 plan).
  - Full report: https://eia.onep.go.th/services/web//doc/download-eia?id=10223 (2.1 GB PDF; partly a text layer, partly scans).
  - Approval letter PDF: https://eia.onep.go.th/services/web//doc/download-eia-approval?id=10223 (scanned).
- **BMA zoning confirmation letter:** กท 1706/2753, dated 2020-11-30 (report appendix 1). It confirms the land-use check and the FAR-bonus calculation.
- **Location:** Rama 4 Rd, Khlong Toei. About (100.5617, 13.7201). Zone **พ.3-27**.
- **Site and use**

  | Item     | Value                                                                                                    | Report page     |
  | -------- | -------------------------------------------------------------------------------------------------------- | --------------- |
  | Land     | 5-2-7.5 rai = **8,830 m²** (43 deeds)                                                                    | p2-40 (pdf 328) |
  | Building | 1 tower, **39 floors + 1 basement**; high-rise and extra-large                                           | p2-48           |
  | Units    | 1,239 (1,237 residential + 2 commercial); 496 parking spaces                                             |                 |
  | Road     | Rama 4, ROW **30.00 m** (district letter กท 7203/2062, 2019-04-11). The BMA ROAD_BMA layer also says 30. | p2-55           |
  | Transit  | Within 500 m of MRT Queen Sirikit National Convention Centre                                             | p2-44 (pdf 332) |

- **Rule checks**

  | Rule                       | Source                                                                                                                                                                                                              | Required                                                                                          | Design                                                     | Report page              |
  | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------ |
  | FAR                        | 2013 plan, พ.3 clause                                                                                                                                                                                               | ≤ 7:1 → 61,810 m²                                                                                 | 73,721.50 m² = **8.35**                                    | 2-40                     |
  | FAR bonus                  | 2013 plan, clause 55 (rainwater retention): 1 m³ per 50 m² of land = +5%, proportional, max +20% (combined cap in clause 57)                                                                                        | +20% → max **8.4**. Needs 706.4 m³ for the full 20%; 680.66 m³ for the 19.27% used                | 714 m³ retention tank                                      | 2-40                     |
  | OSR                        | 2013 plan, พ.3                                                                                                                                                                                                      | ≥ 4.5% of total floor area                                                                        | 6,182 / 73,721.5 = **8.39%**                               | 2-41                     |
  | Green permeable area       | 2013 plan                                                                                                                                                                                                           | ≥ 50% of the _minimum_ open space, computed on base floor area (61,810 × 4.5% × 50% = 1,390.7 m²) | 3,068.54 m²                                                | 2-41                     |
  | Open space, % of land      | BMA Building Control Ordinance 2544 clause 52(1), condo                                                                                                                                                             | ≥ 30% of land                                                                                     | 70.01% (footprint 2,648 m²)                                | 2-47                     |
  | Open space, % of land      | MR 33 clause 6(1), as amended by MR 50                                                                                                                                                                              | ≥ 30%                                                                                             | 70.01%                                                     | 2-47                     |
  | Condo size vs road/transit | 2013 plan, พ.3 prohibited use (9): over 5,000 m² prohibited, except (ก) 5,000–10,000 m² on a road ROW ≥ 16 m or within 500 m of a station, and (ข) over 10,000 m² on a road ROW ≥ 30 m or within 500 m of a station | (ข)                                                                                               | 73,721.5 m², road 30 m and near MRT                        | 2-44                     |
  | Height vs road             | MR 55 clause 44: height at any point ≤ 2 × horizontal distance from that point, measured perpendicular to the **opposite** boundary of the nearest public road                                                      | (30 + 60.59) × 2 = **181.18 m**                                                                   | +136.35 m (heli-deck level)                                | 2-48, 2-49 (pdf 336–337) |
  | Setback from boundary      | MR 33 clause 4: the outer edge of a high-rise or extra-large building must be ≥ 6 m from neighbours' land and from public roads                                                                                     | ≥ 6 m                                                                                             | N 7.69–9.73; S 12.40–60.59; E 6.33–11.37; W 20.95–21.52 m  | 2-50 (pdf 338)           |
  | Road frontage              | MR 33 clause 2: over 30,000 m² needs ≥ 12 m of frontage on a public road with ROW ≥ 18 m, continuous to another road with ROW ≥ 18 m                                                                                | 12 m on an 18 m road                                                                              | 12.19 m on Rama 4 (30 m), which connects to Ratchadaphisek | 2-54                     |
  | Frontage open space        | BMA ordinance clause 52(6): open space along 1/6 of the building perimeter                                                                                                                                          | 334.32 / 6 = 55.72 m                                                                              | 12 m wide × 57.0 m long                                    | 2-55                     |
  | Underground tank setback   | Civil and Commercial Code s.1342                                                                                                                                                                                    | ≥ 1 m                                                                                             | 2.92 m and 4.20 m                                          | 2-54                     |

- **Physical check:** OSM way 1249861556 has 39 levels and a height of 135.75 m, which matches the approved 136.35 m. The OSM footprint is 2,801 m² against 2,648 m² approved (6% off). Measured from OSM, the tower is 52 m from the Rama 4 boundary; the official figure is 60.59 m, so OSM is about 8.6 m short.

## Lessons for the engine

1. The **GIS FAR (7) is the plan's stated cap.** Bonuses under clauses 51–56 raise it by at most +20% combined (clause 57). Max FAR is therefore 8.4 in พ.3.
2. **OSR is computed on actual total floor area, bonus included.** The green-area minimum uses the _base_ floor area.
3. **The height rule is a sloped plane, not a flat cap.** Each point of the building is checked against 2 × its distance to the opposite road boundary. The consultant uses the _narrowest_ ROW along the frontage.
4. **Four laws stack:** the 2013 plan, MR 55, MR 33/50 (high-rise and extra-large buildings) and the BMA Building Control Ordinance 2544. All apply, and the strictest binds.
5. The consultant restating each clause next to approved numbers is an **independent translation check** of our rule text.

## 2. Knightsbridge Prime Onnut (Origin): documented

- **Source:** ONEP EIA record id 8058, report 11880, approved 2018-03-30 (ทส 1009.5/4174). Full report: https://eia.onep.go.th/services/web//doc/download-eia?id=8058 (387 MB, with a text layer). Page numbers below are PDF page / report page.
- **Zone:** พ.3-31. Road: Sukhumvit 77 (On Nut). Actual ROW in front of the project is **21.47–21.60 m**. The BMA ROAD_BMA layer gives 23 / 25 / 30 m for nearby segments, so **the GIS ROW is wrong here**. A 1.96–2.21 m public lane runs along the back of the plot.
- **Land:** 2-1-72 rai = **3,888 m²** (9 deeds). Footprint 1,074.46 m² (BCR 27.64%).
- **Building:** 47 floors, 600 units + 1 shop. Roof deck +156.05 m; top floor **+157.55 m**. Floor-to-floor 3.30 m.
- **FAR:** 32,463.46 m² = **8.35**. Base is "not over 7:1" (27,216 m²); the rainwater-retention bonus under clause 55 applies. (pdf 196–197 / 2-17, 2-18)
- **OSR:** 8.67% against a minimum of 4.5% (1,460.86 m²). Open space is 72.36% of land against a minimum of 30%. Green area 1,260.63 m² against a minimum of 730.43 m².
- **Condo size rule:** พ.3 (9)(ข) applies: over 10,000 m² needs a road ≥ 30 m _or_ a site within 500 m of a station. Sukhumvit 77 is only 21.5 m, so the project **qualifies through BTS On Nut**. That makes it a test of the transit exception. (pdf 201)
- **Height:** the consultant cites the **BMA Building Control Ordinance 2544, clause 49**: the same 2× rule as MR 55 clause 44, plus a provision that within 100 m of a road ≥ 80 m wide, the widest road is used. The check is made against Sukhumvit 77 (21.47–21.60 m). (pdf 208 / 2-29)
  - Section drawing A0.04.1 (pdf 211 / 2-32) shows the 1:2 plane starting at the opposite road boundary.
  - The tower's **nearest wall is 43.04 m** from the plot boundary (pdf 212 / 2-33). The tower is long and runs away from the road; its highest parts sit further back, under the plane.
  - OSM measured 31 m to the road edge, about 12 m short.

## 3. Niche Pride Taopoon-Interchange (Sena): documented

- **Source:** ONEP EIA record id 8134, report 11986, approved 2018-04-10 (ทส 1009.5/4696). Full report: https://eia.onep.go.th/services/web//doc/download-eia?id=8134 (411 MB, **all scanned**). The first ~200 pages are the measures; chapter 2 starts at about pdf 242.
- **Zone:** พ.3-6; the draft plan maps it to พ.8-2 (FAR 10). Road: Pracharat Sai 2, ROW 25.00 m (matches the BMA GIS). MRT Tao Poon interchange.
- **Land:** 3-1-64.1 wa = **5,456.4 m²**. Footprint 1,916 m²; open space 3,540.4 m².
- **Buildings:** a 38-floor tower, roof about **+134.20 m** (top +136.80), and a separate 2-storey building (pdf 254 / 2-13).
- **FAR:** 45,795 m² = **8.39**. Base 7 → 38,194.8 m². The clause 55 bonus needs at least 436.5 m³ of retention for +20%; the design provides 453 m³. The maximum is 45,833.76 m² = **8.4**. BMA City Planning Dept letter in appendix ก.2.1. (pdf 282–283 / 2-41, 2-42)
- **Height:** section figure 2.3-36 (pdf 312 / 2-71) shows the 1:2 plane from the opposite boundary of Pracharat Sai 2.
  - Dimensions along the section: road 25.00 | 8.39 | 10.09 | grid A | 8.79 | 8.54 | 3.10 | 6.87.
  - The tower slab starts at grid A, **18.48 m** from the plot boundary.
  - The tower **steps back above +77.40 m** so that it stays under the plane.
  - OSM measured 9 m from the road edge, because the OSM outline merges the podium and the tower.

## Resolution of the 2-of-3 "height failures"

The rule (MR 55 clause 44 / BMA ordinance clause 49) is correct. Our test was wrong, in three ways:

1. **We applied the height as a flat cap** across the whole footprint. The law checks _every point_ against a sloped plane, so towers step back, or put their tallest part furthest from the road.
2. **OSM footprints and distances are off by 8–12 m** and merge podiums with towers.
3. **The BMA GIS road width can be wrong:** Knightsbridge is 21.5 m in reality vs 23–30 m in the GIS.

**For the engine:** model height as a sky-exposure plane from the opposite road boundary, rising 2:1. Treat GIS ROW as a default the user can override.

## FAR across all three (independent consultants, each with a BMA confirmation letter)

| Project                   | Land m² | FAR area m² | FAR  | Bonus route             |
| ------------------------- | ------- | ----------- | ---- | ----------------------- |
| Life Rama 4–Asoke         | 8,830   | 73,721.50   | 8.35 | cl.55 retention, 714 m³ |
| Knightsbridge Prime Onnut | 3,888   | 32,463.46   | 8.35 | cl.55 retention         |
| Niche Pride Taopoon       | 5,456.4 | 45,795      | 8.39 | cl.55 retention, 453 m³ |

All three state the base as "not over 7:1" and cap the bonus at +20%, giving **8.4**. All three cluster just under 8.4. The effective maximum in พ.3 is 8.4, not open-ended.
