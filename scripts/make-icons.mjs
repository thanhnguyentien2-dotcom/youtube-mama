// Tạo icon PNG từ SVG bằng Chromium (Playwright). Chỉ cần chạy lại khi đổi icon.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync, mkdirSync } from 'node:fs';

const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#c62828"/>
  <g transform="translate(256 256) scale(${1 - pad}) translate(-256 -256)">
    <rect x="96" y="118" width="320" height="214" rx="56" fill="#fff"/>
    <path d="M222 172 L312 225 L222 278Z" fill="#c62828"/>
    <path d="M256 448 C256 448 150 392 150 344 C150 318 170 300 194 300 C222 300 240 318 256 338 C272 318 290 300 318 300 C342 300 362 318 362 344 C362 392 256 448 256 448Z" fill="#ffc93c"/>
  </g>
</svg>`;

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['apple-touch-icon.png', 180, 0], ['icon-maskable-512.png', 512, 0.2]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg(pad)}`);
  writeFileSync(new URL(name, out), await page.screenshot({ type: 'png' }));
}
writeFileSync(new URL('icon.svg', out), svg(0));
await browser.close();
console.log('ok');
