import { useEffect, useRef, useState } from 'preact/hooks';
import { friendlyError, onReconnect } from '../lib/net.ts';
import type { Feed } from '../api/types.ts';
import { RESHUFFLE_AFTER_MS, feedCache, feedSeed, remember, useApp } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { ErrorBox, SearchBox, SkeletonList, VideoList } from '../components.tsx';
import { AnswerBanners } from './AnswerBanners.tsx';
import { DEMO_SEARCH_SUGGESTIONS } from '../../shared/demo.ts';
import { momPrefs, setMomPrefs } from '../lib/momPrefs.ts';

const ALL = 'Tất cả';
let lastCat = ALL;
/** Mở lại app sau từng này phút thì tự tải video mới (app cài ra màn hình chính không có nút tải lại). */
const STALE_MS = RESHUFFLE_AFTER_MS;

export function MomHome() {
  const { api, session } = useApp();
  const [feed, setFeed] = useState<Feed | null>(feedCache.feed);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [cat, setCat] = useState(lastCat);
  const { trustedOnly } = momPrefs.use();

  const load = (reshuffle = false) => {
    setErr(''); setBusy(true);
    api.homeFeed(feedSeed(reshuffle))
      .then((f) => { setMomPrefs({ trustedOnly: f.trustedOnly, textSize: f.textSize, viewer: f.viewer }); feedCache.feed = f; feedCache.at = Date.now(); remember(f.videos); setFeed(f); })
      .catch((e) => setErr(friendlyError(e)))
      .finally(() => setBusy(false));
  };
  useEffect(() => {
    // Mỗi lần về trang chủ đều tải lại danh sách (vẫn hiện danh sách cũ trong lúc chờ)
    load();
    const onShow = () => { if (document.visibilityState === 'visible' && Date.now() - feedCache.at > STALE_MS) load(true); };
    document.addEventListener('visibilitychange', onShow);
    // Có mạng lại: tự tải, mẹ không phải bấm gì
    const off = onReconnect(() => load());
    return () => { document.removeEventListener('visibilitychange', onShow); off(); };
  }, []);

  const videos = feed?.videos ?? [];
  // Chỉ hiện chủ đề đang có video, để mẹ không bấm vào chủ đề trống
  const cats = [ALL, ...(feed?.categories ?? []).filter((c) => videos.some((v) => v.categories?.includes(c)))];
  const current = cats.includes(cat) ? cat : ALL;
  const pick = (c: string) => { lastCat = c; setCat(c); window.scrollTo({ top: 0 }); };
  const shown = videos.filter((v) => current === ALL || v.categories?.includes(current));
  // Chủ đề đang chọn luôn nằm trong tầm nhìn của thanh chủ đề
  const chipsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = chipsRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (nav && el) nav.scrollLeft = el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2;
  }, [current, cats.length]);

  return (
    <div class="mom">
      <header class="top">
        <h1>YouTube Mama</h1>
        {trustedOnly ? <p class="sub">Video từ các kênh {childOf(feed?.childName)} đã chọn cho mẹ</p> : <SearchBox />}
        {session.role === 'child' && <button class="linkish" onClick={() => navigate('/con')}>← Về trang quản lý của con</button>}
      </header>
      {cats.length > 2 && (
        <nav class="chips sticky" aria-label="Chủ đề" ref={chipsRef}>
          {cats.map((c) => <button key={c} class="chip" aria-pressed={c === current} onClick={() => pick(c)}>{c}</button>)}
        </nav>
      )}
      <main class="wrap">
        <AnswerBanners />
        {api.demo && !trustedOnly && (
          <div class="try">Thử tìm:{DEMO_SEARCH_SUGGESTIONS.map((w) => (
            <button key={w} onClick={() => navigate('/tim?q=' + encodeURIComponent(w))}>{w}</button>
          ))}</div>
        )}
        {busy && feed && <p class="refreshing" role="status"><span class="spinner" /> Đang cập nhật video mới…</p>}
        {err && !feed ? (
          <ErrorBox text={err} onRetry={busy ? undefined : () => load()} />
        ) : !feed ? <SkeletonList /> : (
          <>
            <VideoList videos={shown} empty={videos.length ? 'Chủ đề này chưa có video mới.' : `${feed.childName || 'Con'} chưa chọn kênh nào. Mẹ nhờ con thêm kênh nhé.`} />
            <div class="more">
              {err && <p class="note" role="alert">{err}</p>}
              <button class="big sec" disabled={busy} onClick={() => { load(true); window.scrollTo({ top: 0 }); }}>{busy ? 'Đang tải…' : '↻ Tải video mới'}</button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/** Tên mẹ gọi con, viết thường nếu chỉ là "Con" để đứng giữa câu. */
const childOf = (name?: string) => (!name || name.toLowerCase() === 'con' ? 'con' : name);
