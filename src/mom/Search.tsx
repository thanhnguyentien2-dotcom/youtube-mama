import { useEffect, useState } from 'preact/hooks';
import type { SearchResult } from '../api/types.ts';
import { remember, useApp } from '../lib/ctx.ts';
import { goBack } from '../lib/router.ts';
import { Loading, SearchBox, VideoList } from '../components.tsx';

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

  const hiddenText = res?.hiddenCount ? `Đã ẩn ${res.hiddenCount} video có dấu hiệu lừa đảo hoặc sai lệch.` : '';
  const topics = res?.unapprovedTopics?.map((t) => t.toLowerCase()).join(', ') || '';
  const unapprovedText = res?.unapprovedCount
    ? `Đã ẩn ${res.unapprovedCount} video về ${topics} từ kênh con chưa duyệt. Với những chủ đề này, mẹ chỉ xem kênh con đã chọn.`
    : '';

  return (
    <div class="mom">
      <header class="top">
        <SearchBox initial={q} onBack={() => goBack('/')} />
      </header>
      <main class="wrap">
        <h2 class="rtitle">Kết quả cho “{q}”</h2>
        {unapprovedText && <div class="note info">🛡 {unapprovedText}</div>}
        {hiddenText && (
          <div class="note">🛡 {hiddenText}</div>
        )}
        {err ? <div class="empty">{err}</div> : !res ? <Loading text="Đang tìm và kiểm tra video…" /> : (
          <VideoList videos={res.videos} empty={res.unapprovedCount ? 'Chưa có video phù hợp từ kênh con đã chọn. Mẹ nhờ con thêm kênh nhé.' : 'Không tìm thấy video phù hợp. Mẹ thử tìm chữ khác nhé.'} />
        )}
      </main>
    </div>
  );
}
