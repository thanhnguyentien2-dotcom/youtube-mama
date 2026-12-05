// Giờ xem của bé, đếm trên máy này theo ngày (giờ địa phương).
// Bước đầu chỉ đếm trên máy; bước sau sẽ đếm trên máy chủ để không lách được bằng cách xoá dữ liệu.
import { signal } from './signal.ts';

const KEY = 'ytm-kid-watch';
const TICK_MS = 15_000;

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

function add(sec: number) {
  const n = read() + sec;
  try { localStorage.setItem(KEY, JSON.stringify({ day: today(), sec: n })); } catch { /* bộ nhớ bị chặn */ }
  watchedToday.set(n);
}

/** Đếm giờ khi bé đang ở màn xem video và app đang mở trên màn hình. Trả về hàm dừng đếm. */
export function startCounting(): () => void {
  watchedToday.set(read()); // qua ngày mới thì về 0
  const t = setInterval(() => { if (document.visibilityState === 'visible') add(TICK_MS / 1000); }, TICK_MS);
  return () => clearInterval(t);
}

/** Hết giờ chưa (0 phút = không giới hạn) */
export const timeUp = (minutesPerDay: number | undefined, sec = watchedToday.get()) =>
  !!minutesPerDay && sec >= minutesPerDay * 60;

export const minutesLeft = (minutesPerDay: number, sec = watchedToday.get()) =>
  Math.max(0, Math.ceil(minutesPerDay - sec / 60));

// Mở lại app (hoặc sang ngày mới): đọc lại giờ đã xem
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') watchedToday.set(read()); });
