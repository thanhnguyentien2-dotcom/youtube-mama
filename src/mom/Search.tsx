import { useEffect, useState } from 'preact/hooks';
import { friendlyError } from '../lib/net.ts';
import type { SearchResult } from '../api/types.ts';
import { remember, useApp } from '../lib/ctx.ts';
import { goHome } from '../lib/router.ts';
import { ErrorBox, SearchBox, SkeletonList, VideoList } from '../components.tsx';
import { track } from '../lib/motion.ts';
import { momPrefs } from '../lib/momPrefs.ts';

const cache = new Map<string, SearchResult>();

export function MomSearch({ q }: { q: string }) {
  const { api } = useApp();
  const { trustedOnly } = momPrefs.use();
  // Kết quả nhớ theo cả chế độ "chỉ kênh đã duyệt", để đổi chế độ thì tìm lại
  const key = (trustedOnly ? 'only:' : 'all:') + q;
  const [res, setRes] = useState<SearchResult | null>(cache.get(key) ?? null);
  const [err, setErr] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!q) return;
    let alive = true;
    setErr('');
    if (cache.has(key)) { setRes(cache.get(key)!); return; }
    setRes(null);
    track(api.search(q)).then((r) => { if (!alive) return; cache.set(key, r); remember(r.videos); setRes(r); })
      .catch((e) => { if (alive) setErr(friendlyError(e)); });
    return () => { alive = false; };
  }, [key, retry]);

  const hiddenText = res?.hiddenCount ? `Đã ẩn ${res.hiddenCount} video có dấu hiệu lừa đảo hoặc sai lệch.` : '';


  return (
    <div class="mom">
      <header class="top">
        <SearchBox initial={q} onBack={goHome} />
      </header>
      <main class="wrap">
        <h2 class="rtitle">Kết quả cho “{q}”</h2>
        {trustedOnly && <p class="hint">Chỉ tìm trong các kênh con đã chọn cho mẹ.</p>}
        {hiddenText && (
          <div class="note">🛡 {hiddenText}</div>
        )}
        {err ? <ErrorBox text={err} onRetry={() => setRetry((r) => r + 1)} onHome={goHome} /> : !res ? <><p class="hint" role="status"><span class="spinner" /> Đang tìm và kiểm tra video…</p><SkeletonList /></> : (
          res.videos.length ? <VideoList videos={res.videos} empty="" /> : (
          <div class="empty">Không tìm thấy video phù hợp. Mẹ thử tìm chữ khác nhé.
            <br /><button class="big sec" onClick={goHome}>Về trang chủ</button>
          </div>
        )
        )}
      </main>
    </div>
  );
}
