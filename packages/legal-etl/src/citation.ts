// Reads the Royal Gazette citation printed at the top of a gazette page:
//   หน้า ๒๗  เล่ม ๑๓๖ ตอนที่ ๗๑ ก  ราชกิจจานุเบกษา  ๒๙ พฤษภาคม ๒๕๖๒
// from the PDF text layer, or by OCR (macOS Vision) when the page is a scan or
// its text layer is unreadable. The same parser reads the Gazette search index.
import { pdfkit } from "./pdf.ts";

export interface Citation {
  volume: number | null; // เล่ม
  section: string | null; // ตอนที่ / ตอนพิเศษ, number and series letter, e.g. "71 ก"
  special_section: boolean; // ตอนพิเศษ
  page: number | null; // หน้า
  date: string | null; // ISO date of publication
  date_th: string | null; // as printed, Thai digits converted
}

export interface CitationReading {
  method: "text_layer" | "ocr" | "visual_check";
  detail?: string; // OCR render scale, or who checked the page image
  printed: string; // the header text the citation was parsed from
  citation: Citation;
}

// Thai vowel and tone marks above and below the line, plus the private-use
// code points (U+F700–U+F71F) that older Thai PDF fonts emit for them. Text
// layers and OCR both lose or mangle these, so matching ignores them.
const MARKS = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\uF700-\uF71F]/g;
const strip = (s: string) => s.replace(MARKS, "");

const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const ABBR = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const BARE = MONTHS.map(strip);
const NOT_MONTH = `(?!\\d)(?!\\s*(?:${BARE.join("|")}))`;

const toArabic = (s: string) => s.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50));

const RE = {
  page: /หนา\s*(\d+)/,
  volume: /เลม\s*(\d+)/,
  special: /ตอนพเศษ/,
  // "ตอนที่ ๗๑ ก" / "ตอนพิเศษ ๖๖ ง"; the series letter may be missing (1979) or apart.
  section: new RegExp(`ตอน(?:ท|พเศษ)\\s*(\\d+)${NOT_MONTH}(?:\\s*([กขคง])(?=\\s|$))?`),
  // OCR sometimes moves the number away from "ตอนที่": take a "๑๓ ก" token that is not the page or volume.
  sectionToken: /(?<=^|\s)(?<!(?:หนา|เลม)\s*)(\d+)\s*([กขคง])(?=\s|$)/,
  letter: /(?<=^|\s)([กขคง])(?=\s|$)/,
  date: new RegExp(`(\\d{1,2})\\s*(${BARE.join("|")})\\s*(\\d{4})`),
};

