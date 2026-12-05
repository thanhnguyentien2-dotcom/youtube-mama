// Giờ xem của bé, đếm trên máy này theo ngày (giờ địa phương).
// Bước đầu chỉ đếm trên máy; bước sau sẽ đếm trên máy chủ để không lách được bằng cách xoá dữ liệu.
import { signal } from './signal.ts';

const KEY = 'ytm-kid-watch';
const TICK_MS = 5_000;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

function read(): number {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return p.day === today() && typeof p.sec === 'number' ? p.sec : 0;
  } catch { return 0; }
}

/** Số giây bé đã xem hôm nay */
export const watchedToday = signal<number>(read());

/** Đọc lại giờ đã xem (qua ngày mới thì về 0) */
export const refreshToday = () => { const n = read(); if (n !== watchedToday.get()) watchedToday.set(n); };

function add(sec: number) {
  if (sec <= 0) return;
  const n = read() + sec;
  try { localStorage.setItem(KEY, JSON.stringify({ day: today(), sec: n })); } catch { /* bộ nhớ bị chặn */ }
  watchedToday.set(n);
}

/**
 * Đếm giờ khi bé ở màn xem video và app đang hiện trên màn hình. Cộng đúng thời gian thật (kể cả lần xem ngắn),
 * ghi lại mỗi 5 giây, khi app bị ẩn và khi rời màn xem. Trả về hàm dừng đếm.
 */
export function startCounting(): () => void {
  refreshToday();
  let since = document.visibilityState === 'visible' ? Date.now() : 0;
  const flush = () => { if (since) { const now = Date.now(); add((now - since) / 1000); since = now; } };
  const onVis = () => {
    if (document.visibilityState === 'visible') { refreshToday(); since = Date.now(); }
    else { flush(); since = 0; }
  };
  document.addEventListener('visibilitychange', onVis);
  const t = setInterval(flush, TICK_MS);
  return () => { flush(); since = 0; clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
}

/** Hết giờ chưa (0 phút = không giới hạn) */
export const timeUp = (minutesPerDay: number | undefined, sec = watchedToday.get()) =>
  !!minutesPerDay && sec >= minutesPerDay * 60;

export const minutesLeft = (minutesPerDay: number, sec = watchedToday.get()) =>
  Math.max(0, Math.ceil(minutesPerDay - sec / 60));

// Mở lại app (hoặc sang ngày mới): đọc lại giờ đã xem
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshToday(); });
