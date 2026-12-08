// The พ.3 rule bundle, as written by hand: ids, layers, constraints and
// English glosses. Thai text is not typed here; each excerpt names anchors in
// its source page, and `pnpm rules:build` copies the text between them from
// the PDF text layer or from the two-scale OCR cache. Misreadings are fixed
// only through `fix` entries, each with the evidence that settled it; the
// citation check re-applies them in reverse.
import type { AmendmentReview, Applicability, Citation, Constraint, Layer } from "../../engine/src/types.ts";

export interface ExcerptSpec {
  file: string;
  page: number;
  from: string;
  to?: string;
  before?: string;
  after?: string;
  read?: "text-layer" | "ocr"; // default: text layer when the file has one
  fix?: { ocr: string; text: string; evidence: string }[];
}

export interface RuleSpec {
  id: string;
  layer: Layer;
  title: string;
  applies?: Applicability;
  constraint: Constraint;
  citation: Citation;
  excerpts: ExcerptSpec[];
  gloss: string;
  notes?: string[];
}

const PLAN = "Ministerial Regulation enforcing the Bangkok Comprehensive Plan B.E. 2556 (2013)";
const PLAN_AMENDED = `${PLAN}, as amended by BMA Ordinance B.E. 2569`;
const MR33 = "Ministerial Regulation No. 33 B.E. 2535 (1992)";
const MR55 = "Ministerial Regulation No. 55 B.E. 2543 (2000)";
const BMA = "BMA Building Control Ordinance B.E. 2544 (2001)";
const P3: Applicability = { notDetachedOrTwinHouse: true };
const CONDO: Applicability = { uses: ["condominium"] };
const HR: Applicability = { highRiseOrExtraLarge: true };
const IMG = (file: string, page: number) => `page image .data/rules/img/${file}-p${page}.png (rendered at 3x by PDFKit) viewed`;

// Plan cl.20 para 2: the 30 prohibited uses in พ.3. Item (1) was replaced by
// BMA Ordinance 2569 cl.14; item (9) is the condominium size tier, modelled
// below. The others are recorded as data and not evaluated for condominiums.
const items: [number, string, number, string][] = [
  [2, "๒", 43, "ready-mixed concrete production that is not a factory (except a temporary batching unit serving a construction site)"],
  [
    3,
    "๓",
    43,
    "fuel depots and fuel storage for sale needing a permit, other than LPG and natural gas (except filling stations on a public road with ROW ≥ 12 m)",
  ],
  [
    4,
    "๔",
    43,
    "LPG and natural gas filling, storage and bottling (except natural gas stations on a public road with ROW ≥ 12 m, gas shops, gas users and restaurants using gas)",
  ],
  [5, "๕", 43, "commercial animal husbandry that may cause a nuisance under the public health law"],
  [6, "๖", 43, "saltwater or brackish-water aquaculture"],
  [7, "๗", 43, "cemeteries and crematoria (except rebuilding an existing crematorium)"],
  [8, "๘", 44, "hotels with more than 80 rooms (except on a public road with ROW ≥ 16 m or within 500 m of a mass transit station)"],
  [
    10,
    "๑๐",
    44,
    "commerce with operating area over 5,000 m² (except 5,000–10,000 m² on ROW ≥ 12 m, or over 10,000 m² on ROW ≥ 30 m, or within 500 m of a station)",
  ],
  [
    11,
    "๑๑",
    44,
    "offices with operating area over 5,000 m² (except 5,000–10,000 m² on ROW ≥ 16 m, or over 10,000 m² on ROW ≥ 30 m, or within 500 m of a station)",
  ],
  [
    12,
    "๑๒",
    44,
    "signs over 1 m² or 10 kg within 50 m of temples, ancient monuments, expressways or roads with ROW ≥ 40 m, and within 200 m of the King Taksin monument (except building and business name signs and fuel or gas station signs)",
  ],
  [13, "๑๓", 45, "warehouses, freight stations and freight forwarding (except on a public road with ROW ≥ 30 m)"],
  [14, "๑๔", 45, "convention and exhibition centres (except on ROW ≥ 30 m or within 500 m of a station)"],
  [15, "๑๕", 45, "animal shelters"],
  [16, "๑๖", 45, "markets over 1,000 m² (except 1,000–2,500 m² on ROW ≥ 12 m, or 2,500–5,000 m² on ROW ≥ 30 m, or within 500 m of a station)"],
  [17, "๑๗", 45, "slaughterhouses and animal holding pens"],
  [18, "๑๘", 45, "agricultural produce silos"],
  [19, "๑๙", 45, "passenger transport terminals (except on ROW ≥ 16 m or within 500 m of a station)"],
  [20, "๒๐", 45, "amusement parks (except on ROW ≥ 30 m or within 500 m of a station with a 12 m planted margin, or inside a commercial building)"],
  [21, "๒๑", 45, "zoos"],
  [22, "๒๒", 45, "motor racing tracks"],
  [23, "๒๓", 45, "horse racing tracks"],
  [24, "๒๔", 45, "shooting ranges"],
  [25, "๒๕", 45, "higher and vocational education (except on ROW ≥ 16 m or within 500 m of a station)"],
  [26, "๒๖", 45, "sewage and refuse disposal"],
  [27, "๒๗", 45, "hazardous substance disposal"],
  [28, "๒๘", 45, "trade in or storage of used machinery parts"],
  [29, "๒๙", 45, "trade in or storage of scrap with operating area over 100 m²"],
  [30, "๓๐", 45, "temporary workers' housing (except on the construction site or within 200 m of it)"],
];
const thaiNext = (n: number) => `(${String(n + 1).replace(/\d/g, (d) => "๐๑๒๓๔๕๖๗๘๙"[Number(d)])})`;

