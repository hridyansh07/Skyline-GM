import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");

export default defineConfig(({ command }) => {
  const bundlePath = new URL("../rules/bundle/bkk-2556-bma2569-p3.json", import.meta.url);
  const bundle = readFileSync(bundlePath);
  const sha256 = digest(bundle);
  if (sha256 !== readFileSync(`${fileURLToPath(bundlePath)}.sha256`, "utf8").trim()) throw new Error("Rule bundle SHA-256 does not match its committed pin.");
  const { id, version } = JSON.parse(bundle.toString("utf8")) as { id: string; version: string };
  const url = `assets/rules/${id}.${sha256.slice(0, 8)}.json`;

  const assets = fileURLToPath(new URL("./public/assets/", import.meta.url));
  const manifest = JSON.parse(readFileSync(join(assets, "snapshot.json"), "utf8")) as { files: Record<string, { sha256: string }> };
  const files = readdirSync(assets, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !(f.parentPath === assets && f.name === "snapshot.json"))
    .map((f) => join(f.parentPath, f.name).slice(assets.length).split("\\").join("/"));
  if (files.length !== Object.keys(manifest.files).length || files.some((f) => digest(readFileSync(join(assets, f))) !== manifest.files[f]?.sha256)) {
    throw new Error("Committed map assets do not match snapshot.json.");
  }
  const contextSha256 = manifest.files["2d/zone-context.geojson"]!.sha256;
  const virtual = "\0virtual:rule-bundle";
  return {
    base: "./",
    // Dev follows SDK source edits; production uses the verified SDK build in dist.
    resolve: command === "serve" ? { alias: { "@gm-bangkok/sdk": fileURLToPath(new URL("../sdk/src/index.ts", import.meta.url)) } } : undefined,
    build: { target: "es2016" },
    plugins: [
      {
        name: "pinned-bangkok-assets",
        resolveId(source) {
          return source === "virtual:rule-bundle" ? virtual : undefined;
        },
        load(source) {
          return source === virtual ? `export default ${JSON.stringify({ url, sha256, id, version, contextSha256 })}` : undefined;
        },
        buildStart() {
          if (command === "build") this.emitFile({ type: "asset", fileName: url, source: bundle });
        },
        configureServer(server) {
          server.middlewares.use(`/${url}`, (_request, response) => {
            response.setHeader("Content-Type", "application/json");
            response.end(bundle);
          });
        },
      },
    ],
  };
});
