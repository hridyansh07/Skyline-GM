// Polite HTTP GET: one request at a time, a pause between requests, and
// retries with exponential backoff on network errors and 429/5xx.
// TLS verification stays on; a TLS failure is recorded, not bypassed.
import { createWriteStream } from "node:fs";
import { rename, rm, statfs } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import { Transform, Writable } from "node:stream";

export const USER_AGENT = "gm-bangkok-legal-etl/1.0 (offline legal-source archiver; read-only)";
const PAUSE_MS = 1500;
const RETRIES = 4;

export interface FetchResult {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  headers: Record<string, string>;
  error?: string; // network or TLS error text when no HTTP response was received
  bytes?: number;
  sha256?: string;
  magic?: string; // first bytes of the body, to tell a PDF from an error page
  skipped?: "skipped_low_disk";
}

class LowDisk extends Error {}

export async function freeBytes(dir: string): Promise<number> {
  const s = await statfs(dir);
  return s.bavail * s.bsize;
}

let lastRequest = 0;
export async function politePause() {
  const wait = lastRequest + PAUSE_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
}

function describeError(e: unknown): string {
  const err = e as { message?: string; cause?: { code?: string; message?: string } };
  const cause = err.cause ? ` (${err.cause.code ?? ""} ${err.cause.message ?? ""})`.replace(/\s+\)/, ")") : "";
  return `${err.message ?? String(e)}${cause}`;
}

const retryable = (status: number) => status === 429 || status >= 500;

// Streams the body to `dest` (via a .part file) while hashing it. Returns
// headers and the hash. When dest is undefined the body is hashed and dropped.
// With keepFree set, the download is skipped when it would leave less than that
// much disk free: up front when the server sends Content-Length, otherwise
// while streaming.
export async function download(url: string, dest?: string, opts: { keepFree?: number } = {}): Promise<FetchResult> {
  let lastError = "";
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000 * 2 ** (attempt - 1)));
    await politePause();
    try {
      const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "*/*" }, redirect: "follow" });
      const headers = Object.fromEntries(res.headers.entries());
      if (!res.ok || !res.body) {
        await res.body?.cancel();
        if (retryable(res.status) && attempt < RETRIES) {
          lastError = `HTTP ${res.status}`;
          continue;
        }
        return { ok: false, status: res.status, finalUrl: res.url, headers };
      }
      const keepFree = dest ? opts.keepFree : undefined;
      const length = Number(headers["content-length"] ?? NaN);
      if (keepFree !== undefined && !Number.isNaN(length) && (await freeBytes(path.dirname(dest!))) < length + keepFree) {
        await res.body.cancel();
        return { ok: false, status: res.status, finalUrl: res.url, headers, skipped: "skipped_low_disk" };
      }
      let nextDiskCheck = 0;
      const hash = createHash("sha256");
      let bytes = 0;
      let magic = "";
      const tap = new Transform({
        async transform(chunk, _enc, cb) {
          if (keepFree !== undefined && bytes >= nextDiskCheck) {
            nextDiskCheck = bytes + 64 * 1024 * 1024;
            if ((await freeBytes(path.dirname(dest!))) < keepFree) return cb(new LowDisk());
          }
          if (magic.length < 8) magic += chunk.subarray(0, 8 - magic.length).toString("latin1");
          hash.update(chunk);
          bytes += chunk.length;
          cb(null, chunk);
        },
      });
      const part = dest ? dest + ".part" : undefined;
      const sink = part ? createWriteStream(part) : new Writable({ write: (_c, _e, cb) => cb() });
      try {
        await pipeline(Readable.fromWeb(res.body as never), tap, sink);
      } catch (e) {
        if (part) await rm(part, { force: true });
        if (e instanceof LowDisk) return { ok: false, status: res.status, finalUrl: res.url, headers, skipped: "skipped_low_disk" };
        throw e;
      }
      if (part && dest) await rename(part, dest);
      return { ok: true, status: res.status, finalUrl: res.url, headers, bytes, sha256: hash.digest("hex"), magic };
    } catch (e) {
      lastError = describeError(e);
    }
  }
  return { ok: false, status: null, finalUrl: url, headers: {}, error: lastError };
}

// Reads only the response headers of a GET (the body is cancelled), for files
// whose bytes are already on disk.
export async function peek(url: string): Promise<FetchResult> {
  await politePause();
  try {
    const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "*/*" }, redirect: "follow" });
    await res.body?.cancel();
    return { ok: res.ok, status: res.status, finalUrl: res.url, headers: Object.fromEntries(res.headers.entries()) };
  } catch (e) {
    return { ok: false, status: null, finalUrl: url, headers: {}, error: describeError(e) };
  }
}
