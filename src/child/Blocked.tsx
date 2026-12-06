import { useState } from 'preact/hooks';
import { DEFAULT_KEYWORDS, type BlockedChannel, type Family, type TrustedChannel } from '../../shared/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { toast } from '../lib/toast.ts';
import { ChannelPicker } from './ChannelPicker.tsx';

export function Blocked() {
  const { api } = useApp();
  const blocked = useLive<BlockedChannel[]>((cb) => api.onBlocked(cb));
  const fam = useLive<Family>((cb) => api.onFamily(cb));
  const trusted = useLive<TrustedChannel[]>((cb) => api.onTrusted(cb));
  const [kw, setKw] = useState('');
  const keywords = fam?.keywords ?? [];
  const saveKw = (list: string[]) => api.updateFamily({ keywords: [...new Set(list.map((k) => k.trim().toLowerCase()).filter(Boolean))] });

  return (
    <>
      <h2>Kênh bị chặn ({blocked?.length ?? 0})</h2>
      <p class="muted">Video của kênh bị chặn sẽ bị ẩn hẳn trên mọi máy người xem. Khi con chặn, kênh cũng được báo vào danh sách chung: kênh bị từ 3 gia đình trở lên chặn sẽ bị ẩn với mọi nhà.</p>
      <ChannelPicker>
        {(p, reset) => (<>
          {trusted?.some((t) => t.id === p.channel.id) && <p class="aerr">Kênh này đang trong danh sách tin cậy. Chặn sẽ bỏ kênh khỏi trang chủ của mẹ.</p>}
          <button class="btn bad wide" onClick={async () => {
            try { await api.block(p.channel.id); toast(`Đã chặn “${p.channel.title}”.`); reset(); } catch (e: any) { toast(e.message); }
          }}>Chặn kênh này</button>
        </>)}
      </ChannelPicker>
      <ul class="alist">
        {blocked?.map((b) => (
          <li key={b.id}>
            {b.thumb ? <img class="avatar" src={b.thumb} alt="" /> : <span class="avatar ph" aria-hidden="true">⛔</span>}
            <div><div class="t">{b.title}</div><div class="muted">{b.handle}</div></div>
            <button class="btn small" aria-label={`Bỏ chặn ${b.title}`} onClick={() => confirm(`Bỏ chặn “${b.title}”?`) && api.unblock(b.id)}>Bỏ chặn</button>
          </li>
        ))}
      </ul>

      <h2>Cụm từ đáng ngờ ({keywords.length})</h2>
      <p class="muted">Mỗi cụm có trong tiêu đề hoặc mô tả video (tối đa 3 cụm) cộng 1 điểm nghi ngờ.</p>
      <div class="kwlist">
        {keywords.map((k) => (
          <span key={k} class="kw">{k}<button aria-label={`Xoá ${k}`} onClick={() => saveKw(keywords.filter((x) => x !== k))}>×</button></span>
        ))}
      </div>
      <form class="ainline" onSubmit={(e) => { e.preventDefault(); if (kw.trim()) { saveKw([...keywords, kw]); setKw(''); } }}>
        <input aria-label="Cụm từ đáng ngờ mới" placeholder="Thêm cụm từ, ví dụ: bí quyết trường thọ" value={kw} onInput={(e) => setKw((e.target as HTMLInputElement).value)} />
        <button class="btn pri">Thêm</button>
      </form>
      <button class="btn small" onClick={() => confirm('Khôi phục danh sách cụm từ mặc định?') && saveKw(DEFAULT_KEYWORDS)}>Khôi phục mặc định</button>
    </>
  );
}
