// Trạng thái từng máy người xem, dùng chung cho Tổng quan, Lịch sử và Cài đặt.
import { viewerOf, type HistoryEntry, type LinkedDevice } from '../../shared/types.ts';
import { relTime } from '../lib/time.ts';

const DAY = 86_400_000;
/** Quá chừng này ngày không mở app thì nhắc người quản lý hỏi thăm */
export const QUIET_DAYS = 2;

/** Thời điểm build trong mã phiên bản "abc1234-<thời gian base36>" */
function builtAt(id?: string): number {
  const t = id ? parseInt(id.slice(id.lastIndexOf('-') + 1), 36) : NaN;
  return Number.isFinite(t) ? t : 0;
}

/** Máy đang chạy bản app cũ hơn bản người quản lý đang dùng (đã tự cập nhật). */
export function oldApp(d: LinkedDevice): boolean {
  const mine = builtAt(__BUILD_ID__), theirs = builtAt(d.appVersion);
  return !!mine && !!theirs && theirs < mine - 60_000;
}

/** Máy lâu rồi không mở app. */
export function quiet(d: LinkedDevice, now = Date.now()): boolean {
  return now - (d.lastSeenAt ?? d.linkedAt) > QUIET_DAYS * DAY;
}

export const isKidDevice = (d: LinkedDevice) => viewerOf(d.profile).mode === 'kid';
export const deviceIcon = (d: LinkedDevice) => (isKidDevice(d) ? '🧒' : '👵');

/** "mở app 20 phút trước" / "chưa mở app lần nào" */
export function seenText(d: LinkedDevice): string {
  return d.lastSeenAt ? `mở app ${relTime(d.lastSeenAt)}` : 'chưa mở app sau khi nối';
}

export function startOfToday(): number {
  const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime();
}

/** Đầu mục theo ngày cho lịch sử: "Hôm nay", "Hôm qua", "Thứ Năm, 03/12" */
export function dayLabel(t: number): string {
  const today = startOfToday();
  if (t >= today) return 'Hôm nay';
  if (t >= today - DAY) return 'Hôm qua';
  return new Date(t).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' });
}

export function hhmm(t: number): string {
  return new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export const isWarn = (h: HistoryEntry) => h.video.risk.level === 'WARN';
