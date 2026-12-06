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
        <p>YouTube an toàn cho ông bà và trẻ nhỏ. Chỉ có kênh người thân đã chọn.</p>
      </header>
      <main class="wrap">
        <h2 class="center">Ai đang dùng máy này?</h2>
        <div class="stack">
          <button class="choice pri" onClick={() => navigate('/lien-ket')}>
            <span class="choice-ico" aria-hidden="true">👵🧒</span>
            <span><b>Ông bà, bé xem video</b><small>Nhập mã người quản lý gửi</small></span>
          </button>
          <button class="choice sec" disabled={busy} onClick={child}>
            <span class="choice-ico" aria-hidden="true">🔑</span>
            <span><b>{busy ? 'Đang đăng nhập…' : 'Người quản lý'}</b><small>Đăng nhập Google để chọn kênh, nối máy</small></span>
          </button>
        </div>
        {err && <p class="note" role="alert">{err}</p>}
        <InstallHint />
      </main>
    </div>
  );
}
