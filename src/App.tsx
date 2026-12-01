import { useEffect, useState } from 'preact/hooks';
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
import { AskSent } from './mom/AskSent.tsx';
import { ChildApp } from './child/ChildApp.tsx';
import { DemoBar } from './DemoBar.tsx';
import { feedCache, remember } from './lib/ctx.ts';
import { setMomPrefs } from './lib/momPrefs.ts';

export function App() {
  const [api, setApi] = useState<Api | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const route = useRoute();

  useEffect(() => {
    loadApi()
      .then(async (a) => { setApi(a); setSession(await a.session()); })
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
      if (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] === '' || Date.now() - feedCache.at < 60_000) return;
      api.homeFeed().then((f) => {
        setMomPrefs({ trustedOnly: f.trustedOnly, textSize: f.textSize });
        feedCache.feed = f; feedCache.at = Date.now(); remember(f.videos);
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
  if (session.role === 'none') {
    screen = first === 'lien-ket' || first === 'me' ? <LinkScreen initialCode={route.query.get('code') ?? ''} /> : <Welcome />;
  } else if (first === 'con' && session.role === 'child') {
    screen = <ChildApp tab={second ?? ''} />;
  } else if (first === 'tim') {
    screen = <MomSearch q={route.query.get('q') ?? ''} />;
  } else if (first === 'xem' && second) {
    screen = <MomWatch id={second} />;
  } else if (first === 'kenh' && second) {
    screen = <MomChannel id={second} />;
  } else if (first === 'da-gui') {
    screen = <AskSent />;
  } else {
    screen = <MomHome />;
  }

  return (
    <AppCtx.Provider value={{ api, session, setSession }}>
      {screen}
      {api.demo && <DemoBar />}
      <Toast />
    </AppCtx.Provider>
  );
}

function Toast() {
  const m = toastMsg.use();
  return <div class={'toast' + (m ? ' on' : '')} role="status" aria-live="polite">{m}</div>;
}
