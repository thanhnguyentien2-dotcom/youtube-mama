// Gộp giờ xem của máy với số máy chủ báo về (hàm thuần, không dùng trình duyệt để kiểm thử).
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
  const cur = local && Number.isFinite(local.sec) ? local : undefined;
  if (!cur || cur.day < d) return { day: d, sec: usedSec };
  if (cur.day > d) return null;
  return usedSec > cur.sec ? { day: d, sec: usedSec } : null;
}
