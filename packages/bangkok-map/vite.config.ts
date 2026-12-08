import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: fileURLToPath(new URL("../../.data/map-public", import.meta.url)),
  // The app's language level (AGENTS.md); tsconfig.json limits the built-ins to match.
  build: { target: "es2016" },
});
