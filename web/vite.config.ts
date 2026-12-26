import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  build: {
    rolldownOptions: {
      output: {
        // Libraries every page needs go in files of their own: they change
        // less often than the app, so browsers keep them across releases.
        // Pages, the chart and the map still download as they are opened.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler|react-router|cookie|set-cookie-parser)[\\/]/,
            },
            {
              name: 'data',
              test: /node_modules[\\/](@tanstack|axios)[\\/]/,
            },
            {
              name: 'forms',
              test: /node_modules[\\/](zod|react-hook-form|@hookform)[\\/]/,
            },
            {
              name: 'ui',
              test: /node_modules[\\/](sonner|next-themes|cn)[\\/]/,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    // The API runs on :3000 (see ../backend). Going through the dev server
    // keeps the browser on one origin, so no CORS setup is needed locally.
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
