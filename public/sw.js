// Service worker: chạy offline phần khung app + nhận thông báo đẩy (FCM web push).
// Mã phiên bản do bản build điền vào: mỗi lần deploy sw.js đổi nên điện thoại tự cài bản mới.
const VERSION = 'ytm-__BUILD_ID__';
// File build có mã băm không bao giờ đổi nội dung: để chung một chỗ qua các phiên bản,
// để trang cũ còn đang mở vẫn lấy được file của nó cho tới lúc tự tải lại sang bản mới.
const ASSETS = 'ytm-assets';
const MAX_ASSETS = 80;
// Chạy được cả ở gốc tên miền (Firebase) lẫn thư mục con (GitHub Pages)
const BASE = new URL(self.registration.scope).pathname;
const SHELL = ['', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'].map((p) => BASE + p);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== ASSETS).map((k) => caches.delete(k))))
      .then(trimAssets)
      .then(() => self.clients.claim()),
  );
});

/** Giữ kho file build gọn: bỏ bớt file cũ nhất khi quá nhiều */
async function trimAssets() {
  const c = await caches.open(ASSETS);
  const keys = await c.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => c.delete(k)));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/__/') || !url.pathname.startsWith(BASE)) return;

  // Trang: lấy mới từ mạng, mất mạng thì dùng bản đã lưu
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        if (res.ok) caches.open(VERSION).then((c) => c.put(BASE + 'index.html', copy));
        return res;
      }).catch(() => caches.match(BASE + 'index.html')),
    );
    return;
  }
  // File build có mã băm: lưu lâu
  if (url.pathname.startsWith(BASE + 'assets/') || url.pathname.startsWith(BASE + 'icons/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(ASSETS).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});

self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch { p = { data: { body: e.data && e.data.text() } }; }
  const d = p.data || p.notification || {};
  const title = d.title || 'YouTube Mama';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: BASE + 'icons/icon-192.png',
    badge: BASE + 'icons/icon-192.png',
    tag: d.tag || undefined,
    data: { link: new URL(String(d.link || '').replace(/^\//, ''), self.registration.scope).href },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || self.registration.scope;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === location.origin) {
        await c.focus();
        if ('navigate' in c) await c.navigate(link).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(link);
  })());
});
