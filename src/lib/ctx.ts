import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type { Api, Session, Unsub } from '../api/types.ts';
import type { VideoItem } from '../../shared/types.ts';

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
