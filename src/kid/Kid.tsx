import { useEffect, useState } from 'preact/hooks';
import { friendlyError, onReconnect } from '../lib/net.ts';
import type { Feed } from '../api/types.ts';
import { feedCache, feedRound, gotFeed, newRound, newRoundIfReopened, useApp } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { PagedVideoList, PullToRefresh, SkeletonList } from '../components.tsx';
import { resetReveal } from '../lib/motion.ts';
import { momPrefs } from '../lib/momPrefs.ts';
import { minutesLeft, refreshToday, watchedToday } from '../lib/screenTime.ts';

/** Trang chủ của bé: chỉ video từ kênh bố mẹ chọn cho bé. Không có ô tìm kiếm, không có nút hỏi. */
export function KidHome() {
  const { api, session } = useApp();
  const [feed, setFeed] = useState<Feed | null>(feedCache.feed);
  const [err, setErr] = useState('');
  const load = (reshuffle = false) => {
    if (reshuffle) { newRound(); resetReveal(); setFeed(feedCache.feed); }
    setErr('');
    return api.homeFeed(feedRound())
      .then((f) => { gotFeed(f); setFeed(f); })
      .catch((e) => setErr(friendlyError(e)));
  };
  useEffect(() => {
    // Mỗi lần về trang chủ đều tải lại danh sách
    if (newRoundIfReopened()) setFeed(feedCache.feed);
    load();
    // Mở lại app đang để ở trang chủ: tải video mới
    const onShow = () => { if (document.visibilityState === 'visible') { if (newRoundIfReopened()) setFeed(feedCache.feed); load(); } };
    document.addEventListener('visibilitychange', onShow);
    // Có mạng lại: tự tải video mới
    const off = onReconnect(() => load());
    return () => { document.removeEventListener('visibilitychange', onShow); off(); };
  }, []);

  return (
    <div class="mom kid">
      <PullToRefresh onRefresh={() => load(true)} />
      <header class="top kidtop">
        <h1><span aria-hidden="true">🌈</span> Video cho bé</h1>
        <TimeLeft />
        {session.role === 'child' && <button class="linkish" onClick={() => navigate('/con')}>← Về trang quản lý</button>}
      </header>
      <main class="wrap">
        {err && !feed ? (
          <div class="empty">Chưa tải được video. <br /><button class="big sec" onClick={() => load()}>Thử lại</button></div>
        ) : !feed ? <SkeletonList /> : (
          <PagedVideoList videos={feed.videos} empty="Bố mẹ chưa chọn video cho bé. Bé nhờ bố mẹ thêm kênh nhé." />
        )}
      </main>
    </div>
  );
}

/** Còn bao nhiêu phút xem hôm nay */
export function TimeLeft() {
  const { viewer } = momPrefs.use();
  const sec = watchedToday.use();
  if (!viewer.minutesPerDay) return null;
  const left = minutesLeft(viewer.minutesPerDay, sec);
  return <p class="timeleft" role="status">⏰ Hôm nay bé còn <b>{left} phút</b> xem</p>;
}

/** Hết giờ xem hôm nay */
export function TimeUp() {
  // Để màn này qua đêm: sang ngày mới thì mở lại
  useEffect(() => { const t = setInterval(refreshToday, 60_000); return () => clearInterval(t); }, []);
  return (
    <div class="mom kid timeup">
      <main class="wrap">
        <div class="moon" aria-hidden="true">🌙</div>
        <h1>Hết giờ xem rồi!</h1>
        <p>Hôm nay bé xem đủ rồi. Mình đi chơi, đọc sách hoặc nghỉ ngơi nhé.</p>
        <p class="muted">Hẹn bé ngày mai.</p>
      </main>
    </div>
  );
}
