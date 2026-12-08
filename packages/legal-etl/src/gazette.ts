// Searches the Royal Gazette's own index (ratchakitcha.soc.go.th/search-result)
// across all categories. Each result carries the citation the Gazette lists for it.
import type { BrowserSession } from "./browser.ts";

export interface IndexEntry {
  title: string;
  url: string;
  date_th: string;
  citation_text: string; // e.g. "เล่ม ๑๓๖ ตอนที่ ๗๑ ก หน้า ๒๗"
}

export interface SearchQuery {
  keyword: string;
  field?: "title" | "content";
  from?: string; // dd/mm/BE year
  to?: string;
}

const SEARCH_URL = "https://ratchakitcha.soc.go.th/search-result";
const MAX_PAGES = 30;

const toArabic = (s: string) => s.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50));
const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

export function todayBE(): string {
  const [y, m, d] = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }).split("-");
  return `${d}/${m}/${Number(y) + 543}`;
}

export async function searchGazette(browser: BrowserSession, q: SearchQuery): Promise<{ entries: IndexEntry[]; total: number }> {
  const entries: IndexEntry[] = [];
  let total = 0;
  for (let pageNo = 0; pageNo < MAX_PAGES; pageNo++) {
    const r = await browser.submitForm(SEARCH_URL, [
      ["tab-value", "1"],
      ["search-keyword", q.keyword],
      ["search-field", q.field ?? "title"],
      ["book", ""],
      ["session", ""],
      ["date-from", q.from ?? ""],
      ["date-to", q.to ?? ""],
      ["page_no", String(pageNo)],
    ]);
    const html = r.html;
    // A challenge that cleared reloads the results, so the page text decides success, not the first status.
    if (!html.includes("ผลการค้นหาข้อมูล")) throw new Error(`Gazette search failed (${r.error ?? `HTTP ${r.status}`}) for ${JSON.stringify(q)}`);
    const shown = /แสดงข้อมูล\s*([๐-๙\d,]+)\s*-\s*([๐-๙\d,]+)\s*จาก<\/span>\s*<span[^>]*>“([๐-๙\d,]+)”/.exec(html);
    if (!shown) break; // no results
    total = Number(toArabic(shown[3]).replace(/,/g, ""));
    const re =
      /<a target="_blank" href="([^"]+)" class="m-b-10"[^>]*>([\s\S]*?)<\/a>[\s\S]*?post-date[^>]*>[\s\S]*?<\/i>([^<]*)<\/span>[\s\S]*?fa-file-alt[^>]*><\/i>([^<]*)<\/span>/g;
    const before = entries.length;
    for (const m of html.matchAll(re)) entries.push({ url: m[1], title: clean(m[2]), date_th: clean(m[3]), citation_text: clean(m[4]) });
    // A page that reports results but yields none means the page layout changed: fail loudly.
    if (entries.length === before) throw new Error(`Gazette results page ${pageNo} could not be parsed for ${JSON.stringify(q)}`);
    if (Number(toArabic(shown[2]).replace(/,/g, "")) >= total) break;
  }
  return { entries, total };
}
