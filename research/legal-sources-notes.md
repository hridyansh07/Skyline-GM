# Legal sources: verification notes (Claude Code session, 2026-12-08)

## MR 58 (B.E. 2546): Royal Gazette original located

- URL: https://www.ratchakitcha.soc.go.th/DATA/PDF/2546/A/013/6.PDF (legacy path; vol 120 part 13 ก p.6, 3 pages, dated 9 Jan 2546, published 13 Feb 2546).
- The new gazette search (ratchakitcha.soc.go.th/documents/…) does not index it; the ETL worker marked it UNVERIFIED. Plain curl gets 403 on every gazette URL (bot protection), so a browser-like client is required.
- Content: adds para 3 to MR 55 cl.38 and para 4 to cl.39, exempting warehouses and factories inside IEAT industrial estates (10 m setback only on sides facing land outside the estate). **No effect on condos in พ.3**; kept in the amendment chain.

## The 2013 plan was amended in 2026 (missed in earlier research)

- BMA Ordinance "ข้อบังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๖๙", signed 18 Feb 2569 by Governor Chadchart, Royal Gazette vol 143 special part 66 ง pp.40–45, 13 Mar 2569. In force from 14 Mar 2569 (day after publication). Issued under Town Planning Act 2562 s.33 and s.111 para 2.
- Gazette file: https://ratchakitcha.soc.go.th/documents/108120.pdf. The ASA copy (cpa/bb69-bma.pdf) is **byte-identical**: sha256 843e7c901bd61fb9c4123c7331e7926fac2297485898de8abab1b0abc8c23c1c for both.
- What it changes (read by macOS Vision OCR of the gazette pages, cross-checked against the decoded text layer):
  - Ord. cl.3–5 and 17–18: replace item (ก) of (1), para 2, of plan cl.9, 10, 11, 29, 30 (factory exceptions).
  - Ord. cl.6–16: replace item (1), para 2, of plan cl.12–22 (factory prohibition). **Plan cl.20 = พ.3** (cl.18–22 = พ.1–พ.5). For พ.3 the new text: all factories prohibited except listed types that cause no nuisance or pollution with operating area ≤ 500 m², plus factory type 90 (state-run water supply).
  - Ord. cl.19: new plan cl.33/1. State, state-supervised and state-subsidised medical and public-health land uses are exempt from plan cl.8–32.
  - Ord. cl.20–21: annex factory list: adds type 90 (water supply, state only) and replaces 76(1) (rail, tram and cable-car vehicle building and repair, state only, in specific ย.3/5/6/7 and พ.2-2 areas).
- **Impact on the engine:** nothing changes for condo size tiers, FAR, OSR, bonuses or setbacks, so the three golden buildings stand. The engine should cite "2013 plan as amended by BMA Ordinance 2569". The factory rule in พ.3 and the new cl.33/1 exemption apply if those building types are ever in scope.

## AI failure observed: OCR invented text