export function parseCitation(text: string): Citation {
  let t = toArabic(text);
  ABBR.forEach((a, i) => (t = t.split(a).join(` ${MONTHS[i]} `)));
  t = strip(t)
    .replace(/[|_()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const page = RE.page.exec(t);
  const volume = RE.volume.exec(t);
  const sec = RE.section.exec(t);
  let section: string | null = null;
  if (sec) {
    const letter = sec[2] ?? RE.letter.exec(t)?.[1];
    section = letter ? `${sec[1]} ${letter}` : sec[1];
  } else if (/ตอน/.test(t)) section = RE.sectionToken.exec(t)?.slice(1, 3).join(" ") ?? null;
  const d = RE.date.exec(t);
  const m = d ? BARE.indexOf(d[2]) : -1;
  return {
    volume: volume ? Number(volume[1]) : null,
    section,
    special_section: RE.special.test(t),
    page: page ? Number(page[1]) : null,
    date: d && m >= 0 ? `${Number(d[3]) - 543}-${String(m + 1).padStart(2, "0")}-${d[1].padStart(2, "0")}` : null,
    date_th: d && m >= 0 ? `${d[1]} ${MONTHS[m]} ${d[3]}` : null,
  };
}

export const isComplete = (c: Citation) => c.volume !== null && c.section !== null && c.page !== null && c.date !== null;

// Pages printed before the series letters (ก, ง) were introduced carry only the
// section number, so a letter present on one side only is not a disagreement.
const sameSection = (a: string | null, b: string | null) => {
  if (a === b) return true;
  const [an, al] = (a ?? "").split(" "),
    [bn, bl] = (b ?? "").split(" ");
  return an === bn && (!al || !bl);
};
export const sameCitation = (a: Citation, b: Citation) =>
  a.volume === b.volume && sameSection(a.section, b.section) && a.special_section === b.special_section && a.page === b.page && a.date === b.date;

// How the citation printed on the page compares with the Gazette index:
// "exact", "series_letter_not_printed" (the index adds a ก/ง letter the old page
// does not print; every other field agrees), or "differs".
export type CitationMatch = "exact" | "series_letter_not_printed" | "differs";
export function compareCitation(page: Citation, index: Citation): { match: CitationMatch; difference?: string } {
  if (!sameCitation(page, index)) return { match: "differs", difference: `page reads ${formatCitation(page)}, index lists ${formatCitation(index)}` };
  if (page.section === index.section) return { match: "exact" };
  return { match: "series_letter_not_printed", difference: `page prints section ${page.section ?? "?"}, index lists ${index.section ?? "?"}` };
}

export const formatCitation = (c: Citation) =>
  `Vol. ${c.volume ?? "?"}, ${c.special_section ? "special section" : "section"} ${c.section ?? "?"}, p. ${c.page ?? "?"}, ${c.date ?? "?"}`;

// The header sits in the first lines of the page; the rest of the page can
// contain other dates and page references, so only its start is parsed.
const head = (pageText: string) => pageText.replace(/\s+/g, " ").trim().slice(0, 260);

const OCR_SCALES = "2,3,4,6";
function ocrTop(pdfPath: string, page: number): { scale: string; text: string }[] {
  const out = pdfkit(["ocr", pdfPath, String(page), "0.2", OCR_SCALES]);
  return out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [scale, , ...rest] = line.split("\t");
      return { scale, text: rest.join("\t").trim() };
    });
}

// Reads the citation printed on page 1. Order: the text layer; then OCR of the
// header at several render scales; then a person's reading of the page image,
// recorded in the catalogue for scans that OCR misreads. A reading is taken
// when it is complete and, if the Gazette index lists the item, agrees with it.
// When none agrees, the most common complete reading is returned so the
// disagreement is reported, never hidden.
export function readCitation(
  pdfPath: string,
  page1Text: string,
  indexed?: Citation,
  visual?: { printed: string; by: string },
): { citation: Citation | null; readings: CitationReading[] } {
  const readings: CitationReading[] = [];
  const good = (c: Citation) => isComplete(c) && (!indexed || sameCitation(c, indexed));
  const add = (r: CitationReading) => {
    if (!readings.some((x) => x.method === r.method && x.printed === r.printed)) readings.push(r);
    return good(r.citation);
  };
  if (page1Text.trim()) {
    const printed = head(page1Text);
    if (add({ method: "text_layer", printed, citation: parseCitation(printed) })) return { citation: readings.at(-1)!.citation, readings };
  }
  let hit: CitationReading | undefined;
  for (const o of ocrTop(pdfPath, 1)) {
    const r: CitationReading = { method: "ocr", detail: `rendered at ${o.scale}x`, printed: o.text, citation: parseCitation(o.text) };
    if (add(r) && !hit) hit = r;
  }
  if (hit) return { citation: hit.citation, readings };
  if (visual) {
    const r: CitationReading = { method: "visual_check", detail: visual.by, printed: visual.printed, citation: parseCitation(visual.printed) };
    add(r);
    return { citation: r.citation, readings };
  }
  const complete = readings.filter((r) => isComplete(r.citation));
  const votes = new Map<string, number>();
  for (const r of complete) votes.set(JSON.stringify(r.citation), (votes.get(JSON.stringify(r.citation)) ?? 0) + 1);
  const top = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
  return { citation: top ? JSON.parse(top[0]) : (readings.at(-1)?.citation ?? null), readings };
}
