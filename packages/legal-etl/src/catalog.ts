// Every legal source the rule engine depends on: what it is, where the
// official copy lives, and what it amends. Edit this file to add a source;
// `pnpm legal:download` turns it into manifest.json and REPORT.md.

export type Role =
  | "primary_gazette" // the Royal Gazette publication of the instrument itself
  | "amendment" // a later instrument, published in the Gazette, that changes it
  | "correction" // a Gazette correction notice (แก้คำผิด)
  | "related" // Gazette item that affects how the instrument applies (court ruling)
  | "primary_official" // issuer's own official copy where the Gazette does not apply
  | "secondary_copy" // a copy from a non-official publisher (ASA)
  | "draft"; // not law

export type Via = "browser" | "http";

export interface SourceFile {
  id: string;
  instrument: string;
  title_th: string;
  title_en: string;
  instrument_type: string;
  role: Role;
  url: string;
  via: Via;
  amends?: string[]; // ids of files this one changes
  copy_of?: string; // for secondary copies: the file id they reproduce
  // Where to find this item in the Gazette's own search index: keyword and
  // publication date (dd/mm/BE year), used to read the index citation.
  gazette?: { keyword: string; date: string };
  unverified?: string; // why no Gazette original backs this file
  alt_urls?: string[]; // other official URLs for the same file; fetch checks they serve the same bytes
  // A person's reading of the page-1 header, for scans where OCR misreads the
  // digits. Used only when no text-layer or OCR reading agrees with the Gazette index.
  visual?: { printed: string; by: string };
  note?: string;
  optional?: "eia";
  dir?: "legal" | "eia";
  local_copy?: string; // existing file under .data/ hashed instead of downloading
}

export interface CurrencyCheck {
  keyword: string; // Gazette title search
  relevant: RegExp; // titles that could change the instrument
  since?: string; // dd/mm/BE: only results published on or after this date
}

export interface Instrument {
  id: string;
  title_th: string;
  title_en: string;
  currency: string; // how currency was established, for REPORT.md
  checks: CurrencyCheck[];
  reviewed: Record<string, string>; // Gazette URLs seen in checks and judged not to amend, with the reason
}

const G = "https://ratchakitcha.soc.go.th/documents/";
const ASA = "https://download.asa.or.th/03media/04law/";

