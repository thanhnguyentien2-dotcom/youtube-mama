import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type { Api, Feed, Session, Unsub } from '../api/types.ts';
import type { VideoItem } from '../../shared/types.ts';
import { newSeed } from '../../shared/feedMix.ts';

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

/** Để app một lúc rồi mở lại thì coi như lần mở mới: xáo lại trang chủ. */
export const RESHUFFLE_AFTER_MS = 10 * 60_000;
let seed = newSeed();
/**
 * Thứ tự xáo trang chủ của lần mở app này (máy chủ xáo theo số này).
 * Xem video xong quay lại thì giữ nguyên để danh sách không nhảy lung tung;
 * mở lại app sau một lúc, hoặc bấm "Tải video mới", thì đổi số để xáo lại.
 */
export function feedSeed(reshuffle = false): number {
  if (reshuffle) { seed = newSeed(); feedCache.shown = FEED_PAGE; }
  return seed;
}
