// Tự cập nhật bản mới: người lớn tuổi không biết tắt hẳn app rồi mở lại, nên app tự kiểm tra
// và tự tải lại sang bản mới vào lúc không làm phiền (không bao giờ giữa lúc đang xem video).

import { precacheLoadedAssets } from './offline.ts';

const BASE = import.meta.env.BASE_URL;
const CHECK_EVERY_MS = 15 * 60_000;
/** Đã thử tải lại sang bản này mà máy chủ vẫn trả bản cũ (bộ nhớ đệm): chờ chừng này rồi mới thử lại */
const RETRY_AFTER_MS = 10 * 60_000;
const TRIED_KEY = 'ytm-update-tried';

let pending = '';
let checking = false;

/** Màn hình nào tải lại được mà không làm phiền: mọi màn trừ màn xem video và các màn chỉnh cài đặt của con */
function safeNow(): boolean {
  if (document.visibilityState !== 'visible') return false;
  const [first = '', second] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  if (first === 'xem') return false;
  if (first === 'con' && second) return false;
  return true;
}

function triedRecently(v: string): boolean {
  try {
    const t = JSON.parse(sessionStorage.getItem(TRIED_KEY) || '{}');
    return t.v === v && Date.now() - t.at < RETRY_AFTER_MS;
  } catch { return false; }
}

function showBanner() {
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.textContent = 'Đang cập nhật bản mới…';
  el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 16px);transform:translateX(-50%);'
    + 'z-index:9999;background:#2e7d32;color:#fff;padding:14px 22px;border-radius:999px;font:600 20px/1.3 inherit;'
    + 'box-shadow:0 4px 16px rgba(0,0,0,.25);white-space:nowrap';
  document.body.appendChild(el);
}

/** Tải lại sang bản mới (nếu có) khi đang ở lúc an toàn. */
function applyIfSafe() {
  if (!pending || !safeNow() || triedRecently(pending)) return;
  try { sessionStorage.setItem(TRIED_KEY, JSON.stringify({ v: pending, at: Date.now() })); } catch { /* bỏ qua */ }
  showBanner();
  setTimeout(() => location.reload(), 1200);
}

/** Hỏi máy chủ bản mới nhất là bản nào. */
async function check(reg?: ServiceWorkerRegistration) {
  if (checking || !navigator.onLine) return;
  checking = true;
  try {
    reg?.update().catch(() => {});
    const r = await fetch(BASE + 'version.json?t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) {
      const { v } = await r.json();
      if (typeof v === 'string' && v && v !== __BUILD_ID__) pending = v;
    }
  } catch { /* mất mạng: lần sau hỏi lại */ } finally { checking = false; }
  applyIfSafe();
}

export function setupAutoUpdate() {
  if (!('serviceWorker' in navigator) || (location.protocol !== 'https:' && location.hostname !== 'localhost')) return;
  let reg: ServiceWorkerRegistration | undefined;

  addEventListener('load', () => {
    navigator.serviceWorker.register(BASE + 'sw.js', { scope: BASE, updateViaCache: 'none' })
      .then((r) => { reg = r; setTimeout(() => precacheLoadedAssets().catch(() => {}), 3_000); })
      .catch(() => {});
    setTimeout(() => check(reg), 5_000);
  });

  // Service worker mới đã nhận quản lý trang (có bản mới): tải lại lúc an toàn.
  // Lần đầu cài app thì chưa có service worker cũ nên không cần tải lại.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    if (!pending) pending = 'sw';
    applyIfSafe();
  });

  // Quay lại app (mở điện thoại, chuyển từ app khác về), có mạng lại: hỏi bản mới
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(reg); });
  addEventListener('online', () => check(reg));
  // App để mở cả ngày: thỉnh thoảng hỏi lại
  setInterval(() => { if (document.visibilityState === 'visible') check(reg); }, CHECK_EVERY_MS);
  // Rời màn xem video (về trang chủ, sang kênh…): lúc này tải lại được
  addEventListener('hashchange', () => setTimeout(applyIfSafe, 300));

  // Trang cũ cần một file đã bị thay bởi bản mới (mở trình phát video…): tải lại ngay sang bản mới
  addEventListener('vite:preloadError', (e) => {
    if (triedRecently('chunk')) return;
    e.preventDefault();
    try { sessionStorage.setItem(TRIED_KEY, JSON.stringify({ v: 'chunk', at: Date.now() })); } catch { /* bỏ qua */ }
    showBanner();
    setTimeout(() => location.reload(), 600);
  });
}
