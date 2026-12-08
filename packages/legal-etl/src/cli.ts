// Legal source ETL. Run by hand; it never schedules itself.
//   pnpm legal:download [--eia]   download everything, write manifest.json and REPORT.md
//   pnpm legal:verify [--eia]     re-download and compare with manifest.json
// download exits 1 when anything needs attention (listed at the end and in REPORT.md).
// verify exits 1 when a file changed, 2 when files were unreachable but none changed.
// Needs macOS (PDFKit and Vision, built with swiftc on first use) and Google Chrome,
// which fetches the Royal Gazette through its Cloudflare check. Environment:
// CHROME_PATH (another Chrome binary), ETL_HEADLESS=1, ETL_HUMAN_WAIT_MIN (default 15),
// ETL_DEBUG=1.
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { BrowserSession } from "./browser.ts";
import { DRAFT_ANCHOR, DRAFT_PAGE, FILES, INSTRUMENTS, type Instrument, type SourceFile } from "./catalog.ts";
import { compareCitation, formatCitation, isComplete, parseCitation, readCitation, type Citation, type CitationReading } from "./citation.ts";
import { searchGazette, todayBE } from "./gazette.ts";
import { download, peek, USER_AGENT } from "./http.ts";
import type { CheckResult, FileEntry, HttpFacts, InstrumentEntry, Manifest } from "./manifest.ts";
import { DATA_DIR, EIA_DIR, MANIFEST_PATH, PKG_DIR, REPO_ROOT } from "./paths.ts";
import { readPdfFile } from "./pdf.ts";
import { renderReport } from "./report.ts";

const REPORT_PATH = path.join(PKG_DIR, "REPORT.md");
// Hosts the project depends on beyond the files themselves; fetch records whether they answer.
const HOSTS = ["https://cityplangis.bangkok.go.th/", "https://www.krisdika.go.th/"];

// Optional EIA downloads must leave this much disk free.
const EIA_KEEP_FREE = 2 * 1024 ** 3;

interface Retrieved {
  skipped?: "skipped_low_disk";
  status: number | null;
  final_url: string;
  headers: Record<string, string>;
  error?: string;
  sha256?: string;
  bytes?: number;
  magic?: string;
  file?: string;
}

