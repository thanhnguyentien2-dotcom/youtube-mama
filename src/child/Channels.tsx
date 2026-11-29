import { useState } from 'preact/hooks';
import type { Family, TrustedChannel } from '../../shared/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { toast } from '../lib/toast.ts';
import { ChannelPicker } from './ChannelPicker.tsx';

export function Channels() {
  const { api } = useApp();
  const fam = useLive<Family>((cb) => api.onFamily(cb));
  const trusted = useLive<TrustedChannel[]>((cb) => api.onTrusted(cb));
  const cats = [...(fam?.categories ?? []), 'Khác'];
  const [cat, setCat] = useState('');

  return (
    <>
      <h2>Thêm kênh tin cậy</h2>
      <p class="muted">Video mới của các kênh này hiện ở trang chủ của mẹ, có dấu “✓ Con đã duyệt”.</p>
      <ChannelPicker>
        {(p, reset) => (
          <div class="ainline">
            <select value={cat || cats[0]} onChange={(e) => setCat((e.target as HTMLSelectElement).value)} aria-label="Chủ đề">
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button class="btn ok" onClick={async () => {
              try { await api.addTrusted(p.channel.id, cat || cats[0]); toast(`Đã thêm “${p.channel.title}”.`); reset(); } catch (e: any) { toast(e.message); }
            }}>Thêm vào danh sách tin cậy</button>
          </div>
        )}
      </ChannelPicker>

      <h2>Kênh đang tin cậy ({trusted?.length ?? 0})</h2>
      {trusted && !trusted.length && <div class="aempty">Chưa có kênh nào. Trang chủ của mẹ sẽ trống cho tới khi con thêm kênh.</div>}
      <ul class="alist">
        {trusted?.map((t) => (
          <li key={t.id}>
            {t.thumb ? <img class="avatar" src={t.thumb} alt="" /> : <span class="avatar ph">▶</span>}
            <div>
              <div class="t">{t.title}</div>
              <div class="muted">{t.handle}</div>
            </div>
            <select value={t.category} aria-label={`Chủ đề của ${t.title}`} onChange={(e) => api.setTrustedCategory(t.id, (e.target as HTMLSelectElement).value)}>
              {[...new Set([...cats, t.category])].map((c) => <option key={c}>{c}</option>)}
            </select>
            <button class="btn small" onClick={() => confirm(`Bỏ “${t.title}” khỏi danh sách tin cậy?`) && api.removeTrusted(t.id)}>Bỏ</button>
          </li>
        ))}
      </ul>
    </>
  );
}
