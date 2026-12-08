// ESLint flat config: JavaScript and typescript-eslint recommended rules for
// TypeScript. `pnpm lint` runs it on the whole repository.
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["**/dist/**", "**/node_modules/**", ".data/**", ".amp/**"] },
  { files: ["**/*.ts"], extends: [js.configs.recommended, tseslint.configs.recommended] },
);
