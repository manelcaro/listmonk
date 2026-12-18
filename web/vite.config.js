import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const goApp = 'http://127.0.0.1:9000';

// Forwards a path to Go and prints the request. The React page does not see a document navigation.
function forward() {
  return {
    target: goApp,
    configure(proxy) {
      proxy.on('proxyRes', (proxyRes, req) => {
        console.info(`vite ${req.method} ${req.url} -> ${proxyRes.statusCode}`);
      });
      proxy.on('error', (err, req) => {
        console.info(`vite ${req.method} ${req.url} error ${err.message}`);
      });
    },
  };
}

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
      '/api': forward(),
      '/link': forward(),
      '/campaign': forward(),
      '/archive.xml': forward(),
      '^/archive/list/[^/]+\\.xml$': forward(),
      '/webhooks': forward(),
      '/health': forward(),
      '/robots.txt': forward(),
      '/auth': forward(),
      '/public/static': forward(),
      '/uploads': forward(),
    },
  },
});
