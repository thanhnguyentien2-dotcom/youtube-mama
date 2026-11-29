// Nguồn dữ liệu video: YouTube Data API v3 thật, hoặc dữ liệu mẫu khi chưa có key.
import { HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import type { ChannelInfo, VideoInfo } from '../../shared/types.ts';
import { demoData, demoSearch } from '../../shared/demo.ts';
import { cached, cachedMany, HOUR } from './cache.ts';

export interface Source {
  demo: boolean;
  channels(ids: string[]): Promise<Map<string, ChannelInfo>>;
  videos(ids: string[]): Promise<Map<string, VideoInfo>>;
  uploads(ch: ChannelInfo, max?: number): Promise<string[]>;
  search(q: string): Promise<string[]>;
  resolveChannel(input: string): Promise<string | null>;
}

const BASE = 'https://www.googleapis.com/youtube/v3/';
/** YouTube trả 200 cho /shorts/<id> nếu là Shorts, chuyển hướng (303) nếu là video thường. Lỗi mạng: null (không đoán). */
async function probeShort(id: string): Promise<boolean | null> {
  try {
    const r = await fetch(`https://www.youtube.com/shorts/${encodeURIComponent(id)}`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(5_000) });
    if (r.status === 200) return true;
    if (r.status >= 300 && r.status < 400) return false;
    return null;
  } catch { return null; }
}
/** "PT1H2M3S" → 3723 */
const isoDuration = (d?: string) => {
  const m = d?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + (+(m[4] ?? 0)) : undefined;
};
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export function youtubeSource(key: string): Source {
  async function yt(path: string, params: Record<string, string>): Promise<any> {
    const url = BASE + path + '?' + new URLSearchParams({ ...params, key });
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) {
      const body = await r.text();
      logger.warn('YouTube API error', { path, status: r.status, body: body.slice(0, 500) });
      if (body.includes('quotaExceeded')) {
        throw new HttpsError('resource-exhausted', 'Hôm nay YouTube đã hết lượt tìm. Mẹ xem các video có sẵn nhé, mai tìm tiếp.');
      }
      throw new HttpsError('unavailable', 'YouTube đang trục trặc, mẹ thử lại sau một chút nhé.');
    }
    return r.json();
  }

  const toChannel = (c: any): ChannelInfo => ({
    id: c.id,
    title: c.snippet?.title ?? '',
    handle: c.snippet?.customUrl,
    thumb: c.snippet?.thumbnails?.medium?.url ?? c.snippet?.thumbnails?.default?.url,
    publishedAt: c.snippet?.publishedAt,
    videoCount: c.statistics?.videoCount != null ? Number(c.statistics.videoCount) : undefined,
    subscriberCount: c.statistics?.hiddenSubscriberCount || c.statistics?.subscriberCount == null ? undefined : Number(c.statistics.subscriberCount),
    uploadsPlaylistId: c.contentDetails?.relatedPlaylists?.uploads,
  });

  return {
    demo: false,
    // Thông tin kênh: đệm 24 giờ
    channels: (ids) => cachedMany('ch', ids, 24 * HOUR, async (missing) => {
      const out = new Map<string, ChannelInfo>();
      for (const part of chunk(missing, 50)) {
        const d = await yt('channels', { part: 'snippet,statistics,contentDetails', id: part.join(','), maxResults: '50' });
        for (const c of d.items ?? []) out.set(c.id, toChannel(c));
      }
      return out;
    }),
    // Chi tiết video (để biết có nhúng được không): đệm 6 giờ
    videos: (ids) => cachedMany('vid3', ids, 6 * HOUR, async (missing) => {
      const out = new Map<string, VideoInfo>();
      for (const part of chunk(missing, 50)) {
        const d = await yt('videos', { part: 'snippet,status,contentDetails', id: part.join(','), maxResults: '50' });
        for (const v of d.items ?? []) {
          const s = v.snippet ?? {};
          const playable = v.status?.embeddable !== false && v.status?.privacyStatus === 'public'
            && s.liveBroadcastContent !== 'upcoming';
          out.set(v.id, {
            id: v.id,
            title: s.title ?? '',
            description: String(s.description ?? '').slice(0, 1500),
            channelId: s.channelId,
            channelTitle: s.channelTitle ?? '',
            publishedAt: s.publishedAt,
            thumb: s.thumbnails?.high?.url ?? s.thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
            embeddable: playable,
            synthetic: v.status?.containsSyntheticMedia === true,
            durationSec: isoDuration(v.contentDetails?.duration),
          });
        }
      }
      // Chỉ video ≤ 3 phút mới có thể là Shorts: hỏi YouTube cho chắc (link /shorts/ trả 200 nếu đúng là Shorts)
      const maybe = [...out.values()].filter((v) => v.durationSec && v.durationSec <= 180).map((v) => v.id);
      if (maybe.length) {
        const shorts = await cachedMany('short', maybe, 30 * 24 * HOUR, async (ids) => {
          const res = await Promise.all(ids.map(async (id) => [id, await probeShort(id)] as const));
          return new Map(res.filter(([, r]) => r != null) as [string, boolean][]);
        });
        for (const [id, isS] of shorts) { const v = out.get(id); if (v && isS) v.short = true; }
      }
      return out;
    }),
    // Video mới của kênh: đệm 3 giờ
    uploads: (ch, max = 10) => {
      if (!ch.uploadsPlaylistId) return Promise.resolve([]);
      return cached('up', `${ch.uploadsPlaylistId}:${max}`, 3 * HOUR, async () => {
        const d = await yt('playlistItems', { part: 'contentDetails', playlistId: ch.uploadsPlaylistId!, maxResults: String(max) });
        return (d.items ?? []).map((i: any) => i.contentDetails?.videoId).filter(Boolean) as string[];
      });
    },
    // Tìm kiếm tốn 100 đơn vị: đệm 6 giờ theo câu tìm đã chuẩn hóa
    search: (q) => cached('search', q.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' '), 6 * HOUR, async () => {
      const d = await yt('search', {
        part: 'id', type: 'video', q, maxResults: '25', regionCode: 'VN', relevanceLanguage: 'vi',
        safeSearch: 'strict', videoEmbeddable: 'true',
      });
      return (d.items ?? []).map((i: any) => i.id?.videoId).filter(Boolean) as string[];
    }),
    resolveChannel: (input) => cached('resolve', input.trim().toLowerCase(), 24 * HOUR, async () => {
      const s = input.trim();
      let m = s.match(/(UC[\w-]{22})/);
      if (m) return m[1];
      m = s.match(/@([\w.\-À-ỹ]+)/u);
      if (m) {
        const d = await yt('channels', { part: 'id', forHandle: '@' + m[1] });
        if (d.items?.[0]) return d.items[0].id as string;
      }
      m = s.match(/youtube\.com\/user\/([\w.\-]+)/i);
      if (m) {
        const d = await yt('channels', { part: 'id', forUsername: m[1] });
        if (d.items?.[0]) return d.items[0].id as string;
      }
      // Tên kênh hoặc link /c/...: phải dùng search (100 đơn vị)
      const name = s.replace(/^https?:\/\/(www\.|m\.)?youtube\.com\/(c\/)?/i, '').replace(/[/?#].*$/, '');
      if (!name) return null;
      const d = await yt('search', { part: 'snippet', type: 'channel', q: name, maxResults: '1' });
      return (d.items?.[0]?.snippet?.channelId as string) ?? null;
    }),
  };
}

export function demoSource(): Source {
  const { channels, videos } = demoData();
  const chMap = new Map(channels.map((c) => [c.id, c]));
  const vMap = new Map(videos.map((v) => [v.id, v]));
  const pick = <T,>(m: Map<string, T>, ids: string[]) => new Map(ids.filter((i) => m.has(i)).map((i) => [i, m.get(i)!]));
  return {
    demo: true,
    channels: async (ids) => pick(chMap, ids),
    videos: async (ids) => pick(vMap, ids),
    uploads: async (ch) => videos.filter((v) => v.channelId === ch.id).map((v) => v.id),
    search: async (q) => demoSearch(q, videos, channels).map((v) => v.id),
    resolveChannel: async (input) => {
      const s = input.trim().toLowerCase();
      return channels.find((c) => c.id.toLowerCase() === s || c.handle === s || s.includes(c.handle!.slice(1)))?.id ?? null;
    },
  };
}
