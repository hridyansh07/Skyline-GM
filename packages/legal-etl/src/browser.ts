// Fetches from hosts behind a Cloudflare browser check (the Royal Gazette).
// It starts the installed Google Chrome as a normal browser, with its own
// profile under .data/, lets the page clear the check, and then runs fetch()
// inside that page so the request carries the browser's clearance cookie.
import { chromium, type Browser, type Page } from "playwright-core";
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { DATA_DIR } from "./paths.ts";
import { politePause } from "./http.ts";

const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
const HUMAN_WAIT_MIN = Number(process.env.ETL_HUMAN_WAIT_MIN ?? 15);

export interface BrowserResponse {
  status: number;
  finalUrl: string;
  headers: Record<string, string>;
  body: Buffer;
}

export class BrowserSession {
  private proc?: ChildProcess;
  private browser?: Browser;
  private pages = new Map<string, Page>();
  private blocked = new Set<string>(); // origins whose human check went unanswered this run

  // Headless Chrome often stalls on the Cloudflare check, so the default is a
  // normal window placed off-screen; ETL_HEADLESS=1 opts into headless.
  constructor(private headless = !!process.env.ETL_HEADLESS) {}

  private async start() {
    if (this.browser) return;
    this.proc = spawn(
      CHROME,
      [
        `--remote-debugging-port=${PORT}`,
        `--user-data-dir=${path.join(DATA_DIR, ".chrome-profile")}`,
        "--no-first-run",
        "--no-default-browser-check",
        ...(this.headless ? ["--headless=new"] : ["--window-position=-3000,-3000", "--window-size=900,700"]),
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    for (let i = 0; i < 30 && !this.browser; i++) {
      await sleep(500);
      this.browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => undefined);
    }
    if (!this.browser) throw new Error("could not start Chrome at " + CHROME);
  }

  // One page per origin, opened on the origin's home page until the check clears.
  // When the home page redirects to another host (the legacy www. Gazette host
  // does), the page opens the requested URL itself so fetch() stays same-origin.
  private async pageFor(origin: string, url: string, fresh = false): Promise<Page> {
    await this.start();
    const cached = this.pages.get(origin);
    if (cached && !fresh) return cached;
    const ctx = this.browser!.contexts()[0];
    const page = cached ?? (await ctx.newPage());
    for (const landing of [origin + "/", url]) {
      await page.goto(landing, { waitUntil: "domcontentloaded", timeout: 90_000 }).catch(() => {});
      await this.waitClear(page, origin, landing === url);
      if (process.env.ETL_DEBUG) console.error("[browser]", landing, "url:", page.url());
      if (new URL(page.url()).origin === origin) {
        this.pages.set(origin, page);
        return page;
      }
    }
    throw new Error(`${origin} redirects every page to ${new URL(page.url()).origin}`);
  }

  // Waits while Cloudflare's "Just a moment" check runs on a page load.
  // Cloudflare sometimes escalates to a "Verify you are human" checkbox: a
  // person ticks it; the ETL only shows the window and waits.
  private async waitClear(page: Page, origin: string, titleOptional = false) {
    let title: string;
    let asked = false;
    const start = Date.now();
    for (;;) {
      title = await page.title().catch(() => "");
      if (!/just a moment|loading/i.test(title) && (title || titleOptional)) break;
      if (!asked && Date.now() - start > 30_000) {
        asked = true;
        await this.showWindow(page, true);
        console.error(
          this.headless
            ? `\n>>> ${origin} asks for a human check, which headless Chrome cannot show. Rerun without ETL_HEADLESS.\n`
            : `\n>>> ${origin} asks for a human check. Tick "Verify you are human" in the Chrome window that just opened; waiting up to ${HUMAN_WAIT_MIN} min.\n`,
        );
      }
      if (Date.now() - start > (this.headless ? 60_000 : HUMAN_WAIT_MIN * 60_000)) break;
      await sleep(1500);
    }
    if (asked) await this.showWindow(page, false);
    await page.waitForLoadState("load").catch(() => {});
    if (/just a moment/i.test(title)) {
      this.blocked.add(origin);
      throw new Error(`${origin}: Cloudflare human check was not completed`);
    }
  }

  // Submits a POST form as a page navigation, the way a person's search does,
  // and returns the resulting page's HTML. A check on a navigation can clear
  // by itself; one on a fetch() cannot.
  async submitForm(url: string, fields: [string, string][]): Promise<{ status: number; html: string; error?: string }> {
    const origin = new URL(url).origin;
    let error = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep(5000 * attempt);
      await politePause();
      await sleep(1500);
      if (this.blocked.has(origin)) return { status: 0, html: "", error: `${origin}: Cloudflare human check was not completed` };
      try {
        const page = await this.pageFor(origin, url, attempt > 0);
        const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90_000 });
        await page.evaluate(
          ({ url, fields }) => {
            const form = document.createElement("form");
            form.method = "post";
            form.action = url;
            form.acceptCharset = "UTF-8";
            for (const [name, value] of fields) {
              const input = document.createElement("input");
              input.type = "hidden";
              input.name = name;
              input.value = value;
              form.appendChild(input);
            }
            document.body.appendChild(form);
            form.submit();
          },
          { url, fields },
        );
        const res = await nav;
        await this.waitClear(page, origin);
        const html = await page.content();
        return { status: res?.status() ?? 0, html };
      } catch (e) {
        error = (e as Error).message;
      }
    }
    return { status: 0, html: "", error };
  }

  // Runs fetch() inside the origin's page. A Cloudflare challenge response
  // (403 with cf-mitigated) means the clearance lapsed: reload and retry.
  async get(url: string, init?: { method?: string; body?: string; contentType?: string }): Promise<BrowserResponse> {
    const origin = new URL(url).origin;
    let last: BrowserResponse | undefined;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0) await sleep(5000 * attempt);
      // Twice the plain-HTTP gap: Cloudflare escalates to a human check under sustained load.
      await politePause();
      await sleep(1500);
      if (this.blocked.has(origin))
        return { status: 0, finalUrl: url, headers: { "x-etl-error": `${origin}: Cloudflare human check was not completed` }, body: Buffer.alloc(0) };
      let page: Page;
      try {
        page = await this.pageFor(origin, url, attempt > 0);
      } catch (e) {
        last = { status: 0, finalUrl: url, headers: { "x-etl-error": (e as Error).message }, body: Buffer.alloc(0) };
        continue;
      }
      const r = await page
        .evaluate(
          async ({ url, init }) => {
            const res = await fetch(url, {
              method: init?.method ?? "GET",
              body: init?.body,
              headers: init?.contentType ? { "content-type": init.contentType } : undefined,
              cache: "no-store",
            });
            const buf = new Uint8Array(await res.arrayBuffer());
            // Base64 in chunks: large PDFs overflow String.fromCharCode(...all).
            let bin = "";
            for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
            const headers: Record<string, string> = {};
            res.headers.forEach((v, k) => (headers[k] = v));
            return { status: res.status, finalUrl: res.url, headers, b64: btoa(bin) };
          },
          { url, init },
        )
        .catch((e: Error) => ({ status: 0, finalUrl: url, headers: { "x-etl-error": e.message } as Record<string, string>, b64: "" }));
      last = { status: r.status, finalUrl: r.finalUrl, headers: r.headers, body: Buffer.from(r.b64, "base64") };
      const challenged = r.status === 403 && /challenge/i.test(r.headers["cf-mitigated"] ?? "");
      if (!challenged && r.status !== 0 && r.status < 500) return last;
      if (process.env.ETL_DEBUG) console.error("[browser] retry", url, r.status, r.headers["cf-mitigated"] ?? r.headers["x-etl-error"] ?? "");
    }
    return last!;
  }

  // Moves the off-screen window into view for a human check, and back afterwards.
  private async showWindow(page: Page, visible: boolean) {
    if (this.headless) return;
    const cdp = await page.context().newCDPSession(page);
    const { windowId } = await cdp.send("Browser.getWindowForTarget");
    await cdp.send("Browser.setWindowBounds", { windowId, bounds: visible ? { left: 80, top: 80, width: 900, height: 700 } : { left: -3000, top: -3000 } });
    await cdp.detach();
    if (visible) await page.bringToFront();
  }

  // Disconnecting over CDP leaves Chrome running, so ask it to quit, then make sure.
  async close() {
    if (this.browser) {
      const cdp = await this.browser.newBrowserCDPSession().catch(() => undefined);
      await cdp?.send("Browser.close").catch(() => {});
      await this.browser.close().catch(() => {});
    }
    const proc = this.proc;
    if (proc && proc.exitCode === null) {
      const exited = new Promise((r) => proc.once("exit", r));
      await Promise.race([exited, sleep(5000)]);
      if (proc.exitCode === null) proc.kill("SIGKILL");
    }
    this.browser = undefined;
    this.proc = undefined;
    this.pages.clear();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
