import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const goApp = 'http://127.0.0.1:9000';

// Subscription forms embedded on other sites load the ALTCHA widget from this path.
const ALTCHA_PATH = 'public/static/altcha.umd.js';

function altchaUMD() {
  const file = new URL('./node_modules/altcha/dist/main/altcha.umd.min.cjs', import.meta.url);
  return {
    name: 'altcha-umd',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: ALTCHA_PATH, source: readFileSync(file) });
    },
  };
}

// During development, Vite serves the React app and forwards to Go the same paths Nginx does.
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(rootDir, 'src') },
  },
  plugins: [tailwindcss(), react(), altchaUMD()],
  build: {
    // The visual email builder is one lazy chunk of about 2.4 MB with MUI, prettier, and highlight.js.
    chunkSizeWarningLimit: 2600,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': goApp,
      '/link': goApp,
      '/campaign': goApp,
      '/archive.xml': goApp,
      '^/archive/list/[^/]+\\.xml$': goApp,
      '/webhooks': goApp,
      '/health': goApp,
      '/robots.txt': goApp,
      '/auth': goApp,
      '/public/static': goApp,
      '/uploads': goApp,
    },
  },
});
