import { useEffect, useState } from 'preact/hooks';
import type { Feed } from '../api/types.ts';
import { remember, useApp } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { Loading, SearchBox, VideoList } from '../components.tsx';
import { AnswerBanners } from './AnswerBanners.tsx';
import { DEMO_SEARCH_SUGGESTIONS } from '../../shared/demo.ts';

let lastFeed: Feed | null = null; // giữ lại khi quay về trang chủ
let lastCat = 'Tất cả';

export function MomHome() {
  const { api, session } = useApp();
  const [feed, setFeed] = useState<Feed | null>(lastFeed);
  const [err, setErr] = useState('');
  const [cat, setCat] = useState(lastCat);

  const load = () => {
    setErr('');
    api.homeFeed().then((f) => { lastFeed = f; remember(f.videos); setFeed(f); }).catch((e) => setErr(e.message));
  };
  useEffect(load, []);

  const pick = (c: string) => { lastCat = c; setCat(c); };
  const cats = ['Tất cả', ...(feed?.categories ?? [])];
  const shown = (feed?.videos ?? []).filter((v) => cat === 'Tất cả' || v.category === cat);

  return (
    <div class="mom">
      <header class="top">
        <h1>YouTube của Mẹ</h1>
        <SearchBox />
        {session.role === 'child' && <button class="linkish" onClick={() => navigate('/con')}>← Về trang quản lý của con</button>}
      </header>
      <main class="wrap">
        <AnswerBanners />
        {api.demo && (
          <div class="try">Thử tìm:{DEMO_SEARCH_SUGGESTIONS.map((w) => (
            <button key={w} onClick={() => navigate('/tim?q=' + encodeURIComponent(w))}>{w}</button>
          ))}</div>
        )}
        <nav class="chips" aria-label="Chủ đề">
          {cats.map((c) => <button key={c} class="chip" aria-pressed={c === cat} onClick={() => pick(c)}>{c}</button>)}
        </nav>
        {err ? (
          <div class="empty">{err}<br /><button class="big sec" onClick={load}>Thử lại</button></div>
        ) : !feed ? <Loading /> : (
          <VideoList videos={shown} empty={feed.videos.length ? 'Chủ đề này chưa có video mới.' : 'Con chưa chọn kênh nào. Mẹ nhờ con thêm kênh nhé.'} />
        )}
      </main>
    </div>
  );
}
