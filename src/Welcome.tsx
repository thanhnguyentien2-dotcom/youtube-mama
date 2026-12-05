import { useState } from 'preact/hooks';
import { useApp } from './lib/ctx.ts';
import { navigate } from './lib/router.ts';
import { InstallHint } from './components.tsx';

export function Welcome() {
  const { api, setSession } = useApp();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const child = async () => {
    setBusy(true); setErr('');
    try { setSession(await api.signInChild()); navigate('/con'); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div class="mom">
      <header class="top">
        <h1>YouTube Mama</h1>
        <p>YouTube an toàn cho ông bà và trẻ nhỏ. Chỉ có kênh người thân đã chọn, video đáng ngờ được ẩn hoặc cảnh báo.</p>
      </header>
      <main class="wrap">
        <h2 class="center">Ai đang dùng máy này?</h2>
        <div class="stack">
          <button class="big pri" onClick={() => navigate('/lien-ket')}>Ông bà, bé: nhập mã nối máy</button>
          <button class="big sec" disabled={busy} onClick={child}>{busy ? 'Đang đăng nhập…' : 'Quản lý: đăng nhập Google'}</button>
        </div>
        {err && <p class="note">{err}</p>}
        <InstallHint />
      </main>
    </div>
  );
}
