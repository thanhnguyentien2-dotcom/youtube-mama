// Lưu trên máy trang chủ đã tải lần gần nhất, để mở app là thấy video ngay (như app YouTube),
// kể cả khi mất mạng hoặc mạng 4G chập chờn. Có mạng thì app vẫn tải danh sách mới ở phía sau.
// Chỉ lưu danh sách video (tên, kênh, ảnh, dấu "đã duyệt"); không lưu mã đăng nhập hay dữ liệu máy khác.
import type { Feed } from '../api/types.ts';
import { channelFitsViewer, type VideoItem } from '../../shared/types.ts';

const KEY = 'ytm-saved-feed';
const FORMAT = 1;
/** Lưu tối đa chừng này video (đủ mấy trang "Xem thêm video", không làm đầy bộ nhớ máy) */
export const MAX_SAVED_VIDEOS = 100;
/** Danh sách cũ quá thì bỏ, chờ có mạng tải mới */
const MAX_AGE_MS = 14 * 24 * 3600_000;

export interface SavedFeed { feed: Feed; at: number; seed: number }
interface Stored extends SavedFeed { f: number; owner: string; mode: string }

/** Máy của bé: chỉ giữ video kênh Thiếu nhi bố mẹ đã chọn */
export function videosToKeep(feed: Feed): VideoItem[] {
  const kid = feed.viewer?.mode === 'kid';
  return feed.videos
    .filter((v) => !kid || (v.risk.level === 'TRUSTED' && !v.risk.kid && channelFitsViewer(v.categories, { mode: 'kid' })))
    .slice(0, MAX_SAVED_VIDEOS);
}

/** owner: gia đình + vai trò của máy này. mode: chế độ người xem (người lớn / bé). */
export function saveFeed(owner: string, feed: Feed, seed: number): void {
  if (!owner) return;
  const data: Stored = {
    f: FORMAT, owner, mode: feed.viewer?.mode ?? 'senior', at: Date.now(), seed,
    feed: { ...feed, videos: videosToKeep(feed) },
  };
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* bộ nhớ đầy hoặc bị chặn: bỏ qua */ }
}

/** Đọc trang chủ đã lưu, chỉ khi đúng gia đình, đúng vai trò và đúng chế độ người xem hiện tại. */
export function loadFeed(owner: string, mode: string): SavedFeed | null {
  if (!owner) return null;
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null') as Stored | null;
    if (!d || d.f !== FORMAT || d.owner !== owner || d.mode !== mode || !Array.isArray(d.feed?.videos)) return null;
    if (Date.now() - d.at > MAX_AGE_MS) return null;
    // Đọc lại cũng lọc lần nữa cho chắc (máy của bé)
    return { feed: { ...d.feed, videos: videosToKeep(d.feed) }, at: d.at, seed: d.seed };
  } catch { return null; }
}

export function clearSavedFeed(): void {
  try { localStorage.removeItem(KEY); } catch { /* bỏ qua */ }
}

/**
 * Lưu sẵn các file của app đang chạy (kể cả lần mở đầu tiên, khi service worker chưa kịp quản lý trang),
 * để lần sau mất mạng vẫn mở được app. Dùng chung kho "ytm-assets" với service worker.
 */
export async function precacheLoadedAssets(): Promise<void> {
  if (!('caches' in self)) return;
  const base = new URL(import.meta.env.BASE_URL, location.href).href;
  const urls = performance.getEntriesByType('resource').map((e) => e.name)
    .filter((u) => u.startsWith(base + 'assets/'));
  if (!urls.length) return;
  const c = await caches.open('ytm-assets');
  await Promise.all(urls.map(async (u) => { if (!(await c.match(u, { ignoreVary: true }))) await c.add(u).catch(() => {}); }));
}