function routeOf(url: string, localCopy = false): string {
  const u = new URL(url);
  if (u.hostname.endsWith("ratchakitcha.soc.go.th")) return u.pathname.startsWith("/DATA/PDF/") ? "gazette-legacy-path" : "gazette-documents";
  if (u.hostname === "download.asa.or.th") return "asa";
  if (u.hostname === "www.ocs.go.th") return "ocs";
  if (u.hostname.endsWith("google.com")) return "drive-plan4bangkok";
  if (u.hostname === "eia.onep.go.th") return localCopy ? "onep-eia-local-copy" : "onep-eia";
  return u.hostname;
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const rel = (p: string) => path.relative(REPO_ROOT, p);
const formatOf = (magic?: string) => (!magic ? null : magic.startsWith("%PDF") ? "pdf" : magic.startsWith("PK") ? "zip" : "other");
const extOf = (magic?: string) => ({ pdf: ".pdf", zip: ".zip", other: ".bin" })[formatOf(magic) ?? "other"];

function httpFacts(r: { status: number | null; final_url: string; headers: Record<string, string>; error?: string }): HttpFacts {
  const h = r.headers;
  return {
    status: r.status,
    final_url: r.final_url,
    etag: h["etag"] ?? null,
    last_modified: h["last-modified"] ?? null,
    content_length: h["content-length"] ? Number(h["content-length"]) : null,
    content_type: h["content-type"] ?? null,
    content_disposition: h["content-disposition"] ?? null,
    ...(r.error ? { error: r.error } : {}),
  };
}

async function hashFile(file: string) {
  const hash = createHash("sha256");
  let magic = "";
  for await (const chunk of createReadStream(file)) {
    if (magic.length < 8) magic += (chunk as Buffer).subarray(0, 8 - magic.length).toString("latin1");
    hash.update(chunk as Buffer);
  }
  return { sha256: hash.digest("hex"), bytes: (await stat(file)).size, magic };
}

// Downloads one URL. With saveBase the body is written to saveBase + an
// extension chosen from its first bytes; without it the body is only hashed.
async function retrieve(f: { via: string; url: string }, browser: BrowserSession, saveBase?: string, keepFree?: number): Promise<Retrieved> {
  if (f.via === "browser") {
    const r = await browser.get(f.url);
    const out: Retrieved = { status: r.status || null, final_url: r.finalUrl, headers: r.headers };
    if (!r.status) return { ...out, error: r.headers["x-etl-error"] ?? "browser fetch failed" };
    if (r.status !== 200) return out;
    Object.assign(out, { sha256: sha256(r.body), bytes: r.body.length, magic: r.body.subarray(0, 8).toString("latin1") });
    if (saveBase) await writeFile((out.file = saveBase + extOf(out.magic)), r.body);
    return out;
  }
  const tmp = saveBase ? saveBase + ".download" : undefined;
  const r = await download(f.url, tmp, { keepFree });
  const out: Retrieved = {
    status: r.status,
    final_url: r.finalUrl,
    headers: r.headers,
    error: r.error,
    sha256: r.sha256,
    bytes: r.bytes,
    magic: r.magic,
    skipped: r.skipped,
  };
  if (tmp && r.ok) await rename(tmp, (out.file = saveBase + extOf(r.magic)));
  return out;
}

// The draft plan's posting documents, read live from the BMA page.
async function listDraft(): Promise<{ files: SourceFile[]; listing: Manifest["draft_listing"] }> {
  const page = path.join(DATA_DIR, "draft4-posting-page.html");
  const r = await download(DRAFT_PAGE, page);
  const listing = {
    url: `${DRAFT_PAGE}#${DRAFT_ANCHOR}`,
    http: httpFacts({ status: r.status, final_url: r.finalUrl, headers: r.headers, error: r.error }),
    sha256: r.sha256 ?? null,
    documents: 0,
  };
  if (!r.ok) throw Object.assign(new Error(`draft listing unreachable: ${r.status ?? r.error}`), { listing });
  const html = await readFile(page, "utf8");
  const start = html.indexOf(`class="${DRAFT_ANCHOR}"`);
  if (start < 0) throw Object.assign(new Error(`draft listing: no ${DRAFT_ANCHOR} block on the page`), { listing });
  const re =
    /<a class="p90-item[^"]*"\s+href="https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\/[^"]*"[\s\S]*?<span class="p90-number">(\d+)<\/span>\s*<span class="p90-title">([\s\S]*?)<\/span>/g;
  const files: SourceFile[] = [...html.slice(start).matchAll(re)].map(([, drive, n, title]) => ({
    id: `draft4-${n.padStart(2, "0")}`,
    instrument: "bkk-plan-draft4",
    role: "draft",
    via: "http",
    url: `https://drive.usercontent.google.com/download?id=${drive}&export=download&confirm=t`,
    title_th: title.replace(/\s+/g, " ").trim(),
    title_en: `Draft 4th-revision Bangkok plan, 90-day posting document ${n} (DRAFT, not law)`,
    instrument_type: "draft plan document",
    note: `Item ${n} of ${DRAFT_PAGE}#${DRAFT_ANCHOR}, Google Drive file ${drive}.`,
  }));
  listing.documents = files.length;
  return { files, listing };
}

async function gazetteIndex(f: SourceFile, browser: BrowserSession, problems: string[]) {
  const { keyword, date } = f.gazette!;
  try {
    const { entries } = await searchGazette(browser, { keyword, from: date, to: date });
    const e = entries.find((x) => x.url === f.url);
    if (!e) {
      problems.push(`${f.id}: not found in the Gazette index under “${keyword}” on ${date}`);
      return null;
    }
    return { title: e.title, date_th: e.date_th, citation_text: e.citation_text, citation: parseCitation(`${e.date_th} ${e.citation_text}`) };
  } catch (err) {
    problems.push(`${f.id}: Gazette index search failed: ${(err as Error).message}`);
    return null;
  }
}

async function fetchOne(f: SourceFile, browser: BrowserSession, problems: string[]): Promise<FileEntry> {
  const dir = f.dir === "eia" ? EIA_DIR : DATA_DIR;
  await mkdir(dir, { recursive: true });
  const fetched_at = new Date().toISOString();
  // EIA reports are 0.4–2 GB: a copy already on disk is hashed, and the URL is only asked for headers.
  const existing =
    f.dir === "eia"
      ? [f.local_copy, `${f.id}.pdf`, `${f.id}.zip`]
          .filter((n): n is string => !!n)
          .map((n) => path.join(dir, n))
          .find((p) => existsSync(p))
      : undefined;
  let got: Retrieved;
  if (existing) {
    const h = await peek(f.url);
    got = { status: h.status, final_url: h.finalUrl, headers: h.headers, error: h.error, ...(await hashFile(existing)), file: existing };
    const len = Number(h.headers["content-length"] ?? NaN);
    if (!h.ok) problems.push(`${f.id}: source answered ${h.status ?? h.error}; local copy hashed`);
    else if (!Number.isNaN(len) && len !== got.bytes) problems.push(`${f.id}: local copy is ${got.bytes} bytes but the source sends ${len}`);
  } else {
    got = await retrieve(f, browser, path.join(dir, f.id), f.optional === "eia" ? EIA_KEEP_FREE : undefined);
  }
  const format = formatOf(got.magic);
  if (got.skipped) {
    if (!f.optional) problems.push(`${f.id}: ${got.skipped}`);
  } else if (!got.file) problems.push(`${f.id}: download failed (${got.status ?? got.error})`);
  else if (format !== "pdf") problems.push(`${f.id}: response is not a PDF (${got.headers["content-type"] ?? "no content type"})`);

  let pdf: FileEntry["pdf"] = null;
  let page1Text = "";
  if (got.file && format === "pdf") {
    const facts = await readPdfFile(got.file);
    pdf = { page_count: facts.pageCount, info: facts.info, has_text_layer: facts.hasTextLayer, text_chars_sampled: facts.textChars, reader: facts.reader };
    page1Text = facts.page1Text;
  }

  let gazette_index: FileEntry["gazette_index"] = null;
  const idx = f.gazette ? await gazetteIndex(f, browser, problems) : null;

  // Every Gazette page carries its citation in the header; read it from the page.
  let gazette_citation: Citation | null = null;
  let citation_readings: CitationReading[] = [];
  if (routeOf(f.url).startsWith("gazette") && got.file && format === "pdf") {
    ({ citation: gazette_citation, readings: citation_readings } = readCitation(got.file, page1Text, idx?.citation, f.visual));
    if (!gazette_citation || !isComplete(gazette_citation)) {
      problems.push(`${f.id}: could not read a complete citation from page 1 (${gazette_citation ? formatCitation(gazette_citation) : "nothing"})`);
    }
  }
  if (idx) {
    const cmp = gazette_citation ? compareCitation(gazette_citation, idx.citation) : null;
    if (cmp?.match === "differs") problems.push(`${f.id}: ${cmp.difference}`);
    gazette_index = { ...idx, matches_document: cmp?.match ?? null, ...(cmp?.difference ? { difference: cmp.difference } : {}) };
  }

  const alternate_routes: NonNullable<FileEntry["alternate_routes"]> = [];
  for (const url of f.alt_urls ?? []) {
    const alt = await retrieve({ via: f.via, url }, browser);
    const identical = !!alt.sha256 && alt.sha256 === got.sha256;
    if (!identical) problems.push(`${f.id}: alternate URL ${url} does not serve the same bytes (${alt.status ?? alt.error})`);
    alternate_routes.push({ url, route: routeOf(url), http: httpFacts(alt), sha256: alt.sha256 ?? null, identical });
  }

  return {
    id: f.id,
    instrument: f.instrument,
    title_th: f.title_th,
    title_en: f.title_en,
    instrument_type: f.instrument_type,
    role: f.role,
    ...(f.unverified ? { unverified: f.unverified } : {}),
    source_url: f.url,
    route: routeOf(f.url, !!existing),
    via: f.via,
    ...(alternate_routes.length ? { alternate_routes } : {}),
    ...(f.optional ? { optional: f.optional } : {}),
    fetched_at,
    ...(got.skipped ? { skipped: got.skipped } : {}),
    http: httpFacts(got),
    local_path: got.file ? rel(got.file) : null,
    ...(existing ? { local_copy: `bytes hashed from ${rel(existing)}, which was already on disk; the source URL was requested for its headers only` } : {}),
    format,
    sha256: got.sha256 ?? null,
    bytes: got.bytes ?? null,
    pdf,
    gazette_citation,
    citation_readings,
    gazette_index,
    amends: f.amends ?? [],
    ...(f.copy_of ? { copy_of: f.copy_of } : {}),
    ...(f.note ? { note: f.note } : {}),
  };
}

// Instruments that share a search (MR 33 and MR 55) reuse one result per run.
const searches = new Map<string, ReturnType<typeof searchGazette>>();

async function checkCurrency(ins: Instrument, files: FileEntry[], browser: BrowserSession, problems: string[]): Promise<InstrumentEntry> {
  const checks: CheckResult[] = [];
  const to = todayBE();
  for (const c of ins.checks) {
    const base = { keyword: c.keyword, field: "title" as const, date_from: c.since ?? "", date_to: to };
    try {
      const q = { keyword: c.keyword, from: c.since, to };
      const key = JSON.stringify(q);
      if (!searches.has(key)) searches.set(key, searchGazette(browser, q));
      const { entries, total } = await searches.get(key)!;
      if (entries.length < total) problems.push(`${ins.id}: Gazette search “${c.keyword}” listed ${entries.length} of ${total} results`);
      const relevant = entries
        .filter((e) => c.relevant.test(e.title))
        .map((e) => {
          const file = files.find((x) => x.source_url === e.url);
          const status = file ? `catalogued as ${file.id}` : ins.reviewed[e.url] ? `reviewed: ${ins.reviewed[e.url]}` : "UNREVIEWED";
          if (status === "UNREVIEWED") problems.push(`${ins.id}: possible amendment not reviewed: ${e.title} (${e.citation_text}, ${e.url})`);
          return { title: e.title, url: e.url, date_th: e.date_th, citation_text: e.citation_text, status };
        });
      checks.push({ ...base, total_results: total, relevant });
    } catch (err) {
      problems.push(`${ins.id}: currency search “${c.keyword}” failed: ${(err as Error).message}`);
      checks.push({ ...base, total_results: null, error: (err as Error).message, relevant: [] });
    }
  }
  const own = files.filter((f) => f.instrument === ins.id);
  const when = (f: FileEntry) => f.gazette_citation?.date ?? "9999";
  return {
    id: ins.id,
    title_th: ins.title_th,
    title_en: ins.title_en,
    currency_method: ins.currency,
    checks,
    files: [...own].sort((a, b) => when(a).localeCompare(when(b))).map((f) => f.id),
    unverified: own.filter((f) => f.unverified).map((f) => ({ id: f.id, reason: f.unverified! })),
  };
}

async function fetchAll(withEia: boolean) {
  const generated_at = new Date().toISOString();
  const problems: string[] = [];
  await mkdir(DATA_DIR, { recursive: true });
  const browser = new BrowserSession();
  let manifest: Manifest;
  try {
    let draft: Awaited<ReturnType<typeof listDraft>> = { files: [], listing: null };
    try {
      draft = await listDraft();
    } catch (err) {
      problems.push((err as Error).message);
      draft.listing = (err as { listing?: Manifest["draft_listing"] }).listing ?? null;
    }
    const sources = [...FILES.filter((f) => !f.optional || withEia), ...draft.files];
    const files: FileEntry[] = [];
    for (const [i, f] of sources.entries()) {
      console.log(`[${i + 1}/${sources.length}] ${f.id}`);
      files.push(await fetchOne(f, browser, problems));
    }
    for (const f of files) {
      if (f.copy_of) f.identical_to_copy_of = files.find((o) => o.id === f.copy_of)?.sha256 === f.sha256;
    }
    console.log("Checking currency in the Gazette index");
    const instruments: InstrumentEntry[] = [];
    for (const ins of INSTRUMENTS) if (ins.id !== "eia" || withEia) instruments.push(await checkCurrency(ins, files, browser, problems));
    const hosts = [];
    for (const url of HOSTS) {
      const h = await peek(url);
      hosts.push({ url, http: httpFacts({ status: h.status, final_url: h.finalUrl, headers: h.headers, error: h.error }) });
    }
    manifest = {
      schema: 1,
      generated_by: "packages/legal-etl (pnpm legal:download)",
      generated_at,
      node: process.version,
      user_agent: USER_AGENT,
      eia_included: withEia,
      draft_listing: draft.listing,
      hosts,
      instruments,
      files,
      problems,
    };
  } finally {
    await browser.close();
  }
  await writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n");
  await writeFile(REPORT_PATH, renderReport(manifest));
  console.log(`\nWrote ${rel(MANIFEST_PATH)} and ${rel(REPORT_PATH)}: ${manifest.files.length} files.`);
  for (const f of manifest.files.filter((f) => f.gazette_citation)) console.log(`  ${f.id.padEnd(20)} ${formatCitation(f.gazette_citation!)}`);
  if (problems.length) {
    console.log(`\n${problems.length} problem(s):`);
    for (const p of problems) console.log("  - " + p);
    process.exitCode = 1;
  }
}

async function verify(withEia: boolean) {
  const manifest: Manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
  const browser = new BrowserSession();
  const rows: [string, string, string][] = [];
  try {
    let listed: SourceFile[] | null = null;
    try {
      listed = (await listDraft()).files;
    } catch (err) {
      rows.push(["unreachable", "draft listing", (err as Error).message]);
    }
    for (const f of manifest.files) {
      if (f.optional && !withEia) {
        rows.push(["skipped", f.id, "optional; pass --eia"]);
        continue;
      }
      if (f.role === "draft" && listed && !listed.some((d) => d.url === f.source_url)) {
        rows.push(["changed", f.id, "no longer listed on the draft posting page"]);
        continue;
      }
      if (!f.sha256) {
        rows.push(["skipped", f.id, f.skipped ?? "never fetched"]);
        continue;
      }
      process.stderr.write(`checking ${f.id}\n`);
      const got = await retrieve({ via: f.via, url: f.source_url }, browser);
      if (!got.sha256) rows.push(["unreachable", f.id, got.status !== null ? `HTTP ${got.status}` : (got.error ?? "no response")]);
      else if (got.sha256 !== f.sha256)
        rows.push(["changed", f.id, `sha256 ${f.sha256?.slice(0, 12)} -> ${got.sha256.slice(0, 12)}, ${f.bytes} -> ${got.bytes} bytes`]);
      else rows.push(["unchanged", f.id, `sha256 ${got.sha256.slice(0, 12)}, ${got.bytes} bytes`]);
    }
    for (const d of listed ?? []) {
      if (!manifest.files.some((f) => f.source_url === d.url)) rows.push(["changed", d.id, `newly listed on the draft posting page: ${d.title_th}`]);
    }
  } finally {
    await browser.close();
  }
  for (const [status, id, detail] of rows) console.log(`${status.padEnd(12)} ${id.padEnd(22)} ${detail}`);
  const count = (s: string) => rows.filter((r) => r[0] === s).length;
  console.log(`\n${count("unchanged")} unchanged, ${count("changed")} changed, ${count("unreachable")} unreachable, ${count("skipped")} skipped`);
  process.exitCode = count("changed") ? 1 : count("unreachable") ? 2 : 0;
}

const args = new Set(process.argv.slice(2));
const withEia = args.has("--eia");
await (args.has("--verify") ? verify(withEia) : fetchAll(withEia));
