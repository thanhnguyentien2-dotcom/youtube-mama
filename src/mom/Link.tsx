import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp } from '../lib/ctx.ts';
import { navigate, replace } from '../lib/router.ts';
import { isIOS, isStandalone } from '../lib/device.ts';
import { InstallHint } from '../components.tsx';

/** Máy của mẹ: nhập mã 6 số hoặc quét mã QR mà con tạo. */
export function LinkScreen({ initialCode = '' }: { initialCode?: string }) {
  const { api, setSession } = useApp();
  const [code, setCode] = useState(initialCode.replace(/\D/g, '').slice(0, 6));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [scan, setScan] = useState(false);
  const safariOnly = isIOS() && !isStandalone();

  const submit = async (c = code) => {
    if (c.length !== 6) { setErr('Mã có 6 chữ số. Xem lại giúp nhé.'); return; }
    setBusy(true); setErr('');
    try {
      const s = await api.linkMom(c);
      setSession(s);
      replace('/');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  // Mở từ mã QR (đường link có sẵn mã) thì tự nối luôn, trừ khi đang ở Safari chưa cài app
  useEffect(() => { if (code.length === 6 && initialCode && !safariOnly) submit(code); }, []);

  return (
    <div class="mom">
      <header class="top">
        <button class="back-top" onClick={() => navigate('/')}>← Quay lại</button>
        <h1>Nối máy với người quản lý</h1>
        <p>Người quản lý (con cháu, bố mẹ) mở app, vào <b>Cài đặt → Nối máy người xem</b> để lấy mã.</p>
      </header>
      <main class="wrap">
        {safariOnly && <InstallHint />}
        {scan ? (
          <QrScanner onCode={(c) => { setScan(false); setCode(c); submit(c); }} onClose={() => setScan(false)} />
        ) : (
          <>
            <label class="codelabel" for="code">Nhập 6 số người quản lý gửi:</label>
            <input id="code" class="codeinput" inputMode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxLength={6}
              value={code} placeholder="••••••"
              onInput={(e) => { const v = (e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) submit(v); }} />
            {err && <p class="note" role="alert">{err}</p>}
            <div class="stack">
              <button class="big pri" disabled={busy} onClick={() => submit()}>{busy ? 'Đang nối…' : 'Nối máy'}</button>
              <button class="big sec" onClick={() => setScan(true)}>📷 Quét mã QR</button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function QrScanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stream: MediaStream | undefined;
    let raf = 0;
    let stopped = false;
    (async () => {
      try {
        const jsQR = (await import('jsqr')).default;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        const el = video.current!;
        el.srcObject = stream;
        el.setAttribute('playsinline', 'true');
        await el.play();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        const tick = () => {
          if (stopped) return;
          if (el.readyState >= 2 && el.videoWidth) {
            const w = 480, h = Math.round((el.videoHeight / el.videoWidth) * w);
            canvas.width = w; canvas.height = h;
            ctx.drawImage(el, 0, 0, w, h);
            const r = jsQR(ctx.getImageData(0, 0, w, h).data, w, h);
            const m = r?.data.match(/code=(\d{6})/) ?? r?.data.match(/^(\d{6})$/);
            if (m) { onCode(m[1]); return; }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setErr('Không mở được camera. Hãy cho phép dùng camera, hoặc nhập 6 số thay vì quét nhé.');
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div>
      <p class="codelabel">Đưa camera vào mã QR trên máy người quản lý.</p>
      <div class="scanner"><video ref={video} muted playsInline /></div>
      {err && <p class="note" role="alert">{err}</p>}
      <div class="stack"><button class="big sec" onClick={onClose}>Nhập 6 số thay vì quét</button></div>
    </div>
  );
}
