import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: fileURLToPath(new URL('../../.data/map-public', import.meta.url)),
});
