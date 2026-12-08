// Gộp giờ xem của máy với số máy chủ báo về (hàm thuần, không dùng trình duyệt để kiểm thử).
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export interface Stored { day: string; sec: number }

/**
 * Máy chủ báo `usedSec` của ngày `day` (giờ Việt Nam). Trả về bản ghi mới cần ghi, hoặc null nếu giữ nguyên.
 * - day mới hơn ngày đã lưu: ghi đè (sang ngày mới thì bỏ số hôm qua)
 * - cùng ngày: lấy số lớn hơn
 * - day cũ hơn: bỏ qua
 * - thiếu day: coi như hôm nay, lấy số lớn hơn
 */
export function mergeServer(local: Stored | undefined, usedSec: number, day: string | undefined, today: string): Stored | null {
  if (!Number.isFinite(usedSec) || usedSec < 0) return null;
  const d = day || today;
  // Máy cũ lưu ngày không đệm số 0 ("2026-12-8"): so chuỗi sẽ sai, coi như chưa có số
  const cur = local && Number.isFinite(local.sec) && DAY_RE.test(local.day) ? local : undefined;
  if (!cur || cur.day < d) return { day: d, sec: usedSec };
  if (cur.day > d) return null;
  return usedSec > cur.sec ? { day: d, sec: usedSec } : null;
}
