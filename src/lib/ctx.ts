import { syncServer } from './screenTime.ts';
import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type { Api, Feed, Session, Unsub } from '../api/types.ts';
import type { VideoItem } from '../../shared/types.ts';
import { NEW_OPEN_AFTER_HIDDEN_MS, mixSaved, recordTop, startRound, type Round } from './feedRound.ts';
import { clearSavedFeed, loadFeed, saveFeed } from './offline.ts';
import { momPrefs, setMomPrefs } from './momPrefs.ts';

export const AppCtx = createContext<{ api: Api; session: Session; setSession: (s: Session) => void }>(null as any);
export const useApp = () => useContext(AppCtx);

/** Lắng nghe dữ liệu thời gian thực; trả về undefined khi đang tải. */
export function useLive<T>(sub: (cb: (v: T) => void) => Unsub, deps: unknown[] = []): T | undefined {
  const [v, setV] = useState<T | undefined>(undefined);
  useEffect(() => sub(setV), deps);
  return v;
}

/** Lưu tạm video đã thấy trong danh sách để mở trang xem ngay, không phải chờ. */
export const videoCache = new Map<string, VideoItem>();
export const remember = (vs: VideoItem[]) => vs.forEach((v) => videoCache.set(v.id, v));

/** Trang chủ của mẹ đã tải lần gần nhất (giữ lại khi quay về, và để gợi ý "Xem tiếp"). */
export const feedCache: { feed: Feed | null; at: number; shown: number } = { feed: null, at: 0, shown: 0 };
/** Mỗi lần bấm "Xem thêm video" hiện thêm chừng này video */
export const FEED_PAGE = 20;
feedCache.shown = FEED_PAGE;

/**
 * Lượt xáo trang chủ hiện tại (máy chủ xáo theo seed của lượt).
 * Mỗi lần mở app là một lượt mới, nên mỗi lần mở thấy danh sách khác (như app YouTube).
 * Xem video xong quay lại trang chủ thì vẫn cùng lượt, danh sách không nhảy lung tung.
 */
let round: Round = startRound();
let hiddenAt = 0;
let reopened = false;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > NEW_OPEN_AFTER_HIDDEN_MS) reopened = true;
  });
}

/** Bắt đầu lượt mới và xáo lại ngay danh sách đang có, để thấy thứ tự mới liền (kể cả khi mất mạng). */
export function newRound(): void {
  round = startRound();
  feedCache.shown = FEED_PAGE;
  if (feedCache.feed) feedCache.feed = { ...feedCache.feed, videos: mixSaved(feedCache.feed.videos, round) };
}

/** Gọi khi trang chủ hiện ra: nếu vừa quay lại app sau một lúc thì coi như mở app lần mới. */
export function newRoundIfReopened(): boolean {
  if (!reopened) return false;
  reopened = false;
  newRound();
  return true;
}

/** Tham số gửi máy chủ để xáo trang chủ theo lượt hiện tại */
export function feedRound(): { seed: number; recent: string[] } {
  return { seed: round.seed, recent: round.recent };
}

/** Trang chủ đã lưu trên máy thuộc về ai (gia đình + vai trò): đổi máy sang gia đình khác thì không dùng lại */
let owner = '';
const ownerOf = (s: Session) => (s.role === 'none' || !s.familyId ? '' : `${s.familyId}:${s.role}`);

/**
 * Gọi khi biết đã đăng nhập: lấy trang chủ đã lưu trên máy ra hiện ngay (mất mạng vẫn có video để chọn).
 * Thứ tự được xáo lại theo lượt mới của lần mở này.
 */
export function bindFeedOwner(s: Session): void {
  const next = ownerOf(s);
  // Đăng xuất / đổi sang gia đình khác: bỏ danh sách của người trước
  if (next !== owner && owner) { feedCache.feed = null; feedCache.at = 0; videoCache.clear(); }
  if (s.role === 'none' && owner) clearSavedFeed();
  owner = next;
  if (feedCache.feed || !owner) return;
  const saved = loadFeed(owner, momPrefs.get().viewer.mode);
  if (!saved) return;
  // Danh sách lần trước hiện ngay, nhưng xáo theo lượt mới: mở app là thấy thứ tự khác
  feedCache.feed = { ...saved.feed, videos: mixSaved(saved.feed.videos, round) }; feedCache.at = saved.at;
  remember(saved.feed.videos);
}

/** Nhận trang chủ mới từ máy chủ: nhớ cài đặt, giữ trong bộ nhớ và lưu xuống máy. */
export function gotFeed(f: Feed): void {
  setMomPrefs({ trustedOnly: f.trustedOnly, textSize: f.textSize, viewer: f.viewer });
  syncServer(f.kidUsedSec, f.kidDay);
  feedCache.feed = f; feedCache.at = Date.now();
  remember(f.videos);
  recordTop(round, f.videos);
  saveFeed(owner, f, round.seed);
}