const prohibitions: RuleSpec[] = items.map(([n, th, page, en]) => ({
  id: `plan2556.cl20.p2.${n}`,
  layer: "zone" as const,
  title: `พ.3 prohibited use (${n})`,
  constraint: { kind: "use-prohibition" as const, prohibited: en.replace(/ \(except.*$/, ""), evaluated: false as const },
  citation: { instrument: PLAN_AMENDED, clause: `cl.20 para 2 item (${n})`, clauseTh: `ข้อ ๒๐ วรรคสอง (${th})` },
  excerpts: [
    {
      file: "plan2556",
      page,
      from: `(${th})`,
      ...(n === 30 ? { to: "เพื่อประโยชน์แก่โครงการก่อสร้างนั้น" } : n === 12 ? {} : n === 7 ? {} : { before: thaiNext(n) }),
      ...(page === 43 ? { after: "ข้อ ๒๐ ที่ดินประเภท" } : {}),
    },
  ],
  gloss: `Land in พ.3 may not be used for ${en}.`,
}));

export const BUNDLE_META = {
  id: "bkk-2556-bma2569-p3",
  version: "1.2.1",
  zone: "พ.3",
  title:
    "Bangkok Comprehensive Plan 2556 as amended by BMA Ordinance 2569, zone พ.3 (commercial), with the building-control layers MR 33/50, MR 55/68 and BMA Building Control Ordinance 2544",
  inForceFrom: "2026-03-14",
  subZoneCheck:
    "Plan cl.20 sets one FAR (7:1) and one OSR (4.5%) for all of พ.3; cl.8(3)(ค) (p.5) divides พ.3 into areas พ.3-1 to พ.3-43 for mapping only, and the annex (pp.102–231) gives their boundaries without different ratios. No clause of the plan, the 2556 correction notice or BMA Ordinance 2569 gives a พ.3 sub-area different figures. Two residential-area descriptions (ย.8-6, ย.10-2) only carve พ.3-7, พ.3-8 and พ.3-10 out of their boundaries.",
};

export const AMENDMENT_REVIEW: AmendmentReview[] = [
  {
    file: "plan2556-correction",
    instrument: "Correction notice to the 2013 plan (Gazette 130/91 ก/65)",
    amends: "plan p.12 cl.8(3)(ข) numbering; cl.36 para 1 line 2; cl.40 para 1(1)",
    touchesRulesUsed: true,
    result:
      "cl.36 para 1 now reads 'on a public road with ROW under (1)–(4) or on a public road listed in the annex'. Applied: rule plan2556.cl36 cites both texts.",
  },
  {
    file: "plan2556-bma2569",
    instrument: "BMA Ordinance 2569 amending the 2013 plan",
    amends: "cl.9–22 and 29–30 item (1) (factories); new cl.33/1; annex factory list (types 90, 76(1))",
    touchesRulesUsed: true,
    result:
      "Replaces พ.3 item (1) (factories) by its cl.14: recorded as plan2556.cl20.p2.1. New cl.33/1 recorded. No change to item (9), FAR, OSR, bonuses or cl.36/37.",
  },
  {
    file: "mr50",
    instrument: "MR 50 (2540)",
    amends: "MR 33 cl.1 definitions (พื้น, พื้นที่อาคาร, ที่ว่าง, ดาดฟ้า), cl.2, 3, 4–8, 8 ทวิ/ตรี, 9…, new cl.50–51",
    touchesRulesUsed: true,
    result: "MR 33 cl.2, 4, 5 and 6 are taken from MR 50's replacement text.",
  },
  {
    file: "mr42",
    instrument: "MR 42 (2537)",
    amends: "MR 33: new cl.1 ทวิ exempting mechanical car-park buildings",
    touchesRulesUsed: false,
    result: "Exemption for mechanical car-park buildings; not a condominium.",
  },
  {
    file: "mr69",
    instrument: "MR 69 (2564)",
    amends: "MR 33 chapter 2 title, cl.28, new 29/1 and 29/2, cl.43, cl.44, new 44/1 (fire access, lifts)",
    touchesRulesUsed: false,
    result: "Read in full (text layer, pp.1–3): it does not touch MR 33 cl.1, 2, 4, 5 or 6.",
  },
  {
    file: "mr68",
    instrument: "MR 68 (2563)",
    amends: "MR 55 cl.1 definitions (แนวอาคาร, ผนังทึบ), adds cl.44 para 3, adds cl.51–53",
    touchesRulesUsed: true,
    result:
      "Adds MR 55 cl.44 para 3: rooftop structures that are buildings do not count toward height. Modelled as mr55.cl44.p3 (excluded from the MR 55 plane only). New cl.51 (tanks, masts ≥ 10 m) is not a condominium rule.",
  },
  {
    file: "mr61",
    instrument: "MR 61 (2550)",
    amends: "MR 55 cl.48 (distances between buildings on one plot)",
    touchesRulesUsed: false,
    result: "Clause not used.",
  },
  { file: "mr66", instrument: "MR 66 (2559)", amends: "MR 55: skybridge rules", touchesRulesUsed: false, result: "Clauses not used." },
  {
    file: "mr58",
    instrument: "MR 58 (2546)",
    amends: "MR 55 cl.38 para 3, cl.39 para 4 (IEAT warehouses and factories)",
    touchesRulesUsed: false,
    result: "Clauses not used.",
  },
  {
    file: "bma-bco-2544",
    instrument: "BMA Building Control Ordinance 2544",
    amends: "—",
    touchesRulesUsed: false,
    result: "No amending ordinance found (legal-etl REPORT.md); cl.49, 50, 52 are the 2544 text.",
  },
];

export const RULES: RuleSpec[] = [
  // ---------------- Zone: definitions and the พ.3 clause ----------------
  {
    id: "plan2556.cl4.defs",
    layer: "zone",
    title: "FAR, OSR and retention area definitions",
    constraint: { kind: "definition", defines: ["FAR", "OSR", "rainwater retention area"] },
    citation: { instrument: PLAN, clause: "cl.4", clauseTh: "ข้อ ๔" },
    excerpts: [
      { file: "plan2556", page: 2, from: "“อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน”", to: "ต่อพื้นที่อาคารรวมทุกชั้นของอาคารทุกหลัง" },
      { file: "plan2556", page: 2, from: "“พื้นที่รับน้ำ”", to: "เพื่อป้องกันปัญหาน้ำท่วม" },
    ],
    gloss:
      "FAR is the total floor area of all storeys of all buildings over the land area used for the buildings. OSR is the uncovered open space of that land over the total floor area. A retention area is a pond, tank or part of a building or other area holding rainwater to slow drainage and prevent flooding.",
  },
  {
    id: "plan2556.cl20.p2",
    layer: "zone",
    title: "พ.3 purpose and prohibited uses lead-in",
    constraint: { kind: "definition", defines: ["พ.3 purpose", "prohibited uses"] },
    citation: { instrument: PLAN, clause: "cl.20 paras 1–2", clauseTh: "ข้อ ๒๐ วรรคหนึ่ง และวรรคสอง" },
    excerpts: [{ file: "plan2556", page: 43, from: "ข้อ ๒๐ ที่ดินประเภท พ. ๓", to: "ห้ามใช้ประโยชน์ที่ดินเพื่อกิจการตามที่กำหนด ดังต่อไปนี้" }],
    gloss:
      "พ.3 is commercial land for the city's commercial centre, serving business, trade, services and recreation for the general public. It may not be used for the following.",
  },
  {
    id: "plan2556.cl20.p2.1",
    layer: "zone",
    title: "พ.3 prohibited use (1): factories",
    constraint: {
      kind: "use-prohibition",
      prohibited: "factories of every class, except listed types causing no nuisance or pollution with operating area ≤ 500 m², and factory type 90",
      evaluated: false,
    },
    citation: { instrument: PLAN_AMENDED, clause: "cl.20 para 2 item (1)", clauseTh: "ข้อ ๒๐ วรรคสอง (๑)", amendedBy: "BMA Ordinance 2569 cl.14" },
    excerpts: [{ file: "plan2556-bma2569", page: 4, from: "ข้อ ๑๔ ให้ยกเลิกความใน (๑)", before: "ข้อ ๑๕ ให้ยกเลิก", read: "ocr" }],
    gloss:
      "Factories of every class are prohibited, except the types listed in the plan's annex that cause no nuisance or pollution and have an operating area of at most 500 m², and factory type 90 (state water supply) in the Ordinance's annex.",
  },
  ...prohibitions,
  {
    id: "plan2556.cl20.p2.9",
    layer: "use-size",
    title: "Condominium size tiers by road ROW or station distance",
    applies: CONDO,
    constraint: {
      kind: "condo-size-tier",
      baseMaxArea: 5000,
      tiers: [
        { aboveArea: 5000, upToArea: 10000, minRow: 16, stationWithinM: 500 },
        { aboveArea: 10000, upToArea: null, minRow: 30, stationWithinM: 500 },
      ],
    },
    citation: { instrument: PLAN_AMENDED, clause: "cl.20 para 2 item (9)", clauseTh: "ข้อ ๒๐ วรรคสอง (๙)" },
    excerpts: [{ file: "plan2556", page: 44, from: "(๙)", before: "(๑๐)" }],
    gloss:
      "Condominiums (อาคารอยู่อาศัยรวม) with total floor area over 5,000 m² are prohibited, except (a) over 5,000 and up to 10,000 m² on a public road with ROW ≥ 16 m or within 500 m of a mass transit station, and (b) over 10,000 m² on a public road with ROW ≥ 30 m or within 500 m of a mass transit station.",
    notes: ["'เกิน' (over) is strict: exactly 5,000 m² is not prohibited; exactly 10,000 m² falls in tier (ก)."],
  },
  {
    id: "plan2556.cl20.p3.1",
    layer: "zone",
    title: "FAR 7:1",
    applies: P3,
    constraint: { kind: "far-base", ratio: 7 },
    citation: { instrument: PLAN, clause: "cl.20 para 3 (1)", clauseTh: "ข้อ ๒๐ วรรคสาม (๑)" },
    excerpts: [{ file: "plan2556", page: 46, from: "การใช้ประโยชน์ที่ดินประเภทนี้ที่ไม่ใช่", to: "รวมกันต้องไม่เกิน ๗ : ๑" }],
    gloss:
      "Land use other than detached and twin houses: FAR at most 7:1. A used plot that is later subdivided may not exceed 7:1 across all the resulting plots together.",
  },
  {
    id: "plan2556.cl20.p3.2.osr",
    layer: "zone",
    title: "OSR 4.5% of floor area",
    applies: P3,
    constraint: { kind: "osr", minPercentOfFloorArea: 4.5 },
    citation: { instrument: PLAN, clause: "cl.20 para 3 (2), first part", clauseTh: "ข้อ ๒๐ วรรคสาม (๒)" },
    excerpts: [{ file: "plan2556", page: 46, from: "(๒) มีอัตราส่วนของที่ว่าง", to: "รวมกันต้องไม่น้อยกว่าร้อยละสี่จุดห้า" }],
    gloss:
      "Open space at least 4.5% of total floor area, and not below the building-control minimum of uncovered open space; a used plot later subdivided keeps at least 4.5% across all resulting plots.",
    notes: ["Computed on the actual total floor area, bonus included (all three consultants and the BMA letters do so)."],
  },
  {
    id: "plan2556.cl20.p3.2.green",
    layer: "zone",
    title: "Permeable planted area ≥ 50% of open space",
    applies: P3,
    constraint: { kind: "green-area", percentOfMinOpenSpace: 50 },
    citation: { instrument: PLAN, clause: "cl.20 para 3 (2), last part", clauseTh: "ข้อ ๒๐ วรรคสาม (๒)" },
    excerpts: [{ file: "plan2556", page: 46, from: "และให้มีพื้นที่น้ำซึมผ่านได้", to: "ร้อยละห้าสิบของพื้นที่ว่าง" }],
    gloss: "Permeable area for planting at least 50% of the open space.",
    notes: [
      "The text says 50% of 'the open space'. Modelled as 50% of the minimum OSR open space. The floor area that minimum is computed on is the caller's greenAreaBasis option: actual floor area by default (the requester's decision of 2026-12-08, as in the Knightsbridge EIA), or base floor area (min(actual, land × 7)), as in the Life Rama 4 and Niche Pride EIAs. A literal reading (50% of the actual open space) would fail Life, which the BMA approved.",
    ],
  },
  // ---------------- Road and transit layers ----------------
  {
    id: "plan2556.cl36",
    layer: "road",
    title: "Road-based exceptions: plot side and onward road",
    constraint: {
      kind: "road-exception-access",
      bands: [
        { minRow: 10, minSide: 12, otherEndMinRow: 8, plotWithinM: 200 },
        { minRow: 12, minSide: 12, otherEndMinRow: 8, plotWithinM: 200 },
        { minRow: 16, minSide: 16, otherEndMinRow: 12, plotWithinM: 300 },
        { minRow: 30, minSide: 30, otherEndMinRow: 16, plotWithinM: 500 },
      ],
    },
    citation: { instrument: PLAN, clause: "cl.36 as corrected (Gazette 130/91 ก/65)", clauseTh: "ข้อ ๓๖" },
    excerpts: [
      { file: "plan2556", page: 72, from: "ข้อ ๓๖", to: "จากริมเขตทางนั้น" },
      { file: "plan2556", page: 73, from: "(๒) ถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า ๑๒", to: "ตามกฎหมายว่าด้วยการควบคุมอาคาร" },
      { file: "plan2556-correction", page: 1, from: "หน้า ๗๒ ข้อ ๓๖", to: "หรือริมถนนสาธารณะ”" },
    ],
    gloss:
      "A use allowed by an exception in cl.8–33 because it is on a public road with ROW of at least 10, 12, 16 or 30 m (or on a road listed in the annex) must stand on a plot with one side of at least 12, 12, 16 or 30 m fronting that road, used as its access, the road continuing at that width to connect with another public road whose other end is at least 8, 8, 12 or 16 m wide, and the plot within 200, 200, 300 or 500 m of the road edge. Planned widenings (roads ก and ข) count at their planned line.",
    notes: [
      "The 2556 correction notice inserts 'ที่มีขนาดเขตทางตาม (๑) (๒) (๓) และ (๔) หรือริมถนนสาธารณะ' after 'ริมถนนสาธารณะ' in para 1 line 2, so the clause covers roads by measured ROW as well as the annex lists.",
      "OPEN QUESTION (on hold): whether the annex ROW class or the measured ROW governs. The annex lists road segments, not whole roads: list 13 (16.00–29.99 m, heading pdf 225) item (๗๑) is Rama 4 from Charoen Krung Rd to Saphan Charoen Sawat (pdf 227); list 14 (≥ 30.00 m, pdf 230) item (๑) is Soi Sukhumvit 77 (On Nut) from Khlong Nong Bon to Khlong Takhe Khob. Whether the Life and Knightsbridge frontages lie in those segments needs a map. The engine uses the ROW the caller gives.",
      "The last paragraph applies the planned ROW line only to widened roads of types ก and ข. Pracharat Sai 2 (Niche Pride) is widened road ง 7 in the transport annex (pdf 271; type ง = 30.00 m, pdf 269), so the paragraph does not move its boundary; the engine and the Niche EIA use the current 25 m.",
      "The 'plot within N m of the road edge' condition is met by any plot that fronts the road and is not checked.",
    ],
  },
  {
    id: "plan2556.cl37",
    layer: "transit",
    title: "500 m from a station is measured from the platform",
    constraint: { kind: "station-distance-measure", from: "platform-edge" },
    citation: { instrument: PLAN, clause: "cl.37", clauseTh: "ข้อ ๓๗" },
    excerpts: [{ file: "plan2556", page: 73, from: "ข้อ ๓๗", to: "ชานชาลาสถานีรถไฟฟ้าขนส่งมวลชน" }],
    gloss: "For land within 500 m of a mass transit station, the distance is measured from the station platform boundary.",
  },
  {
    id: "plan2556.cl33-1",
    layer: "zone",
    title: "State medical and public-health uses exempt from cl.8–32",
    constraint: { kind: "use-prohibition", prohibited: "— (exemption for state medical and public-health uses)", evaluated: false },
    citation: { instrument: PLAN_AMENDED, clause: "cl.33/1", clauseTh: "ข้อ ๓๓/๑", amendedBy: "BMA Ordinance 2569 cl.19" },
    excerpts: [{ file: "plan2556-bma2569", page: 5, from: "ข้อ ๑๙ ให้เพิ่มความ", before: "ข้อ ๒๐ ให้เพิ่มประเภท", read: "ocr" }],
    gloss:
      "Medical and public-health land uses run by state agencies, state-supervised agencies and agencies funded by state subsidy are not subject to the land-use rules of cl.8 to cl.32.",
  },
  // ---------------- Bonuses ----------------
  {
    id: "plan2556.cl51",
    layer: "bonus",
    title: "FAR bonus measures",
    constraint: { kind: "definition", defines: ["bonus routes (1)–(5)"] },
    citation: { instrument: PLAN, clause: "cl.51", clauseTh: "ข้อ ๕๑" },
    excerpts: [{ file: "plan2556", page: 77, from: "ข้อ ๕๑", to: "ได้จัดให้มีอาคารประหยัดพลังงาน" }],
    gloss:
      "FAR may be increased where the land is used for low-income or existing-resident housing; the owner provides public space or a public park; an owner near a rail station provides public parking; the owner provides a rainwater retention area; or the owner provides an energy-saving building.",
  },
  {
    id: "plan2556.cl52",
    layer: "bonus",
    title: "Bonus for low-income or existing-resident housing",
    applies: CONDO,
    constraint: {
      kind: "bonus-not-modelled",
      maxPercent: 20,
      requires: "low-income, below-market or existing-resident housing (bonus area ≤ 4 × that housing area)",
    },
    citation: { instrument: PLAN, clause: "cl.52", clauseTh: "ข้อ ๕๒" },
    excerpts: [{ file: "plan2556", page: 77, from: "ข้อ ๕๒", before: "ข้อ ๕๓" }],
    gloss:
      "Residential use providing housing priced at least 20% below the project's average for low-income households, or for existing residents within 5 km, may add up to 20% FAR; the added floor area may not exceed 4 × the area so provided.",
  },
  {
    id: "plan2556.cl53",
    layer: "bonus",
    title: "Bonus for public open space (public buildings)",
    constraint: {
      kind: "bonus-not-modelled",
      maxPercent: 20,
      requires: "public open space or park on the plot, for a public building (bonus area ≤ 5 × that space)",
    },
    citation: { instrument: PLAN, clause: "cl.53", clauseTh: "ข้อ ๕๓" },
    excerpts: [
      { file: "plan2556", page: 77, from: "ข้อ ๕๓" },
      { file: "plan2556", page: 78, from: "พื้นที่โล่งเพื่อประโยชน์สาธารณะหรือสวนสาธารณะตามวรรคหนึ่ง", to: "ตามที่กฎหมายว่าด้วยการควบคุมอาคารกำหนด" },
    ],
    gloss:
      "In ย.8–ย.10 and พ.2–พ.5, a public building whose owner provides public open space or a public park on the plot may add up to 20% FAR, the added area at most 5 × that space; the building-control open space does not count.",
    notes: ["Applies to public buildings (อาคารสาธารณะ) only; a condominium cannot use it."],
  },
  {
    id: "plan2556.cl54",
    layer: "bonus",
    title: "Bonus for public parking near stations (public buildings)",
    constraint: {
      kind: "bonus-not-modelled",
      maxPercent: 20,
      requires: "extra public parking within 500 m of a station, for a public building (30 m² per added bay)",
    },
    citation: { instrument: PLAN, clause: "cl.54", clauseTh: "ข้อ ๕๔" },
    excerpts: [{ file: "plan2556", page: 78, from: "ข้อ ๕๔", before: "ข้อ ๕๕" }],
    gloss:
      "A public building within 500 m of a mass transit station (or the named stations) that provides public parking beyond its own requirement may add up to 20% FAR, at most 30 m² of floor area per added bay; the added parking is excluded from FAR and OSR.",
    notes: ["Applies to public buildings only."],
  },
  {
    id: "plan2556.cl55",
    layer: "bonus",
    title: "Bonus for rainwater retention",
    constraint: { kind: "bonus-retention", landAreaPerM3: 50, percentPerStep: 5, maxPercent: 20 },
    citation: { instrument: PLAN, clause: "cl.55", clauseTh: "ข้อ ๕๕" },
    excerpts: [{ file: "plan2556", page: 78, from: "ข้อ ๕๕", before: "ข้อ ๕๖" }],
    gloss:
      "A building whose owner provides on the plot a retention area holding at least 1 m³ per 50 m² of land may add up to 5% FAR; holding more, FAR may be added in proportion, but not over 20%.",
    notes: [
      "Bonus % = 5 × retention ÷ (land ÷ 50), capped at 20; below 1 m³ per 50 m² it earns nothing (the clause sets 1 m³ per 50 m² as the minimum). OPEN QUESTION: whether proportionality applies below that step.",
      "The bonus is a percentage of the base FAR (base floor area × (1 + bonus)), as in all three EIAs.",
    ],
  },
  {
    id: "plan2556.cl56",
    layer: "bonus",
    title: "Bonus for certified energy-saving buildings",
    constraint: { kind: "bonus-not-modelled", maxPercent: 20, requires: "energy-conservation certification (levels 1–4 earn 5, 10, 15, 20%)" },
    citation: { instrument: PLAN, clause: "cl.56", clauseTh: "ข้อ ๕๖" },
    excerpts: [{ file: "plan2556", page: 78, from: "ข้อ ๕๖" }],
    gloss:
      "A building certified for energy conservation by the Thai Green Building Institute or another body approved by the Town Planning Committee may add 5, 10, 15 or 20% FAR for certification levels 1 to 4; buildings subject to the energy conservation law must also meet its wall and roof heat-transfer standards.",
  },
  {
    id: "plan2556.cl57",
    layer: "bonus",
    title: "Combined bonus cap +20%",
    constraint: { kind: "bonus-cap", maxPercent: 20 },
    citation: { instrument: PLAN, clause: "cl.57", clauseTh: "ข้อ ๕๗" },
    excerpts: [{ file: "plan2556", page: 79, from: "ข้อ ๕๗", before: "ข้อ ๕๘" }],
    gloss: "FAR increases under cl.51 to cl.56 together may not exceed 20%.",
  },
  // ---------------- Building control: MR 33 as amended by MR 50 ----------------
  {
    id: "mr33.cl1.defs",
    layer: "building-control",
    title: "High-rise and extra-large building definitions",
    constraint: { kind: "definition", defines: ["อาคารสูง (≥ 23 m)", "อาคารขนาดใหญ่พิเศษ (≥ 10,000 m²)"] },
    citation: { instrument: MR33, clause: "cl.1", clauseTh: "ข้อ ๑" },
    excerpts: [
      {
        file: "mr33",
        page: 1,
        from: '"อาคารสูง"',
        to: "ตั้งแต่ ๑๐,๐๐๐ ตารางเมตรขึ้นไป",
        after: "ข้อ ๑ ในกฎกระทรวงนี้",
        read: "ocr",
        fix: [
          { ocr: "ปั้นหยให้วัด", text: "ปั้นหยาให้วัด", evidence: `${IMG("mr33", 1)}: printed ปั้นหยา with final า; 3x OCR drops า` },
          { ocr: "หรือป้น", text: "หรือปั้น", evidence: `${IMG("mr33", 1)}: printed ปั้นหยา with mai han-akat and mai tho; 2x OCR drops mai han-akat` },
        ],
      },
    ],
    gloss:
      "A high-rise building is one people may occupy with height of 23.00 m or more, measured from ground level to the roof deck (to the top of the top-storey wall for gable or hip roofs). An extra-large building is one used for residence or business with a total floor area of all storeys, or of any one storey, of 10,000 m² or more.",
    notes: ["The engine tests extra-large on the FAR floor area; the definition counts all floor area ('พื้นที่รวมกันทุกชั้น')."],
  },
  {
    id: "mr33.cl2",
    layer: "building-control",
    title: "Road frontage for high-rise and extra-large buildings",
    applies: HR,
    constraint: {
      kind: "frontage",
      tiers: [
        { floorAreaUpTo: 30000, minSide: 12, minRow: 10, connectMinRow: 10 },
        { floorAreaUpTo: null, minSide: 12, minRow: 18, connectMinRow: 18 },
      ],
      accessStripMinWidth: 12,
    },
    citation: { instrument: `${MR33}, as amended by MR 50`, clause: "cl.2", clauseTh: "ข้อ ๒", amendedBy: "MR 50 cl.5" },
    excerpts: [{ file: "mr50", page: 2, from: "ข้อ ๕ ให้ยกเลิกความในข้อ ๒", before: "ข้อ ๖ ให้ยกเลิกความในข้อ ๓", read: "ocr" }],
    gloss:
      "Land for a high-rise or extra-large building of at most 30,000 m² total floor area needs a side at least 12.00 m long on a public road with ROW ≥ 10.00 m that continues to another public road with ROW ≥ 10.00 m; over 30,000 m², the roads must be ≥ 18.00 m. The fronting land must be at least 12.00 m wide all the way to the building and clear for fire engines.",
  },
  {
    id: "mr33.cl4",
    layer: "building-control",
    title: "6 m setback for high-rise and extra-large buildings",
    applies: HR,
    constraint: { kind: "boundary-setback", min: 6 },
    citation: { instrument: `${MR33}, as amended by MR 50`, clause: "cl.4", clauseTh: "ข้อ ๔", amendedBy: "MR 50 cl.7" },
    excerpts: [{ file: "mr50", page: 3, from: "ข้อ ๗ ให้ยกเลิกความในข้อ ๔", before: "ข้อ ๕ อาคารสูง", read: "ocr" }],
    gloss:
      "The outermost part of a high-rise or extra-large building, above or below ground, must be at least 6.00 m from other people's land and from public roads, foundations excepted.",
  },
  {
    id: "mr33.cl5",
    layer: "building-control",
    title: "FAR at most 10:1 for high-rise and extra-large buildings",
    applies: HR,
    constraint: { kind: "far-max-building-control", ratio: 10 },
    citation: { instrument: `${MR33}, as amended by MR 50`, clause: "cl.5", clauseTh: "ข้อ ๕", amendedBy: "MR 50 cl.7" },
    excerpts: [
      {
        file: "mr50",
        page: 3,
        from: "ข้อ ๕ อาคารสูง",
        before: "ข้อ ๖ อาคารสูง",
        read: "ocr",
        fix: [{ ocr: "อาคารอื่นใตหรือ", text: "อาคารอื่นใดหรือ", evidence: `${IMG("mr50", 3)}: printed อื่นใด (OCR reads ใต at both scales; ASA copy has ใด)` }],
      },
    ],
    gloss: "A high-rise or extra-large building, and any other building on the same land, may have a FAR of at most 10:1.",
  },
  {
    id: "mr33.cl6",
    layer: "building-control",
    title: "Open space ≥ 30% of land (residential high-rise)",
    applies: { ...HR, ...CONDO },
    constraint: { kind: "open-space-of-land", minPercent: 30 },
    citation: { instrument: `${MR33}, as amended by MR 50`, clause: "cl.6 (1)", clauseTh: "ข้อ ๖ (๑)", amendedBy: "MR 50 cl.7" },
    excerpts: [{ file: "mr50", page: 3, from: "ข้อ ๖ อาคารสูงหรือ", before: "ข้อ ๗ อาคารสูง", read: "ocr" }],
    gloss:
      "A high-rise or extra-large building needs open space of at least 30% of the land for residential buildings, and 10% for commercial, factory, public and other non-residential buildings unless they include residences.",
  },
  // ---------------- Building control: MR 55 as amended by MR 68 ----------------
  {
    id: "mr55.cl44",
    layer: "building-control",
    title: "Height plane 2:1 from the opposite road boundary",
    constraint: { kind: "height-plane", slope: 2, rooftopStructuresExcluded: true },
    citation: { instrument: MR55, clause: "cl.44 paras 1–2", clauseTh: "ข้อ ๔๔ วรรคหนึ่ง และวรรคสอง" },
    excerpts: [{ file: "mr55", page: 13, from: "ข้อ ๔๔", before: "ข้อ ๔๕", read: "ocr" }],
    gloss:
      "The height of a building at any point may not exceed twice the horizontal distance from that point, measured perpendicular to the opposite boundary of the public road nearest the building. Height is measured vertically from road or ground level to the highest part (for gable or hip roofs, to the top of the top-storey wall).",
    notes: [
      "'The public road nearest the building' (decided 2026-12-08): the engine takes the public road with the smallest building setback; non-public roads are ignored; cl.46 (corner) and cl.45 (flanking roads) hand a narrower nearest road over to the wider one when their conditions hold. Each road's public status is a required input (true, false or unknown); unknown roads are evaluated both ways and a disagreement is a warning. The same derivation applies to BMA 2544 cl.49.",
    ],
  },
  {
    id: "mr55.cl44.p3",
    layer: "building-control",
    title: "Rooftop structures excluded from height",
    constraint: { kind: "rooftop-structure-exclusion" },
    citation: { instrument: `${MR55}, as amended by MR 68`, clause: "cl.44 para 3", clauseTh: "ข้อ ๔๔ วรรคสาม", amendedBy: "MR 68 cl.3" },
    excerpts: [
      {
        file: "mr68",
        page: 1,
        from: "ข้อ ๓ ให้เพิ่มความต่อไปนี้เป็นวรรคสาม",
        to: "มาคิดรวมเป็นความสูงของอาคาร”",
        fix: [
          { ocr: "ไม่ต้องนาความสูง", text: "ไม่ต้องนำความสูง", evidence: "text layer drops sara am (ำ) throughout this file; OCR at 2x and 3x both read นำความสูง" },
        ],
      },
    ],
    gloss:
      "Where another structure that is itself a building under the building control law stands on the roof, roof deck or any part of the building, its height is not added to the building's height.",
    notes: [
      "OPEN QUESTION (Q1, default kept): BMA 2544 cl.49 has no such paragraph; the engine applies the exclusion to MR 55 cl.44 only, so BMA cl.49 still checks rooftop structures and the stricter result binds.",
      "The s.10(1) reasoning recorded on bma2544.cl49 (BMA 2544 adds detail to MR 55 and cannot conflict with it) bears on this question: on that reading cl.49 would also honour the MR 68 exclusion. Left for the user to decide; the behaviour is unchanged.",
    ],
  },
  {
    id: "mr55.cl45",
    layer: "building-control",
    title: "Height plane between two unequal roads",
    constraint: { kind: "height-plane-flanking-roads", slope: 2, maxRoadSpacing: 60, maxWidthAlongWider: 60 },
    citation: { instrument: MR55, clause: "cl.45", clauseTh: "ข้อ ๔๕" },
    excerpts: [{ file: "mr55", page: 13, from: "ข้อ ๔๕", read: "ocr" }],
    gloss:
      "A building between two public roads of unequal width that are at most 60 m apart, with its width along the wider road at most 60 m, may at any point be at most twice the shortest horizontal distance from that point to the opposite boundary of the wider road.",
  },
  {
    id: "mr55.cl46",
    layer: "building-control",
    title: "Height plane at a corner of unequal roads",
    constraint: { kind: "height-plane-corner", slope: 2, maxLengthAlongNarrower: 60 },
    citation: { instrument: MR55, clause: "cl.46", clauseTh: "ข้อ ๔๖" },
    excerpts: [
      {
        file: "mr55",
        page: 14,
        from: "ข้อ ๔๖",
        before: "ข้อ ๔๗",
        read: "ocr",
        fix: [
          { ocr: "ซึ่งยู่ที่มุม", text: "ซึ่งอยู่ที่มุม", evidence: `${IMG("mr55", 14)}: printed ซึ่งอยู่ with อ; OCR drops it at both scales` },
          {
            ocr: "ข้อ ๕๖ อาคารหลังเดียวกัน",
            text: "ข้อ ๔๖ อาคารหลังเดียวกัน",
            evidence: `${IMG("mr55", 14)}: clause number ๔๖ (follows ข้อ ๔๕ on p.13); 2x OCR reads ๕๖`,
          },
        ],
      },
    ],
    gloss:
      "A building at the corner of two public roads of unequal width may at any point be at most twice the shortest horizontal distance to the opposite boundary of the wider road, and its length along the narrower road may not exceed 60 m (15 m for row houses and shophouses).",
  },
  // ---------------- Building control: BMA Ordinance 2544 ----------------
  {
    id: "bma2544.cl49",
    layer: "building-control",
    title: "Height plane 2:1 (BMA)",
    constraint: { kind: "height-plane", slope: 2, rooftopStructuresExcluded: false },
    citation: { instrument: BMA, clause: "cl.49 para 1", clauseTh: "ข้อ ๔๙ วรรคหนึ่ง" },
    excerpts: [{ file: "bma-bco-2544", page: 36, from: "ข้อ ๔๙", to: "ใกล้อาคารนั้นที่สุด", read: "ocr" }],
    gloss:
      "The height of a building at any point may not exceed twice the horizontal distance from that point, measured perpendicular to the opposite side of the public road nearest the building.",
    notes: [
      "Read subject to MR 55 cl.45 and cl.46 (decided 2026-12-08). BCA s.10, as rewritten by BCA (No. 2) 2535 s.3 (bca2535, OCR at 2x and 3x, pdf 2): once a Ministerial Regulation covers a matter, a local ordinance may only '(๑) … กำหนดรายละเอียดในเรื่องนั้นเพิ่มเติมจากที่กำหนดไว้ในกฎกระทรวงโดยไม่ขัดหรือแย้งกับกฎกระทรวงดังกล่าว', or '(๒) … ขัดหรือแย้งกับกฎกระทรวง' with effect only 'เมื่อได้รับความเห็นชอบจากคณะกรรมการควบคุมอาคารและได้รับอนุมัติจากรัฐมนตรี'.",
      "BMA 2544 is a s.10(1) ordinance. Its preamble (bma-bco-2544 pdf 1, printed ๑๘) cites ss.9 and 10 of the Act and 'โดยความเห็นชอบของสภากรุงเทพมหานคร' only, with no Building Control Committee consent or Minister approval; its explanatory note (pdf 82, printed ๙๙) names 'มาตรา ๑๐ (๑)' explicitly (both OCR scales). It therefore adds detail to MR 55 and cannot displace it.",
      "Consequence: cl.49 has no corner or flanking clause of its own, so where MR 55 cl.45/46 hands the plane to the wider road, the wider road governs for cl.49 too. The engine derives one governing road for both rules. The Knightsbridge (cl.46, 59.90 m) and Life (cl.46, 55.32 m if Soi Charoen Suk is public) approvals are consistent with this.",
    ],
  },
  {
    id: "bma2544.cl49.p2",
    layer: "building-control",
    title: "Height from a road ≥ 80 m within 100 m",
    constraint: { kind: "height-plane-wide-road", slope: 2, minRoadWidth: 80, withinM: 100, minAccessWidth: 12 },
    citation: { instrument: BMA, clause: "cl.49 para 2", clauseTh: "ข้อ ๔๙ วรรคสอง" },
    excerpts: [{ file: "bma-bco-2544", page: 36, from: "กรณีอาคารตั้งอยู่ริม", before: "ข้อ ๕๐", read: "ocr" }],
    gloss:
      "A building on or within 100 m of a public road at least 80 m wide, with an access from the building to that road at least 12 m wide, has its height computed from the width of the widest public road.",
    notes: ["OPEN QUESTION: modelled as the plane's road width replaced by the wide road's width, distances unchanged. No reference building exercises it."],
  },
  {
    id: "bma2544.cl50",
    layer: "building-control",
    title: "Building line setback from public roads",
    constraint: {
      kind: "road-setback",
      narrowRoadBelow: 6,
      narrowFromCentre: 3,
      bands: [{ rowBelow: 10, fromCentre: 6 }, { rowAtMost: 20, fractionOfRow: 0.1 }, { fromBoundary: 2 }],
    },
    citation: { instrument: BMA, clause: "cl.50", clauseTh: "ข้อ ๕๐" },
    excerpts: [
      { file: "bma-bco-2544", page: 36, from: "ข้อ ๕๐", read: "ocr" },
      {
        file: "bma-bco-2544",
        page: 37,
        from: "(๑) ถ้าถนนสาธารณะนั้นมีความกว้างน้อยกว่า",
        before: "ข้อ ๕๑",
        read: "ocr",
        fix: [
          {
            ocr: "ขึ้นไป•แต่",
            text: "ขึ้นไป\nแต่",
            evidence: `${IMG("bma-bco-2544", 37)}: no printed character between ขึ้นไป and แต่ไม่เกิน; the • is a speck in the left margin`,
          },
          {
            ocr: "กึ้งกลางถนนสาธารณะอย่างน้อย ๖",
            text: "กึ่งกลางถนนสาธารณะอย่างน้อย ๖",
            evidence: `${IMG("bma-bco-2544", 37)}: item (๑) prints กึ่งกลาง with mai ek (short vertical stroke); 2x OCR reads mai tho`,
          },
          { ocr: "๑ไน๑๐", text: "๑\nใน ๑๐", evidence: `${IMG("bma-bco-2544", 37)}: printed ๑ ใน ๑๐ with sara ai mai muan (ใ)` },
        ],
      },
    ],
    gloss:
      "Near a public road under 6 m wide, the building line must be at least 3 m from the road's centre line. Buildings over 2 storeys or 8 m, large buildings, row houses, shophouses, commercial buildings, factories, public buildings, warehouses and signs (except houses of at most 3 storeys or 10 m and 1,000 m²) must be set back: road under 10 m, 6 m from the centre line; 10–20 m, 1/10 of the road width from its boundary; over 20 m, 2 m from its boundary.",
  },
  {
    id: "bma2544.cl52.1",
    layer: "building-control",
    title: "Open space ≥ 30% of land (residential)",
    applies: CONDO,
    constraint: { kind: "open-space-of-land", minPercent: 30 },
    citation: { instrument: BMA, clause: "cl.52 (1)", clauseTh: "ข้อ ๕๒ (๑)" },
    excerpts: [{ file: "bma-bco-2544", page: 37, from: "ข้อ ๕๒", to: "ของพื้นที่ที่ดิน", read: "ocr" }],
    gloss: "Each building must have open space as follows: (1) a residential building, at least 30 in 100 parts of the land area.",
  },
  {
    id: "bma2544.cl52.6",
    layer: "building-control",
    title: "Front open space for buildings over 2 storeys",
    constraint: { kind: "front-open-space", minWidth: 6, minWidthOver3Floors: 12, minLengthPerimeterFraction: 1 / 6, internalRoadMinWidth: 6 },
    citation: { instrument: BMA, clause: "cl.52 (6)", clauseTh: "ข้อ ๕๒ (๖)" },
    excerpts: [
      {
        file: "bma-bco-2544",
        page: 38,
        from: "(๖) อาคารพาณิชย์",
        to: "ที่ว่างนี้อาจใช้ร่วมกับที่ว่างของอาคารอื่นได้",
        read: "ocr",
        fix: [
          { ocr: "ไม่อยูริม", text: "ไม่อยู่ริม", evidence: `${IMG("bma-bco-2544", 38)}: printed ไม่อยู่ริม with mai ek; 3x OCR drops it` },
          {
            ocr: "ไม่น้อยกว่า 6 เมตร\nอาคารตามวรรคหนึ่ง",
            text: "ไม่น้อยกว่า ๖ เมตร\nอาคารตามวรรคหนึ่ง",
            evidence: `${IMG("bma-bco-2544", 38)}: printed in Thai digits, ๖ เมตร; 2x OCR returns a Latin 6`,
          },
        ],
      },
    ],
    gloss:
      "Commercial buildings, industrial buildings, warehouses, public buildings and buildings over 2 storeys or 8 m (except houses of at most 3 storeys not on a public way) need front open space at least 6 m wide, 12 m if over 3 storeys, continuous for at least 1/6 of the building's outer perimeter (side space joined to the front may count), connected to an internal road at least 6 m wide leading to a public way (clear height 5 m under a building). The space may be shared with other buildings.",
    notes: ["cl.53 (buildings on a public way exempt from 52(6)) is not modelled; all three EIAs apply 52(6)."],
  },
];
