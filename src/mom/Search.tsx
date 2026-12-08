import { useEffect, useState } from 'preact/hooks';
import { friendlyError } from '../lib/net.ts';
import type { SearchResult } from '../api/types.ts';
import { feedCache, remember, useApp } from '../lib/ctx.ts';
import { goHome, navigate } from '../lib/router.ts';
import { ErrorBox, SearchBox, SkeletonList, VideoList, VoiceButton } from '../components.tsx';
import { DEMO_SEARCH_SUGGESTIONS } from '../../shared/demo.ts';
import { track } from '../lib/motion.ts';
import { momPrefs } from '../lib/momPrefs.ts';
import { who, Who, kin } from '../lib/who.ts';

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


  // Gợi ý để mẹ bấm thay vì gõ: các chủ đề đang có trên trang chủ
  const ideas = suggestions(api.demo).filter((w) => w.toLowerCase() !== q.toLowerCase()).slice(0, 6);
  const Ideas = () => ideas.length ? (
    <div class="ideas">
      <p>{Who()} thử bấm một chủ đề:</p>
      <div class="ideas-list">{ideas.map((w) => <button key={w} class="chip" onClick={() => navigate('/tim?q=' + encodeURIComponent(w))}>{w}</button>)}</div>
    </div>
  ) : null;

  return (
    <div class="mom">
      <header class="top">
        <SearchBox initial={q} onBack={goHome} autoFocus={!q} />
      </header>
      <main class="wrap">
        {!q ? (
          <div class="search-start">
            <h2>{Who()} muốn xem gì?</h2>
            <p class="hint">Gõ vài chữ vào ô trắng ở trên rồi bấm <b>Tìm</b>.</p>
            <VoiceButton />
            <Ideas />
          </div>
        ) : (
          <>
            <h2 class="rtitle">{res?.videos.length ? `${res.videos.length} video cho “${q}”` : `Kết quả cho “${q}”`}</h2>
            {trustedOnly && <p class="hint">Chỉ tìm trong các kênh {kin()} đã chọn cho {who()}.</p>}
            {hiddenText && <div class="note">🛡 {hiddenText}</div>}
            {err ? <ErrorBox text={err} onRetry={() => setRetry((r) => r + 1)} onHome={goHome} /> : !res ? <><p class="hint" role="status"><span class="spinner" /> Đang tìm và kiểm tra video…</p><SkeletonList /></> : (
              res.videos.length ? <VideoList videos={res.videos} empty="" /> : (
                <div class="noresult" role="status">
                  <span class="noresult-ico" aria-hidden="true">🔍</span>
                  <h3>Chưa tìm thấy video nào</h3>
                  <p>{Who()} thử gõ ngắn hơn, chỉ 1 hoặc 2 chữ.</p>
                  <Ideas />
                  <div class="stack">
                    <VoiceButton />
                    <button class="big sec" onClick={goHome}>Về trang chủ</button>
                  </div>
                </div>
              )
            )}
          </>
        )}
      </main>
    </div>
  );
}

function suggestions(demo: boolean): string[] {
  const cats = (feedCache.feed?.categories ?? []).filter((c) => c !== 'Thiếu nhi');
  return cats.length ? cats : demo ? DEMO_SEARCH_SUGGESTIONS : [];
}
