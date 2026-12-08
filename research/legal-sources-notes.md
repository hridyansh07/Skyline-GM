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
