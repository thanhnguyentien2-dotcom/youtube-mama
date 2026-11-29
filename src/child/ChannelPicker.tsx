import { useState } from 'preact/hooks';
import type { ChannelPreview } from '../api/types.ts';
import { useApp } from '../lib/ctx.ts';
import { channelAge } from '../lib/time.ts';
import { thumbOf } from '../lib/thumb.ts';
import { RiskBadge } from '../components.tsx';

/** Ô dán @handle / link kênh + xem trước kênh. */
export function ChannelPicker({ children }: { children: (p: ChannelPreview, reset: () => void) => preact.ComponentChildren }) {
  const { api } = useApp();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [p, setP] = useState<ChannelPreview | null>(null);
  const find = async (e: Event) => {
    e.preventDefault();
    if (!input.trim()) return;
    setBusy(true); setErr(''); setP(null);
    try { setP(await api.previewChannel(input.trim())); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const reset = () => { setP(null); setInput(''); };
  return (
    <div class="picker">
      <form class="ainline" onSubmit={find}>
        <input placeholder="@tenkenh hoặc link kênh YouTube" value={input} onInput={(e) => setInput((e.target as HTMLInputElement).value)} />
        <button class="btn pri" disabled={busy}>{busy ? 'Đang tìm…' : 'Tìm kênh'}</button>
      </form>
      {err && <p class="aerr">{err}</p>}
      {p && (
        <div class="preview">
          <div class="pch">
            {p.channel.thumb && <img class="avatar" src={p.channel.thumb} alt="" />}
            <div>
              <strong>{p.channel.title}</strong>
              <div class="muted">{p.channel.handle} · {channelAge(p.channel.publishedAt)}{p.channel.videoCount != null ? ` · ${p.channel.videoCount.toLocaleString('vi-VN')} video` : ''}</div>
            </div>
          </div>
          <div class="pvids">
            {p.videos.map((v) => (
              <div key={v.id} class="pv">
                <div class="th sm"><img src={thumbOf(v)} alt="" /><RiskBadge risk={v.risk} /></div>
                <span>{v.title}</span>
              </div>
            ))}
            {!p.videos.length && <p class="muted">Kênh chưa có video công khai.</p>}
          </div>
          {children(p, reset)}
        </div>
      )}
    </div>
  );
}
