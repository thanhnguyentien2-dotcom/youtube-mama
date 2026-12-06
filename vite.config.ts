import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

// Mã phiên bản của mỗi lần build. App so mã này với /version.json trên máy chủ để biết có bản mới,
// và service worker mang mã này nên mỗi lần deploy trình duyệt thấy sw.js đổi và cài bản mới.
const BUILD_ID = (process.env.GITHUB_SHA?.slice(0, 7) ?? 'local') + '-' + Date.now().toString(36);

function buildVersion(): Plugin {
  let outDir = 'dist';
  return {
    name: 'ytm-build-version',
    apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: BUILD_ID }) });
    },
    // sw.js nằm trong public/ nên được chép nguyên văn: điền mã phiên bản vào sau khi chép
    closeBundle() {
      const sw = resolve(outDir, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8').replaceAll('__BUILD_ID__', BUILD_ID));
    },
  };
}

export default defineConfig({
  plugins: [preact(), buildVersion()],
  // GitHub Pages chạy ở /ten-repo/, Firebase chạy ở gốc /
  base: process.env.BASE_PATH || '/',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  build: { target: 'safari15', outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 700 },
});
