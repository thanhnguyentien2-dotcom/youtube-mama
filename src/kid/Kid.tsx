import { useEffect, useState } from 'preact/hooks';
import { friendlyError, onReconnect } from '../lib/net.ts';
import type { Feed } from '../api/types.ts';
import { feedCache, feedRound, gotFeed, newRound, newRoundIfReopened, useApp } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { PagedVideoList, PullToRefresh, SkeletonList, SpeakButton } from '../components.tsx';
import { resetReveal } from '../lib/motion.ts';
import { momPrefs } from '../lib/momPrefs.ts';
import { speak } from '../lib/speak.ts';
import { toast } from '../lib/toast.ts';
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
          <PagedVideoList videos={feed.videos} auto
            empty={<><div class="kid-empty-ico" aria-hidden="true">📺</div>Bố mẹ chưa chọn video cho bé. Bé nhờ bố mẹ thêm kênh nhé.</>}
            end={
              <div class="kid-end">
                <div class="kid-end-ico" aria-hidden="true">🎉</div>
                <p class="kid-end-t">Bé xem hết rồi!</p>
                <button class="big kid-shuffle" onClick={() => { window.scrollTo({ top: 0 }); load(true); }}>🔀 Đổi video khác</button>
              </div>
            } />
        )}
      </main>
    </div>
  );
}

const say5 = (n: number) => `Còn ${n} phút nữa là hết giờ xem nhé`;
const SAY1 = 'Sắp hết giờ rồi, xem nốt một chút nhé';
const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
/** Mỗi mốc chỉ nhắc một lần mỗi ngày (nhớ trong sessionStorage). Trả về true nếu lần này là lần đầu. */
function firstTime(mark: string): boolean {
  const k = `ytm-kid-warn-${mark}-${dayKey()}`;
  try { if (sessionStorage.getItem(k)) return false; sessionStorage.setItem(k, '1'); } catch { /* không lưu được thì thôi */ }
  return true;
}

/** Còn bao nhiêu phút xem hôm nay: thanh màu + nhắc nhẹ khi sắp hết giờ */
export function TimeLeft() {
  const { viewer } = momPrefs.use();
  const sec = watchedToday.use();
  const per = viewer.minutesPerDay || 0;
  const left = per ? minutesLeft(per, sec) : 0;
  useEffect(() => {
    if (!per || left <= 0) return;
    if (left <= 1) { if (firstTime('1')) speak(SAY1); }
    else if (left <= 5) { if (firstTime('5')) { toast(say5(left)); speak(say5(left)); } }
  }, [per, left]);
  if (!per) return null;
  const pct = Math.max(0, Math.min(100, (left / per) * 100));
  const tone = left <= 2 ? 'red' : left <= 10 ? 'amber' : 'green';
  return (
    <>
      <div class={'timeleft meter ' + tone} role="status" aria-label={`Hôm nay bé còn ${left} phút xem`}>
        <b class="tl-txt">⏰ còn {left} phút</b>
        <span class="tl-bar" aria-hidden="true"><span class="tl-fill" style={{ width: pct + '%' }} /></span>
      </div>
      {left === 1 && <div class="windown" role="alert"><span aria-hidden="true">⏰</span> Sắp hết giờ rồi, xem nốt một chút nhé</div>}
    </>
  );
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
        <p>Hôm nay bé xem đủ rồi. Hẹn bé ngày mai nhé.</p>
        <SpeakButton class="big kid-listen" label="🔊 Nghe" text="Hết giờ xem rồi. Hôm nay bé xem đủ rồi. Hẹn bé ngày mai nhé." />
        <div class="tiles" aria-hidden="true"><span>⚽</span><span>📚</span><span>😴</span></div>
        <p class="muted adult">Bố mẹ có thể tăng giờ ở Cài đặt trên máy quản lý.</p>
      </main>
    </div>
  );
}
