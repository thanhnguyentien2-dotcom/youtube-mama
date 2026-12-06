// Nhớ chỗ đang xem dở: iPhone dừng video khi mẹ thoát app hay khoá màn hình
// (YouTube không cho phát ngầm), nên quay lại là xem tiếp đúng chỗ đó.
// Không dùng preact để chạy thử được bằng node.

const KEY = 'ytm-resume';
/** Mới xem chưa tới chừng này giây thì thôi, xem lại từ đầu cũng được */
export const MIN_SEC = 15;
/** Còn chừng này giây là hết video: coi như xem xong */
export const END_SEC = 20;
/** Nhớ chỗ xem dở trong chừng này thời gian */
export const KEEP_MS = 12 * 60 * 60 * 1000;

export interface Spot {
  id: string;
  /** Giây đang xem tới */
  t: number;
  title: string;
  thumb?: string;
  /** Lúc ghi (ms) */
  at: number;
  /** Mẹ rời app (thoát ra, khoá máy) giữa chừng, chứ không phải tự bấm Đóng video */
  left?: boolean;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const storage = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function read(store: Store | null): Spot | null {
  try {
    const s = JSON.parse(store?.getItem(KEY) || 'null');
    return s && typeof s.id === 'string' && typeof s.t === 'number' && typeof s.at === 'number' ? s : null;
  } catch { return null; }
}

/** Ghi chỗ đang xem. Xem gần hết thì xoá (lần sau xem lại từ đầu). */
export function saveSpot(spot: Omit<Spot, 'at'> & { duration?: number }, now = Date.now(), store: Store | null = storage()): void {
  const { duration, ...rest } = spot;
  try {
    if (duration && duration > 0 && spot.t >= duration - END_SEC) { clearSpot(spot.id, store); return; }
    if (spot.t < MIN_SEC) return;
    store?.setItem(KEY, JSON.stringify({ ...rest, t: Math.floor(spot.t), at: now }));
  } catch { /* bộ nhớ đầy: thôi */ }
}

/** Xoá chỗ xem dở (của video này, hoặc bất kỳ nếu không nói video nào) */
export function clearSpot(id?: string, store: Store | null = storage()): void {
  try { if (!id || read(store)?.id === id) store?.removeItem(KEY); } catch { /* */ }
}

/** Chỗ xem dở còn mới */
export function getSpot(now = Date.now(), store: Store | null = storage()): Spot | null {
  const s = read(store);
  return s && now - s.at < KEEP_MS ? s : null;
}

/** Mở lại đúng video đang xem dở: phát từ giây này */
export function startFor(id: string, now = Date.now(), store: Store | null = storage()): number {
  const s = getSpot(now, store);
  return s && s.id === id ? s.t : 0;
}

/** "3:25" hoặc "1:02:03" */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(r).padStart(2, '0');
}
