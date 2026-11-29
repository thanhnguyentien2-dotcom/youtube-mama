import { useEffect, useState } from 'preact/hooks';
import type { SearchResult } from '../api/types.ts';
import { remember, useApp } from '../lib/ctx.ts';
import { goBack } from '../lib/router.ts';
import { Loading, SearchBox, SpeakButton, VideoList } from '../components.tsx';

const cache = new Map<string, SearchResult>();

export function MomSearch({ q }: { q: string }) {
  const { api } = useApp();
  const [res, setRes] = useState<SearchResult | null>(cache.get(q) ?? null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!q) return;
    setErr('');
    if (cache.has(q)) { setRes(cache.get(q)!); return; }
    setRes(null);
    api.search(q).then((r) => { cache.set(q, r); remember(r.videos); setRes(r); }).catch((e) => setErr(e.message));
  }, [q]);

  const hiddenText = res?.hiddenCount ? `Đã ẩn ${res.hiddenCount} video từ kênh đáng ngờ để mẹ không phải xem.` : '';

  return (
    <div class="mom">
      <header class="top">
        <button class="back-top" onClick={() => goBack('/')}>← Trang chủ</button>
        <SearchBox initial={q} />
      </header>
      <main class="wrap">
        <h2>Kết quả cho “{q}”</h2>
        {hiddenText && (
          <div class="note row">
            <span>🛡 {hiddenText}</span>
            <SpeakButton class="small sec" text={hiddenText} />
          </div>
        )}
        {err ? <div class="empty">{err}</div> : !res ? <Loading text="Đang tìm và kiểm tra video…" /> : (
          <VideoList videos={res.videos} empty="Không tìm thấy video phù hợp. Mẹ thử tìm chữ khác nhé." />
        )}
      </main>
    </div>
  );
}
