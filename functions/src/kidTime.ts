// Giờ xem hôm nay của bé, tính trên máy chủ (không dùng thư viện Firebase để dễ kiểm thử).

export interface KidWatch { day: string; sec: number; lastAt: number }

const VN_OFFSET_MS = 7 * 3_600_000; // UTC+7, Việt Nam không có giờ mùa hè
const MAX_CREDIT_SEC = 120;
const SLACK_SEC = 10;
const FIRST_TICK_SEC = 40;

/** Ngày theo giờ Việt Nam: 'YYYY-MM-DD' */
export function vnDay(ms: number): string {
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Cộng giây bé vừa xem. Máy gửi lên số giây tự đếm, nhưng không tin hết: mỗi lần chỉ được cộng
 * tối đa 120 giây và không hơn thời gian đã trôi qua từ lần trước (+10 giây); lần đầu tối đa 40 giây.
 * Sang ngày mới (giờ Việt Nam) thì đếm lại từ 0.
 */
export function applyTick(state: KidWatch | undefined, nowMs: number, addSec: number): KidWatch {
  const day = vnDay(nowMs);
  const hasLast = !!state && Number.isFinite(state.lastAt);
  const cap = hasLast ? Math.min(MAX_CREDIT_SEC, Math.max(0, (nowMs - state!.lastAt) / 1000) + SLACK_SEC) : FIRST_TICK_SEC;
  const want = Number.isFinite(addSec) ? addSec : 0;
  const credit = Math.floor(Math.min(Math.max(want, 0), cap));
  const base = state && state.day === day && Number.isFinite(state.sec) ? Math.max(0, state.sec) : 0;
  return { day, sec: base + credit, lastAt: nowMs };
}
