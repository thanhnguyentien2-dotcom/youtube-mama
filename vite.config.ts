import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  // GitHub Pages chạy ở /ten-repo/, Firebase chạy ở gốc /
  base: process.env.BASE_PATH || '/',
  build: { target: 'safari15', outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 700 },
});
