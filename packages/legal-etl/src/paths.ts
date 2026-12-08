import path from "node:path";

export const PKG_DIR = path.resolve(import.meta.dirname, "..");
export const REPO_ROOT = path.resolve(PKG_DIR, "../..");
export const DATA_DIR = path.join(REPO_ROOT, ".data/legal");
export const EIA_DIR = path.join(REPO_ROOT, ".data/eia");
export const MANIFEST_PATH = path.join(PKG_DIR, "manifest.json");
