import { useEffect, useRef, useState } from 'preact/hooks';
import { friendlyError, online, onReconnect } from '../lib/net.ts';
import type { Feed } from '../api/types.ts';
import { FEED_PAGE, feedCache, feedRound, gotFeed, newRound, newRoundIfReopened, useApp } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { ErrorBox, FirstTip, PagedVideoList, PullToRefresh, SearchBox, SkeletonList } from '../components.tsx';
import { reducedMotion, resetReveal } from '../lib/motion.ts';
import { AnswerBanners } from './AnswerBanners.tsx';
import { DEMO_SEARCH_SUGGESTIONS } from '../../shared/demo.ts';
import { momPrefs } from '../lib/momPrefs.ts';
import { warmPlayer } from '../lib/warmPlayer.ts';
import { clearSpot, clock, getSpot } from '../lib/resume.ts';
import { who, Who, kin, Kin } from '../lib/who.ts';

const ALL = 'Tất cả';
let lastCat = ALL;

export function MomHome() {
  const { api, session } = useApp();
  const [feed, setFeed] = useState<Feed | null>(feedCache.feed);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [cat, setCat] = useState(lastCat);
  const { trustedOnly } = momPrefs.use();
  const on = online.use();

  /** Đang kéo để làm mới: vòng tròn trên cùng đã báo đang tải, không hiện thêm dòng "Đang cập nhật" */
  const [pulled, setPulled] = useState(false);
  const load = (reshuffle = false) => {
    if (reshuffle) { newRound(); resetReveal(); setFeed(feedCache.feed); }
    setErr(''); setBusy(true);
    return api.homeFeed(feedRound())
      .then((f) => { gotFeed(f); setFeed(f); })
      .catch((e) => setErr(friendlyError(e)))
      .finally(() => setBusy(false));
  };
  const pullRefresh = () => { setPulled(true); return load(true).finally(() => setPulled(false)); };
  // Tải sẵn trình phát lúc rảnh: bấm video là phát ngay
  useEffect(() => { const t = setTimeout(warmPlayer, 1500); return () => clearTimeout(t); }, []);
  useEffect(() => {
    // Mỗi lần về trang chủ đều tải lại danh sách (vẫn hiện danh sách cũ trong lúc chờ)
    // Quay lại app sau một lúc (đã mở lại app) thì xáo lại ngay
    if (newRoundIfReopened()) setFeed(feedCache.feed);
    load();
    const onShow = () => { if (document.visibilityState === 'visible') { if (newRoundIfReopened()) setFeed(feedCache.feed); load(); } };
    document.addEventListener('visibilitychange', onShow);
    // Có mạng lại: tự tải, mẹ không phải bấm gì
    const off = onReconnect(() => load());
    return () => { document.removeEventListener('visibilitychange', onShow); off(); };
  }, []);

  const videos = feed?.videos ?? [];
  // Chỉ hiện chủ đề đang có video, để mẹ không bấm vào chủ đề trống
  const cats = [ALL, ...(feed?.categories ?? []).filter((c) => videos.some((v) => v.categories?.includes(c)))];
  const current = cats.includes(cat) ? cat : ALL;
  const pick = (c: string) => { lastCat = c; feedCache.shown = FEED_PAGE; setCat(c); window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); };
  const shown = videos.filter((v) => current === ALL || v.categories?.includes(current));
  // Chủ đề đang chọn luôn nằm trong tầm nhìn của thanh chủ đề
  const chipsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = chipsRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (nav && el) nav.scrollTo({ left: el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [current, cats.length]);

  return (
    <div class="mom">
      <PullToRefresh onRefresh={pullRefresh} />
      <header class="top">
        <h1>YouTube Mama</h1>
        {trustedOnly ? <p class="sub">Video từ các kênh {childOf(feed?.childName)} đã chọn cho {who()}</p> : <SearchBox />}
        {session.role === 'child' && <button class="linkish" onClick={() => navigate('/con')}>← Về trang quản lý của con</button>}
      </header>
      {cats.length > 2 && (
        <nav class="chips sticky" aria-label="Chủ đề" ref={chipsRef}>
          {cats.map((c) => <button key={c} class="chip" aria-pressed={c === current} onClick={() => pick(c)}>{c}</button>)}
        </nav>
      )}
      <main class="wrap">
        <AnswerBanners />
        <ResumeBanner />
        {/* Lần đầu mở app: 3 bước dùng, bấm nút "hiểu rồi" là ẩn */}
        {videos.length > 0 && <FirstTip />}
        {api.demo && !trustedOnly && (
          <div class="try">Thử tìm:{DEMO_SEARCH_SUGGESTIONS.map((w) => (
            <button key={w} onClick={() => navigate('/tim?q=' + encodeURIComponent(w))}>{w}</button>
          ))}</div>
        )}
        {busy && feed && !pulled && <p class="refreshing" role="status"><span class="spinner" /> Đang cập nhật video mới…</p>}
        {err && !feed ? (
          <ErrorBox text={err} onRetry={busy ? undefined : () => load()} />
        ) : !feed ? <SkeletonList /> : (
          <>
            {err && (on ? <p class="note" role="alert">{err}</p> : <p class="note saved" role="status">Đây là video đã lưu trên máy từ lần trước. Xem video cần có mạng, có mạng lại app sẽ tự cập nhật.</p>)}
            <PagedVideoList videos={shown} empty={videos.length ? 'Chủ đề này chưa có video mới.' : `${feed.childName || Kin()} chưa chọn kênh nào. ${Who()} nhờ ${kin()} thêm kênh nhé.`} />
          </>
        )}
      </main>
    </div>
  );
}

/** Tên mẹ gọi con, viết thường nếu chỉ là "Con" để đứng giữa câu. */
const childOf = (name?: string) => (!name || name.toLowerCase() === 'con' ? kin() : name);

/** Mẹ thoát app giữa chừng lúc đang xem (iPhone dừng video): nút to xem tiếp đúng chỗ đó */
function ResumeBanner() {
  const [spot, setSpot] = useState(() => { const s = getSpot(); return s?.left ? s : null; });
  if (!spot) return null;
  return (
    <section class="resume" aria-label="Xem tiếp">
      <button class="resume-go" onClick={() => navigate('/xem/' + encodeURIComponent(spot.id))}>
        <span class="big" aria-hidden="true">▶</span>
        <span class="txt"><b>Xem tiếp video đang xem dở</b><span class="t">{spot.title}</span><span class="at">Từ phút {clock(spot.t)}</span></span>
      </button>
      <button class="resume-x" aria-label="Bỏ qua, không xem tiếp" onClick={() => { clearSpot(spot.id); setSpot(null); }}>✕</button>
    </section>
  );
}
