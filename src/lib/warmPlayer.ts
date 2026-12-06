// Tải sẵn trình phát (Plyr + YouTube) khi đang ở trang chủ hoặc lúc vừa chạm vào video,
// để mở video là hình hiện lên ngay, không phải chờ tải thêm.
let warmed = false;
export function warmPlayer() {
  if (warmed || !navigator.onLine) return;
  warmed = true;
  import('plyr').catch(() => { warmed = false; });
  const w = window as any;
  if (!w.YT && !document.querySelector('script[src*="youtube.com/iframe_api"]')) {
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    document.head.appendChild(s);
  }
}