export const INSTRUMENTS: Instrument[] = [
  {
    id: "tpa2562",
    title_th: "พระราชบัญญัติการผังเมือง พ.ศ. ๒๕๖๒",
    title_en: "Town Planning Act B.E. 2562 (2019)",
    currency:
      "Gazette title search for พระราชบัญญัติการผังเมือง, all categories, 2562 to today: no amending Act or Emergency Decree after 29 May 2562. The (No. 4) Act of 2558 amended the 2518 Act, which the 2562 Act repealed.",
    checks: [{ keyword: "พระราชบัญญัติการผังเมือง", relevant: /^(พระราชบัญญัติ|พระราชกำหนด)การผังเมือง/, since: "29/05/2562" }],
    reviewed: {},
  },
  {
    id: "bca2522",
    title_th: "พระราชบัญญัติควบคุมอาคาร พ.ศ. ๒๕๒๒",
    title_en: "Building Control Act B.E. 2522 (1979)",
    currency:
      "A Gazette title search for พระราชบัญญัติควบคุมอาคาร over all dates (487 results, mostly decrees extending the Act to new municipalities) lists the original and the amending Acts No. 2 (2535), 3 (2543), 4 (2550) and 5 (2558). Each run repeats the search from the No. 5 Act's publication to today. Two Constitutional Court rulings on section 40 (13/2552 and 25/2568) are kept as related items because they bear on that section's validity.",
    checks: [{ keyword: "พระราชบัญญัติควบคุมอาคาร", relevant: /^(พระราชบัญญัติควบคุมอาคาร|พระราชกำหนด|คำวินิจฉัยของศาลรัฐธรรมนูญ)/, since: "27/08/2558" }],
    reviewed: {},
  },
  {
    id: "bkk-plan-2556",
    title_th: "กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖",
    title_en: "Ministerial Regulation enforcing the Bangkok Comprehensive Plan B.E. 2556 (2013)",
    currency:
      "Gazette title search for ผังเมืองรวมกรุงเทพมหานคร, all categories, from 16 May 2556: the correction notice of 9 Oct 2556 and the BMA Ordinance of 2569 that amends the plan (issued under the 2562 Act, s.33 and s.111). The gazette copy of the plan includes the maps and annexed lists (288 pages). ASA's download page lists the same 2569 amendment.",
    checks: [{ keyword: "ผังเมืองรวมกรุงเทพมหานคร", relevant: /ผังเมืองรวมกรุงเทพมหานคร/, since: "16/05/2556" }],
    reviewed: {
      [G + "2060987.pdf"]: "BMA implementing regulation (ระเบียบ) for applying the plan, not an amendment of it",
    },
  },
  {
    id: "mr33",
    title_th: "กฎกระทรวง ฉบับที่ ๓๓ (พ.ศ. ๒๕๓๕) ออกตามความในพระราชบัญญัติควบคุมอาคาร พ.ศ. ๒๕๒๒",
    title_en: "Ministerial Regulation No. 33 B.E. 2535 (1992): high-rise and extra-large buildings",
    currency:
      "Amending regulations found in the Gazette: No. 42 (2537, exempts mechanical car parks), No. 50 (2540) and No. 69 (2564). ASA's consolidated text (updated to No. 69) cites the same three and no later one. Each run lists every Gazette title containing ควบคุมอาคาร since MR 68 (3 Dec 2563); every ministerial regulation among them was read, and none after No. 69 touches No. 33. MR 50 is itself only an amendment of No. 33 and has not been amended.",
    checks: [{ keyword: "ควบคุมอาคาร", relevant: /^กฎกระทรวง/, since: "03/12/2563" }],
    reviewed: {
      [G + "17162927.pdf"]: "2564 regulation prescribing application and permit forms; cites MR 8 and MR 47 only",
      [G + "17162928.pdf"]: "2564 regulation on permit procedures; cites MR 10, 29, 45, 56 and 57 only",
      [G + "17166353.pdf"]: "MR 70 (2564) amends MR 7 (2528) fees",
      [G + "16156.pdf"]: "MR 71 (2566) amends MR 44 (2538) wastewater",
      [G + "94829.pdf"]: "MR 72 (2568) amends MR 11 (2528) solar panels",
      [G + "47014.pdf"]: "signage regulation (No. 2) 2567, not MR 33/55",
      [G + "140A052N0000000000100.pdf"]: "hotel safety regulation 2566, not MR 33/55",
    },
  },
  {
    id: "mr55",
    title_th: "กฎกระทรวง ฉบับที่ ๕๕ (พ.ศ. ๒๕๔๓) ออกตามความในพระราชบัญญัติควบคุมอาคาร พ.ศ. ๒๕๒๒",
    title_en: "Ministerial Regulation No. 55 B.E. 2543 (2000): building form, open space and setbacks",
    currency:
      "Amending regulations: No. 58 (2546), No. 61 (2550), No. 66 (2559) and No. 68 (2563). ASA's consolidated text (updated to No. 68) cites the same four. The gazette texts of Nos. 58, 61, 66 and 68 name No. 55; Nos. 69–72 and the two 2564 procedural regulations were read and do not. No. 58 is missing from the Gazette's search index (the whole of Vol. 120, Sect. 13 ก is); its original is served at the Gazette's legacy /DATA/PDF/ path.",
    checks: [
      { keyword: "ควบคุมอาคาร", relevant: /^กฎกระทรวง/, since: "03/12/2563" },
      { keyword: "ฉบับที่ ๕๘ (พ.ศ. ๒๕๔๖)", relevant: /ควบคุมอาคาร/ },
    ],
    reviewed: {
      [G + "17166352.pdf"]: "MR 69 (2564) amends MR 33, catalogued there",
      [G + "17162927.pdf"]: "2564 regulation prescribing application and permit forms; cites MR 8 and MR 47 only",
      [G + "17162928.pdf"]: "2564 regulation on permit procedures; cites MR 10, 29, 45, 56 and 57 only",
      [G + "17166353.pdf"]: "MR 70 (2564) amends MR 7 (2528) fees",
      [G + "16156.pdf"]: "MR 71 (2566) amends MR 44 (2538) wastewater",
      [G + "94829.pdf"]: "MR 72 (2568) amends MR 11 (2528) solar panels",
      [G + "47014.pdf"]: "signage regulation (No. 2) 2567, not MR 33/55",
      [G + "140A052N0000000000100.pdf"]: "hotel safety regulation 2566, not MR 33/55",
    },
  },
  {
    id: "bma-bco-2544",
    title_th: "ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. ๒๕๔๔",
    title_en: "BMA Building Control Ordinance B.E. 2544 (2001)",
    currency:
      "Gazette title and full-text searches for ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร find only the 2544 original; later BMA ordinances under the Building Control Act cover signs and restricted zones and do not amend it. ASA lists no amendment either.",
    checks: [{ keyword: "ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร", relevant: /^ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร/ }],
    reviewed: {},
  },
  {
    id: "bkk-plan-draft4",
    title_th: "ร่างผังเมืองรวมกรุงเทพมหานคร (ปรับปรุงครั้งที่ ๔) เอกสารปิดประกาศ ๙๐ วัน",
    title_en: "Draft 4th revision of the Bangkok Comprehensive Plan, 90-day public posting documents (DRAFT, not law)",
    currency: "Draft. The file list is read live from the BMA posting page on every run; verify reports added or removed documents.",
    checks: [],
    reviewed: {},
  },
  {
    id: "ocs-28-2536",
    title_th: "ความเห็นคณะกรรมการกฤษฎีกา เรื่องเสร็จที่ ๒๘/๒๕๓๖",
    title_en: "Council of State opinion 28/2536 (1993)",
    currency: "An opinion, not legislation; it is not amended. The copy is the signed PDF published by the Office of the Council of State.",
    checks: [],
    reviewed: {},
  },
  {
    id: "eia",
    title_th: "รายงานการประเมินผลกระทบสิ่งแวดล้อม (อาคารอ้างอิง)",
    title_en: "EIA reports of the reference buildings (optional, --eia)",
    currency: "Evidence for golden tests, not law.",
    checks: [],
    reviewed: {},
  },
];

