// Shape of manifest.json, the committed record of every fetched file.
import type { Citation, CitationMatch, CitationReading } from "./citation.ts";
import type { Role, Via } from "./catalog.ts";

export interface HttpFacts {
  status: number | null;
  final_url: string;
  etag: string | null;
  last_modified: string | null;
  content_length: number | null;
  content_type: string | null;
  content_disposition: string | null;
  error?: string; // network or TLS error when no response arrived
}

export interface FileEntry {
  id: string;
  instrument: string;
  title_th: string;
  title_en: string;
  instrument_type: string;
  role: Role;
  unverified?: string;
  source_url: string;
  // Which publisher and path the bytes came from, e.g. gazette-documents,
  // gazette-legacy-path, asa, ocs, drive-plan4bangkok, onep-eia, onep-eia-local-copy.
  route: string;
  via: Via;
  alternate_routes?: { url: string; route: string; http: HttpFacts; sha256: string | null; identical: boolean }[];
  optional?: "eia";
  fetched_at: string;
  skipped?: "skipped_low_disk"; // optional download not attempted: less than its size + 2 GB free
  http: HttpFacts;
  local_path: string | null; // relative to the repository root
  local_copy?: string; // bytes hashed from an existing file; the URL was only checked for headers
  format: "pdf" | "zip" | "other" | null;
  sha256: string | null;
  bytes: number | null;
  pdf: { page_count: number; info: Record<string, string>; has_text_layer: boolean; text_chars_sampled: number; reader: "pdf.js" | "pdfkit" } | null;
  gazette_citation: Citation | null; // read from page 1 of the document
  citation_readings: CitationReading[];
  gazette_index: {
    title: string;
    date_th: string;
    citation_text: string;
    citation: Citation;
    matches_document: CitationMatch | null;
    difference?: string;
  } | null;
  amends: string[];
  copy_of?: string;
  identical_to_copy_of?: boolean | null;
  note?: string;
}

export interface CheckResult {
  keyword: string;
  field: "title";
  date_from: string;
  date_to: string;
  total_results: number | null;
  error?: string;
  relevant: { title: string; url: string; date_th: string; citation_text: string; status: string }[];
}

export interface InstrumentEntry {
  id: string;
  title_th: string;
  title_en: string;
  currency_method: string;
  checks: CheckResult[];
  files: string[]; // file ids, oldest first
  unverified: { id: string; reason: string }[];
}

export interface Manifest {
  schema: 1;
  generated_by: string;
  generated_at: string;
  node: string;
  user_agent: string;
  eia_included: boolean;
  draft_listing: { url: string; http: HttpFacts; sha256: string | null; documents: number } | null;
  hosts: { url: string; http: HttpFacts }[];
  instruments: InstrumentEntry[];
  files: FileEntry[];
  problems: string[];
}
