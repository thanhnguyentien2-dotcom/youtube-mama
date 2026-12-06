// "Lượt" trang chủ: mỗi lần mở app (hoặc quay lại app sau một lúc) là một lượt mới, với thứ tự xáo mới.
// Trong một lượt (xem video rồi quay lại trang chủ) thì thứ tự giữ nguyên.
// Không dùng preact để chạy thử được bằng node.
import { mixFeed, newSeed, type Mixable } from '../../shared/feedMix.ts';

const KEY = 'ytm-recent-top';
/** Ghi nhớ chừng này video đầu danh sách của mỗi lượt (khoảng một màn hình điện thoại) */
export const TOP_PER_OPEN = 8;
/** Nhớ video đầu danh sách của chừng này lượt gần nhất */
const OPENS_KEPT = 2;
/** Rời app lâu hơn chừng này rồi quay lại thì coi như mở app lần mới */
export const NEW_OPEN_AFTER_HIDDEN_MS = 60_000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const storage = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export interface Round {
  seed: number;
  /** Video đứng đầu ở các lượt trước: máy chủ đẩy chúng xuống trong lượt này */
  recent: string[];
  /** Đã ghi lại video đầu danh sách của lượt này chưa */
  recorded: boolean;
}

function readOpens(store: Store | null): string[][] {
  try {
    const v = JSON.parse(store?.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter(Array.isArray).map((a) => a.filter((x: unknown) => typeof x === 'string')) : [];
  } catch { return []; }
}

/** Bắt đầu lượt mới: seed mới, và danh sách video vừa đứng đầu ở các lần mở trước. */
export function startRound(store: Store | null = storage()): Round {
  return { seed: newSeed(), recent: readOpens(store).flat(), recorded: false };
}

/** Ghi lại video đầu danh sách của lượt này (chỉ một lần mỗi lượt), để lần mở sau đẩy chúng xuống. */
export function recordTop(round: Round, videos: { id: string }[], store: Store | null = storage()): void {
  if (round.recorded || !videos.length) return;
  round.recorded = true;
  const opens = [videos.slice(0, TOP_PER_OPEN).map((v) => v.id), ...readOpens(store)].slice(0, OPENS_KEPT);
  try { store?.setItem(KEY, JSON.stringify(opens)); } catch { /* bỏ qua */ }
}

/** Xáo lại danh sách đã lưu trên máy theo lượt này: mở app (kể cả mất mạng) là thấy thứ tự mới ngay. */
export function mixSaved<T extends Mixable>(videos: T[], round: Round): T[] {
  return mixFeed(videos, { seed: round.seed, recent: round.recent });
}
