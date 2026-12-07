import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { pageEnter } from './lib/motion.ts';
import { loadApi } from './api/index.ts';
import type { Api, Session } from './api/types.ts';
import { AppCtx } from './lib/ctx.ts';
import { replace, useRoute } from './lib/router.ts';
import { toastMsg } from './lib/toast.ts';
import { Welcome } from './Welcome.tsx';
import { LinkScreen } from './mom/Link.tsx';
import { MomHome } from './mom/Home.tsx';
import { MomSearch } from './mom/Search.tsx';
import { MomWatch } from './mom/Watch.tsx';
import { MomChannel } from './mom/Channel.tsx';
import { ChildApp } from './child/ChildApp.tsx';
import { DemoBar } from './DemoBar.tsx';
import { OfflineBar, TopProgress } from './components.tsx';
import { feedCache, feedRound, gotFeed, bindFeedOwner } from './lib/ctx.ts';
import { isKid, momPrefs } from './lib/momPrefs.ts';
import { timeUp, watchedToday } from './lib/screenTime.ts';
import { KidHome, TimeUp } from './kid/Kid.tsx';

export function App() {
  const [api, setApi] = useState<Api | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  /** Đổi người dùng (nối máy, đăng xuất…): đổi luôn trang chủ đã lưu trên máy */
  const setSessionBound = (s: Session) => { bindFeedOwner(s); setSession(s); };
  const [error, setError] = useState('');
  const route = useRoute();
  const prefs = momPrefs.use();
  const watched = watchedToday.use();
  // Đổi trang: trang mới mờ dần vào (mở trang mới thì trượt nhẹ lên), không nhảy cứng
  const pageRef = useRef<HTMLDivElement>(null);
  const ready = !!api && !!session;
  useLayoutEffect(() => { if (ready) pageEnter(pageRef.current); }, [route.path, ready]);

  useEffect(() => {
    loadApi()
      .then(async (a) => { const s = await a.session(); setApi(a); setSessionBound(s); })
      .catch(() => setError('Không mở được ứng dụng. Kiểm tra mạng rồi mở lại nhé.'));
  }, []);

  // Con mở app ở trang chủ thì chuyển vào khu quản lý
  useEffect(() => {
    if (session?.role === 'child' && route.path === '/') replace('/con');
    if (session?.role === 'mom' && route.path.startsWith('/con')) replace('/');
  }, [session?.role, route.path]);

  // Máy của mẹ: lấy cài đặt con chỉnh (chỉ kênh đã duyệt, cỡ chữ) khi mở app hoặc quay lại app, dù đang ở màn nào.
  // Trang chủ tự tải nên chỉ cần làm khi mẹ đang ở màn khác.
  useEffect(() => {
    if (!api || session?.role !== 'mom') return;
    const sync = () => {
      // Trang chủ tự tải; riêng màn "Hết giờ" thì không, nên vẫn hỏi máy chủ (bố mẹ có thể đã tăng giờ hoặc đổi chế độ)
      const atHome = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] === '';
      const showingTimeUp = isKid() && timeUp(momPrefs.get().viewer.minutesPerDay);
      if ((atHome && !showingTimeUp) || Date.now() - feedCache.at < 60_000) return;
      api.homeFeed(feedRound()).then((f) => {
        gotFeed(f);
      }).catch(() => { /* lỗi mạng: dùng cài đặt đã nhớ */ });
    };
    sync();
    const onShow = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [api, session?.role]);

  if (error) return <div class="splash"><p>{error}</p></div>;
  if (!api || !session) return <div class="splash" aria-busy="true"><div class="logo">▶</div><p>Đang mở…</p></div>;

  let screen;
  const [first, second] = route.parts;
  // Máy của bé: không tìm kiếm; hết giờ thì chỉ còn màn hình "Hết giờ"
  const kid = session.role === 'mom' && isKid(prefs);
  if (session.role === 'none') {
    screen = first === 'lien-ket' || first === 'me' ? <LinkScreen initialCode={route.query.get('code') ?? ''} /> : <Welcome />;
  } else if (first === 'con' && session.role === 'child') {
    screen = <ChildApp tab={second ?? ''} />;
  } else if (kid && timeUp(prefs.viewer.minutesPerDay, watched)) {
    screen = <TimeUp />;
  } else if (first === 'tim' && !kid) {
    screen = <MomSearch q={route.query.get('q') ?? ''} />;
  } else if (first === 'xem' && second) {
    screen = <MomWatch id={second} />;
  } else if (first === 'kenh' && second) {
    screen = <MomChannel id={second} />;
  } else {
    screen = kid ? <KidHome /> : <MomHome />;
  }

  return (
    <AppCtx.Provider value={{ api, session, setSession: setSessionBound }}>
      <TopProgress />
      <div class="page" ref={pageRef}>{screen}</div>
      {session.role === 'mom' && <OfflineBar />}
      {api.demo && <DemoBar />}
      <Toast />
    </AppCtx.Provider>
  );
}

function Toast() {
  const m = toastMsg.use();
  return <div class={'toast' + (m ? ' on' : '')} role="status" aria-live="polite">{m}</div>;
}