const gz = (
  id: string,
  instrument: string,
  role: Role,
  doc: string,
  title_th: string,
  title_en: string,
  instrument_type: string,
  keyword: string,
  date: string,
  extra: Partial<SourceFile> = {},
): SourceFile => ({ id, instrument, role, url: G + doc, via: "browser", title_th, title_en, instrument_type, gazette: { keyword, date }, ...extra });

const MR = "ministerial regulation";
const BCA = "ออกตามความในพระราชบัญญัติควบคุมอาคาร พ.ศ. ๒๕๒๒";

export const FILES: SourceFile[] = [
  // 1. Town Planning Act
  gz(
    "tpa2562",
    "tpa2562",
    "primary_gazette",
    "17082728.pdf",
    "พระราชบัญญัติการผังเมือง พ.ศ. ๒๕๖๒",
    "Town Planning Act B.E. 2562 (2019)",
    "act",
    "พระราชบัญญัติการผังเมือง",
    "29/05/2562",
    {
      alt_urls: ["https://www.ratchakitcha.soc.go.th/DATA/PDF/2562/A/071/T_0027.PDF"],
      note: "Primary URL is the one the Gazette's own search lists; the legacy /DATA/PDF/ path serves the same bytes to a browser.",
    },
  ),

  // 2. Building Control Act and amending Acts
  gz(
    "bca2522",
    "bca2522",
    "primary_gazette",
    "1421221.pdf",
    "พระราชบัญญัติควบคุมอาคาร พ.ศ. ๒๕๒๒",
    "Building Control Act B.E. 2522 (1979)",
    "act",
    "ควบคุมอาคาร",
    "14/05/2522",
    {
      visual: {
        printed: "ฉบับพิเศษ หน้า ๑ เล่ม ๙๖ ตอนที่ ๘๐ ราชกิจจานุเบกษา ๑๔ พฤษภาคม ๒๕๒๒",
        by: "model reading (Claude, Amp agent) of the rendered page-1 header image, 2026-12-08; OCR confuses ๙ with ๔/๕/๘ on this scan",
      },
    },
  ),
  gz(
    "bca2535",
    "bca2522",
    "amendment",
    "1625170.pdf",
    "พระราชบัญญัติควบคุมอาคาร (ฉบับที่ ๒) พ.ศ. ๒๕๓๕",
    "Building Control Act (No. 2) B.E. 2535 (1992)",
    "act",
    "ควบคุมอาคาร",
    "06/04/2535",
    {
      amends: ["bca2522"],
      visual: {
        printed: "หน้า ๑ เล่ม ๑๐๙ ตอนที่ ๓๙ ราชกิจจานุเบกษา ๖ เมษายน ๒๕๓๕",
        by: "model reading (Claude, Amp agent) of the rendered page-1 header image, 2026-12-08; OCR confuses ๙ with ๔/๕/๘ on this scan",
      },
    },
  ),
  gz(
    "bca2543",
    "bca2522",
    "amendment",
    "538553672217396040.pdf",
    "พระราชบัญญัติควบคุมอาคาร (ฉบับที่ ๓) พ.ศ. ๒๕๔๓",
    "Building Control Act (No. 3) B.E. 2543 (2000)",
    "act",
    "ควบคุมอาคาร",
    "15/05/2543",
    { amends: ["bca2522"] },
  ),
  gz(
    "bca2550",
    "bca2522",
    "amendment",
    "228665.pdf",
    "พระราชบัญญัติควบคุมอาคาร (ฉบับที่ ๔) พ.ศ. ๒๕๕๐",
    "Building Control Act (No. 4) B.E. 2550 (2007)",
    "act",
    "ควบคุมอาคาร",
    "16/10/2550",
    { amends: ["bca2522"] },
  ),
  gz(
    "bca2558",
    "bca2522",
    "amendment",
    "2050116.pdf",
    "พระราชบัญญัติควบคุมอาคาร (ฉบับที่ ๕) พ.ศ. ๒๕๕๘",
    "Building Control Act (No. 5) B.E. 2558 (2015)",
    "act",
    "ควบคุมอาคาร",
    "27/08/2558",
    { amends: ["bca2522"] },
  ),
  gz(
    "ccr-13-2552",
    "bca2522",
    "related",
    "1802694.pdf",
    "คำวินิจฉัยของศาลรัฐธรรมนูญ ที่ ๑๓/๒๕๕๒ (พระราชบัญญัติควบคุมอาคาร มาตรา ๔๐ (๒) และมาตรา ๔๒)",
    "Constitutional Court ruling 13/2552 (2009) on Building Control Act s.40(2) and s.42",
    "constitutional court ruling",
    "ควบคุมอาคาร",
    "02/12/2552",
    { amends: ["bca2522"] },
  ),
  gz(
    "ccr-25-2568",
    "bca2522",
    "related",
    "100682.pdf",
    "คำวินิจฉัยของศาลรัฐธรรมนูญ ที่ ๒๕/๒๕๖๘ (พระราชบัญญัติควบคุมอาคาร มาตรา ๔๐)",
    "Constitutional Court ruling 25/2568 (2025) on Building Control Act s.40",
    "constitutional court ruling",
    "ควบคุมอาคาร",
    "30/12/2568",
    { amends: ["bca2522"] },
  ),

  // 3. Bangkok Comprehensive Plan 2556
  gz(
    "plan2556",
    "bkk-plan-2556",
    "primary_gazette",
    "1969710.pdf",
    "กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖",
    "Ministerial Regulation enforcing the Bangkok Comprehensive Plan B.E. 2556 (2013), with maps and annexed lists",
    MR,
    "ผังเมืองรวมกรุงเทพมหานคร",
    "16/05/2556",
  ),
  gz(
    "plan2556-correction",
    "bkk-plan-2556",
    "correction",
    "1986945.pdf",
    "แก้คำผิด กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖",
    "Correction notice to the 2013 Bangkok Comprehensive Plan",
    "correction notice",
    "ผังเมืองรวมกรุงเทพมหานคร",
    "09/10/2556",
    { amends: ["plan2556"] },
  ),
  gz(
    "plan2556-bma2569",
    "bkk-plan-2556",
    "amendment",
    "108120.pdf",
    "ข้อบัญญัติกรุงเทพมหานคร เรื่อง ให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๖๙",
    "BMA Ordinance amending the 2013 Bangkok Comprehensive Plan B.E. 2569 (2026)",
    "BMA ordinance",
    "ผังเมืองรวมกรุงเทพมหานคร",
    "13/03/2569",
    { amends: ["plan2556"] },
  ),
  {
    id: "asa-mr56-bma-full",
    instrument: "bkk-plan-2556",
    role: "secondary_copy",
    via: "http",
    url: ASA + "cpa/mr56-bma-full.pdf",
    copy_of: "plan2556",
    title_th: "กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖ (ASA)",
    title_en: "2013 Bangkok Comprehensive Plan, ASA copy",
    instrument_type: MR,
  },
  {
    id: "asa-bb69-bma",
    instrument: "bkk-plan-2556",
    role: "secondary_copy",
    via: "http",
    url: ASA + "cpa/bb69-bma.pdf",
    copy_of: "plan2556-bma2569",
    title_th: "ข้อบัญญัติกรุงเทพมหานคร เรื่อง ให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๖๙ (ASA)",
    title_en: "BMA Ordinance 2569 amending the 2013 plan, ASA copy",
    instrument_type: "BMA ordinance",
  },

  // 4a. MR 33 and its amendments (MR 50 among them)
  gz(
    "mr33",
    "mr33",
    "primary_gazette",
    "1624992.pdf",
    `กฎกระทรวง ฉบับที่ ๓๓ (พ.ศ. ๒๕๓๕) ${BCA}`,
    "Ministerial Regulation No. 33 B.E. 2535 (1992)",
    MR,
    "ควบคุมอาคาร",
    "17/02/2535",
    {
      visual: {
        printed: "หน้า ๖ เล่ม ๑๐๙ ตอนที่ ๑๑ ราชกิจจานุเบกษา ๑๗ กุมภาพันธ์ ๒๕๓๕",
        by: "model reading (Claude, Amp agent) of the rendered page-1 header image, 2026-12-08; OCR confuses ๙ with ๔/๕/๘ on this scan; a separate Claude Code session also read ๑๐๙ = 109 from the rendered header",
      },
    },
  ),
  gz(
    "mr42",
    "mr33",
    "amendment",
    "1646618.pdf",
    `กฎกระทรวง ฉบับที่ ๔๒ (พ.ศ. ๒๕๓๗) ${BCA}`,
    "Ministerial Regulation No. 42 B.E. 2537 (1994): exempts mechanical car-park buildings from MR 33",
    MR,
    "ควบคุมอาคาร",
    "31/08/2537",
    { amends: ["mr33"] },
  ),
  gz(
    "mr50",
    "mr33",
    "amendment",
    "1682772.pdf",
    `กฎกระทรวง ฉบับที่ ๕๐ (พ.ศ. ๒๕๔๐) ${BCA}`,
    "Ministerial Regulation No. 50 B.E. 2540 (1997), amending MR 33",
    MR,
    "ควบคุมอาคาร",
    "11/11/2540",
    { amends: ["mr33"] },
  ),
  gz(
    "mr69",
    "mr33",
    "amendment",
    "17166352.pdf",
    `กฎกระทรวง ฉบับที่ ๖๙ (พ.ศ. ๒๕๖๔) ${BCA}`,
    "Ministerial Regulation No. 69 B.E. 2564 (2021), amending MR 33 chapter 2 (fire safety)",
    MR,
    "ควบคุมอาคาร",
    "04/06/2564",
    { amends: ["mr33"] },
  ),
  {
    id: "asa-mr33-upd69",
    instrument: "mr33",
    role: "secondary_copy",
    via: "http",
    url: ASA + "cba/mr/mr35-33-upd69.pdf",
    copy_of: "mr33",
    title_th: "กฎกระทรวง ฉบับที่ ๓๓ (พ.ศ. ๒๕๓๕) ฉบับรวมแก้ไขถึงฉบับที่ ๖๙ (ASA)",
    title_en: "MR 33 consolidated to MR 69, ASA copy",
    instrument_type: MR,
  },

  // 4b. MR 55 and its amendments
  gz(
    "mr55",
    "mr55",
    "primary_gazette",
    "19247.pdf",
    `กฎกระทรวง ฉบับที่ ๕๕ (พ.ศ. ๒๕๔๓) ${BCA}`,
    "Ministerial Regulation No. 55 B.E. 2543 (2000)",
    MR,
    "ควบคุมอาคาร",
    "07/08/2543",
  ),
  {
    id: "mr58",
    instrument: "mr55",
    role: "amendment",
    via: "browser",
    url: "https://www.ratchakitcha.soc.go.th/DATA/PDF/2546/A/013/6.PDF",
    amends: ["mr55"],
    title_th: `กฎกระทรวง ฉบับที่ ๕๘ (พ.ศ. ๒๕๔๖) ${BCA}`,
    title_en:
      "Ministerial Regulation No. 58 B.E. 2546 (2003): adds para. 3 to MR 55 clause 38 and para. 4 to clause 39 (warehouses and factories in IEAT industrial estates)",
    instrument_type: MR,
    note: "Not in the Gazette's search index; served at the Gazette's legacy path /DATA/PDF/<year>/<series>/<section>/<page>.PDF. Does not apply to condominiums, kept for a complete amendment chain.",
  },
  {
    id: "asa-mr58",
    instrument: "mr55",
    role: "secondary_copy",
    via: "http",
    url: ASA + "cba/mr/mr46-58.pdf",
    copy_of: "mr58",
    title_th: `กฎกระทรวง ฉบับที่ ๕๘ (พ.ศ. ๒๕๔๖) ${BCA} (ASA)`,
    title_en: "MR 58, ASA scan",
    instrument_type: MR,
  },
  gz(
    "mr61",
    "mr55",
    "amendment",
    "212167.pdf",
    `กฎกระทรวง ฉบับที่ ๖๑ (พ.ศ. ๒๕๕๐) ${BCA}`,
    "Ministerial Regulation No. 61 B.E. 2550 (2007), replacing MR 55 clause 48",
    MR,
    "ควบคุมอาคาร",
    "26/03/2550",
    { amends: ["mr55"] },
  ),
  gz(
    "mr66",
    "mr55",
    "amendment",
    "2079860.pdf",
    `กฎกระทรวง ฉบับที่ ๖๖ (พ.ศ. ๒๕๕๙) ${BCA}`,
    "Ministerial Regulation No. 66 B.E. 2559 (2016), adding skybridge rules to MR 55",
    MR,
    "ควบคุมอาคาร",
    "19/08/2559",
    { amends: ["mr55"] },
  ),
  gz(
    "mr68",
    "mr55",
    "amendment",
    "17152498.pdf",
    `กฎกระทรวง ฉบับที่ ๖๘ (พ.ศ. ๒๕๖๓) ${BCA}`,
    "Ministerial Regulation No. 68 B.E. 2563 (2020), amending MR 55 definitions and setbacks",
    MR,
    "ควบคุมอาคาร",
    "03/12/2563",
    { amends: ["mr55"] },
  ),
  {
    id: "asa-mr55-upd68",
    instrument: "mr55",
    role: "secondary_copy",
    via: "http",
    url: ASA + "cba/mr/mr43-55-upd68.pdf",
    copy_of: "mr55",
    title_th: "กฎกระทรวง ฉบับที่ ๕๕ (พ.ศ. ๒๕๔๓) ฉบับรวมแก้ไขถึงฉบับที่ ๖๘ (ASA)",
    title_en: "MR 55 consolidated to MR 68, ASA copy",
    instrument_type: MR,
  },
  {
    id: "asa-bcmr55-63",
    instrument: "mr55",
    role: "secondary_copy",
    via: "http",
    url: ASA + "fubr/a1_bcmr55-63.pdf",
    copy_of: "mr55",
    title_th: "กฎกระทรวง ฉบับที่ ๕๕ (พ.ศ. ๒๕๔๓) ฉบับรวม (ASA, ภาคผนวก A1)",
    title_en: "MR 55 consolidated, ASA appendix A1 copy",
    instrument_type: MR,
  },

  // 5. BMA Building Control Ordinance 2544
  gz(
    "bma-bco-2544",
    "bma-bco-2544",
    "primary_gazette",
    "1746579.pdf",
    "ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. ๒๕๔๔",
    "BMA Building Control Ordinance B.E. 2544 (2001)",
    "BMA ordinance",
    "ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร",
    "03/08/2544",
  ),
  {
    id: "asa-bb44-03",
    instrument: "bma-bco-2544",
    role: "secondary_copy",
    via: "http",
    url: ASA + "cba/bb/bb44-03.pdf",
    copy_of: "bma-bco-2544",
    title_th: "ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. ๒๕๔๔ (ASA)",
    title_en: "BMA Building Control Ordinance 2544, ASA copy",
    instrument_type: "BMA ordinance",
  },

  // 7. Council of State opinion
  {
    id: "ocs-28-2536",
    instrument: "ocs-28-2536",
    role: "primary_official",
    via: "browser",
    url: "https://www.ocs.go.th/searchlaw/indexs/download/eyJ1dWlkIjoiMmJhOTQxZGUtNDY5My00Yjg1LWI5OTMtMDU0MjU1ZDhlNjZhIiwiZmlsZW5hbWUiOiLguYDguKPguLfguYjguK3guIfguYDguKrguKPguYfguIjguJfguLXguYggMjgtMjUzNl9zaWduLnBkZiJ9.rvhFwylvWhvapz-mpL6LQrnVlvlSrUfVSQOyp4M-aec",
    title_th: "เรื่องเสร็จที่ ๒๘/๒๕๓๖ เรื่อง การขออนุญาตก่อสร้างอาคารและการใช้ประโยชน์ที่ดินในเขตผังเมืองรวม",
    title_en: "Council of State opinion 28/2536 (1993): building permits and land use within a comprehensive plan area",
    instrument_type: "council of state opinion",
    note: "Found through https://www.ocs.go.th/searchlaw-comment (search 28/2536). Fetched through the browser: the server omits its intermediate certificate, which Node rejects (UNABLE_TO_VERIFY_LEAF_SIGNATURE) and Chrome completes; TLS verification stays on.",
  },

  // Optional: EIA reports of the reference buildings
  {
    id: "eia-10223-report",
    instrument: "eia",
    role: "related",
    via: "http",
    optional: "eia",
    dir: "eia",
    url: "https://eia.onep.go.th/services/web//doc/download-eia?id=10223",
    title_th: "รายงาน EIA โครงการ Life Rama 4 - Asoke (id 10223)",
    title_en: "EIA report, Life Rama 4–Asoke (ONEP id 10223)",
    instrument_type: "EIA report",
  },
  {
    id: "eia-10223-approval",
    instrument: "eia",
    role: "related",
    via: "http",
    optional: "eia",
    dir: "eia",
    url: "https://eia.onep.go.th/services/web//doc/download-eia-approval?id=10223",
    title_th: "ผลการพิจารณารายงาน EIA โครงการ Life Rama 4 - Asoke",
    title_en: "EIA approval letter, Life Rama 4–Asoke (ONEP id 10223)",
    instrument_type: "EIA approval letter",
  },
  {
    id: "eia-8058-report",
    instrument: "eia",
    role: "related",
    via: "http",
    optional: "eia",
    dir: "eia",
    local_copy: "rep_8058.pdf",
    url: "https://eia.onep.go.th/services/web//doc/download-eia?id=8058",
    title_th: "รายงาน EIA โครงการ Knightsbridge Prime Onnut (id 8058)",
    title_en: "EIA report, Knightsbridge Prime Onnut (ONEP id 8058)",
    instrument_type: "EIA report",
  },
  {
    id: "eia-8134-report",
    instrument: "eia",
    role: "related",
    via: "http",
    optional: "eia",
    dir: "eia",
    local_copy: "rep_8134.pdf",
    url: "https://eia.onep.go.th/services/web//doc/download-eia?id=8134",
    title_th: "รายงาน EIA โครงการ Niche Pride Taopoon-Interchange (id 8134)",
    title_en: "EIA report, Niche Pride Taopoon-Interchange (ONEP id 8134)",
    instrument_type: "EIA report",
  },
];

// 6. The draft plan's documents are listed live from this page.
export const DRAFT_PAGE = "https://plan4bangkok.com/process/";
export const DRAFT_ANCHOR = "p90-documents";