- Firecrawl's PDF parser on 108120.pdf returned partly fabricated Thai, including a sentence about the Amazon rainforest and a "Wiki film project" row in the factory table. The PDF's own text layer is unusable: a broken font encoding, where digits map `^`=0, `_`=1, `` ` ``=2, a–g=3–9.
- Rule: never take legal text from an LLM- or ML-based parser without a second independent read. Here the second read was Vision OCR, checked against the decoded clause numbers from the text layer.

## Independent check of the ETL manifest (2026-12-08 17:50 IST, before the worker's final run)

- Manifest: generated 11:55Z, 62 files. Every local file in .data/legal re-hashed and matched its manifest sha256 (62/62).
- Fresh downloads through a different client (Firecrawl, not the worker's Chrome), with matching sha256:
  - MR 58, legacy gazette path: 3ba4b33af71be03c… = manifest `mr58`.
  - BMA Ordinance 2569, gazette 108120.pdf: 843e7c901bd61fb9… = manifest `plan2556-bma2569` (and the byte-identical ASA copy).
  - Town Planning Act 2562, legacy T_0027.PDF: 10d509630f7a9d53… = manifest `tpa2562`. The new /documents/17082728.pdf route serves the same bytes.
- Printed page headers (Vision OCR) vs manifest citations: MR 55 (117/75 ก/p16/7 Aug 2543), MR 68 (137/98 ก/p21/3 Dec 2563), BMA BCO 2544 (118/special 75 ง/p18/3 Aug 2544) all match.
- MR 33: OCR reads the volume as 104, 105 or 108 depending on scale. Viewing the rendered header shows ๑๐๙ = 109, which matches the gazette index and the year arithmetic (B.E. 2535 → vol 109). The manifest's 109 is correct. Nit: the printed header says ตอนที่ ๑๑ while the index says ๑๑ ก; the manifest still records "matches".

## Pre-read for the rule thread's held questions (2026-12-08 20:10 IST, Claude Code session)

- **MR 68 cl.3** (gazette vol 137 part 98 ก p.21, 3 Dec 2563) adds para 3 to MR 55 cl.44: "ในกรณีที่อาคารนั้นมีสิ่งที่สร้างขึ้นอย่างอื่นเป็นอาคารตามกฎหมายว่าด้วยการควบคุมอาคาร ตั้งอยู่บนหลังคา ดาดฟ้า หรือส่วนหนึ่งส่วนใดของอาคารด้วย ไม่ต้องนำความสูงของสิ่งที่สร้างขึ้นอย่างอื่นนั้น มาคิดรวมเป็นความสูงของอาคาร". In short: other structures that are themselves "buildings" under the Act (e.g. signboards, telecom towers) standing on the roof, roof deck or any part of a building do not count towards its height for the cl.44 plane. It only relaxes the rule. Knightsbridge and Niche Pride (2018) were approved before it and Life (2021) after; none of the golden values changes.
- **Plan cl.36** (pdf p.72–73): uses allowed only by a road-width exception (e.g. the พ.3 condo tiers) need the plot to have one side at least as wide as the tier fronting a _listed_ public road of that ROW, running continuously to another public road, with the plot within a set distance of the road edge:
  - ≥10 m road: 12 m frontage, connecting roads ≥10 / ≥8 m, within 200 m;
  - ≥12 m road: 12 m frontage, connecting roads ≥12 / ≥8 m, within 200 m;
  - ≥16 m road: 16 m frontage, connecting roads ≥16 / ≥12 m, within 300 m;
  - ≥30 m road: 30 m frontage, connecting roads ≥30 / ≥16 m, within 500 m.
    For planned ก/ข road widenings, the _planned_ ROW line is the road boundary for building lines and distances under building-control law.
  - **Consequence:** Life fronts Rama 4 (30 m) with only 12.19 m, so the road route fails cl.36(4). Life, like Knightsbridge, qualifies through the 500 m station route. Rama 4's planned ก/ข status should be checked, because it would move the height-plane baseline.
- **Plan cl.37:** the 500 m is measured from the station _platform boundary_ (แนวเขตชานชาลา), not from the station centre.
- **Green-area basis:** Life computes the minimum on base floor area (61,810 × 4.5% × 50%); Knightsbridge uses actual floor area (32,463.46 × 4.5% × 50% = 730.43). The law text decides; record both consultant bases as a documented discrepancy (both pass either way).

## Q4 recheck: road widths and the plan's annex road lists (Claude Code, 2026-12-08)

Source: `.data/legal/plan2556.pdf` (sha256 ee6ae444…), text layer. ำ is written as ํ + า in that layer and is folded before matching.

- The cl.36 road lists are annex items 11–14 of the land-use annex:
  - 11: 10.00–11.99 m (p.221);
  - 12: 12.00–15.99 m (p.224);
  - 13: 16.00–29.99 m (p.225);
  - 14: ≥ 30.00 m (p.230).
- **Rama 4 appears once**, in list 13 (16.00–29.99 m), p.227, item (๗๑): "ถนนพระรามที่ ๔ เริ่มต้นจากถนนเจริญกรุงถึงสะพานเจริญสวัสดิ์". That is only the western segment, around Hua Lamphong. The Asoke/QSNCC segment where Life stands is in **no** list. The rule thread's claim that "the annex lists Rama 4 at 16–29.99 m" is true for that one segment only.
- **Sukhumvit 77 (On Nut)** appears once, in list 14 (≥ 30 m), p.230, item (๑): "ซอยสุขุมวิท ๗๗ (ถนนออนนุช) เริ่มต้นจากคลองหนองบอนถึงคลองตะเข้ขบ". That is a named segment too. Whether Knightsbridge (near BTS On Nut) falls inside it is not verified; that needs a map.
- **Rama 4 is not a planned widening:**
  - In the transport annex (p.250 onwards, road types ก–ช), Rama 4 appears only as an end point of other roads (e.g. ข 54 = Soi Sukhumvit 26, p.263).
  - No ก/ข item is "คือ ถนนพระรามที่ ๔".
  - So no planned ROW line moves Life's height-plane baseline.
- **Measured widths** (checked on the pages):
  - Life, Rama 4: "ประมาณ 30.00 เมตร", district letter กท 7203/2062, eia-10223-report p.342. The BMA ROAD_BMA layer also says 30.
  - Knightsbridge, Sukhumvit 77: "21.47-21.60 เมตร", rep_8058 p.208. The GIS says 23–30, which is wrong.
- **Implication:**
  - The annex lists are by segment, so a lookup by road name would misclassify.
  - The correction notice makes cl.36 cover roads by measured ROW under (1)–(4) _or_ listed roads. Measured ROW is therefore enough for both reference plots, and an annex-class input isn't needed now.
  - If one is added later, it must be keyed to the segment, not the road name.

## Q3 follow-up: is Soi Charoen Suk public, and why Rama 4 governs Life's height plane (Claude Code, 2026-12-08)

- **The GIS cannot settle public status.**
  - ROAD_BMA (`cpudgiapp…/ROAD/ROAD_BMA/FeatureServer/0`) is the Public Works Department's network. It has only 23 segments in Khlong Toei (main and secondary roads, no sois), so a soi's absence from it proves nothing.
  - The 2564 basemap centre lines (`GI_Platform/BMAGI_Basemap_2564/MapServer/9`) do include ซอยเจริญสุข at about 13.719 N, 100.562 E (OBJECTIDs 35045, 56681, 16284, 73124, 68989, 52314, 39821, 71305). Their `OWNER_ORG` is 7, a code missing from the layer's own domain (1–6). Rama 4, Ratchadaphisek and unnamed lanes within 350 m all carry 7 too, so it is a blanket value, not ownership.
  - Raw responses are in `.data/verify/gis/`.
- **The EIA:**
  - eia-10223 p.338: east side "ติดกับ กลุ่มอาคารพาณิชย์สูง 3 ชั้น และถนนซอยเจริญสุข … 3.50-4.70 เมตร", 6.33–11.37 m from the building.
  - p.354: the Khlong Toei district office certified the widths of Rama 4 and the soi (กท 7203/2062, 11 Apr 2562; กท 7203/2972, 4 Jun 2562).
  - It never calls the soi public or private. Treat it as possibly public.
- **cl.46 (corner of two unequal public roads) explains the approval.**
  - The 2564 basemap centre line of the soi starts on Rama 4's centre line (0.0 m) and runs north (bearing about 355°) for about 310 m.
  - eia-10223 p.342: the 12 m entrance strip on Rama 4 has the soi along one side ("ด้านที่ติดกับถนนซอยเจริญสุข จัดทำรั้วโปร่ง"). The plot therefore sits on the Rama 4 / Soi Charoen Suk corner.
  - MR 55 cl.46 then measures from the opposite boundary of the wider road (Rama 4), provided the building's length along the narrower road is at most 60 m.
  - The setback elevation (eia-10223 p.337, fig. 2.3-3, 1:300) is cut perpendicular to Rama 4. Its overall grid dimension T–A is **55.32 m** (the text layer and the rendered drawing agree). Faces beyond the end grid lines add roughly 2–3 m by scale. That is drawing-measurement precision only, so the true overall length is somewhere around 55–61 m.
  - Conclusion: Rama 4 governs through cl.46, the same mechanism as Knightsbridge (59.90 m, rep_8058 p.221). The consultant cited only cl.44, so this is our inference, not the consultant's stated reasoning.
- **Engine rule adopted** (sent to the rule thread):
  - The nearest _public_ road sets each point's plane, with cl.45 and cl.46 switching to the wider road when their conditions hold.
  - A road of unknown public status is evaluated both ways, with a warning.
