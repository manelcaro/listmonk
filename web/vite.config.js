import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const goApp = 'http://127.0.0.1:9000';

// During development, Vite serves the React app and forwards to Go the same paths Nginx does.
export default defineConfig({
  plugins: [react()],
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
      '/admin/login': goApp,
      '/admin/forgot': goApp,
      '/admin/reset': goApp,
      '/admin/verify-email': goApp,
    },
  },
});
