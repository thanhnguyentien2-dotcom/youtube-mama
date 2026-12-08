// Giờ xem của bé: đếm trên máy cho nhanh (theo ngày giờ Việt Nam như máy chủ), đồng thời báo lên máy chủ mỗi 30 giây.
// Máy chủ mới là bản chính (tính theo ngày giờ Việt Nam): đổi ngày giờ máy hay xoá dữ liệu cũng không làm mới giờ xem.
import { signal } from './signal.ts';
import { vnDay } from '../../functions/src/kidTime.ts';
import { mergeServer } from './kidDay.ts';

const KEY = 'ytm-kid-watch';
const TICK_MS = 5_000;
const SYNC_MS = 30_000;
/** Giây chưa báo lên máy chủ tối đa nhớ lại (máy chủ vốn chỉ nhận ≤120 giây mỗi lần) */
const MAX_PENDING = 600;
type Send = (sec: number) => Promise<{ usedSec: number; day?: string }>;

// Cùng cách tính ngày với máy chủ: máy ở múi giờ khác hay gần nửa đêm cũng không lệch ngày
const today = () => vnDay(Date.now());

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

function write(n: number, day = today()) {
  try { localStorage.setItem(KEY, JSON.stringify({ day, sec: n })); } catch { /* bộ nhớ bị chặn */ }
  watchedToday.set(n);
}

let pending = 0;
let inflight = false;

function add(sec: number) {
  if (sec <= 0) return;
  pending = Math.min(MAX_PENDING, pending + sec);
  write(read() + sec);
}

/** Máy chủ báo số giây đã xem của ngày `day` (giờ VN): ngày mới hơn thì ghi đè, cùng ngày thì lấy số lớn hơn, ngày cũ thì bỏ qua */
export function syncServer(usedSec: number | undefined, day?: string) {
  if (typeof usedSec !== 'number') return;
  let local: { day: string; sec: number } | undefined;
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (typeof p.day === 'string' && typeof p.sec === 'number') local = p;
  } catch { /* bỏ qua */ }
  const next = mergeServer(local, usedSec, day, today());
  if (next) write(next.sec, next.day);
}

/** Báo giây chưa gửi lên máy chủ. Lỗi (mất mạng...) thì bỏ qua, giữ lại gửi lần sau. */
function sendPending(send: Send) {
  const n = Math.floor(pending);
  if (inflight || n < 1) return;
  inflight = true; pending -= n;
  send(n).then((r) => syncServer(r.usedSec, r.day), () => { pending = Math.min(MAX_PENDING, pending + n); })
    .finally(() => { inflight = false; });
}

/**
 * Đếm giờ khi bé ở màn xem video và app đang hiện trên màn hình. Cộng đúng thời gian thật (kể cả lần xem ngắn),
 * ghi lại mỗi 5 giây, khi app bị ẩn và khi rời màn xem. Trả về hàm dừng đếm.
 */
export function startCounting(send?: Send): () => void {
  refreshToday();
  let since = document.visibilityState === 'visible' ? Date.now() : 0;
  const flush = () => { if (since) { const now = Date.now(); add((now - since) / 1000); since = now; } };
  const onVis = () => {
    if (document.visibilityState === 'visible') { refreshToday(); since = Date.now(); }
    else { flush(); if (send) sendPending(send); since = 0; }
  };
  document.addEventListener('visibilitychange', onVis);
  const report = () => { flush(); if (send) sendPending(send); };
  const onHide = () => { if (send) { flush(); sendPending(send); } };
  const t = setInterval(flush, TICK_MS);
  const s = send ? setInterval(report, SYNC_MS) : undefined;
  addEventListener('pagehide', onHide);
  return () => {
    report(); since = 0; clearInterval(t); clearInterval(s); removeEventListener('pagehide', onHide);
    document.removeEventListener('visibilitychange', onVis);
  };
}

/** Hết giờ chưa (0 phút = không giới hạn) */
export const timeUp = (minutesPerDay: number | undefined, sec = watchedToday.get()) =>
  !!minutesPerDay && sec >= minutesPerDay * 60;

export const minutesLeft = (minutesPerDay: number, sec = watchedToday.get()) =>
  Math.max(0, Math.ceil(minutesPerDay - sec / 60));

// Mở lại app (hoặc sang ngày mới): đọc lại giờ đã xem
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshToday(); });
