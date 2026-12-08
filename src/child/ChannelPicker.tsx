import { useState } from 'preact/hooks';
import type { ChannelPreview } from '../api/types.ts';
import { useApp } from '../lib/ctx.ts';
import { channelAge } from '../lib/time.ts';
import { thumbOf } from '../lib/thumb.ts';
import { RiskBadge } from '../components.tsx';

export interface Suggestion { group: string; names: string[] }

const DAY = 86_400_000;
const fmtSubs = (n: number) => n >= 1e6 ? `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} triệu` : n >= 1e3 ? `${Math.round(n / 1e3).toLocaleString('vi-VN')} nghìn` : String(n);

/** Ô dán @handle / link / tên kênh + gợi ý + xem trước kênh. */
export function ChannelPicker({ children, suggestions, suggestOpen }: {
  children: (p: ChannelPreview, reset: () => void) => preact.ComponentChildren;
  suggestions?: Suggestion[];
  /** Mở sẵn phần gợi ý (khi chưa có kênh nào). */
  suggestOpen?: boolean;
}) {
  const { api } = useApp();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [p, setP] = useState<ChannelPreview | null>(null);
  const run = async (q: string) => {
    if (!q.trim()) return;
    setBusy(true); setErr(''); setP(null);
    try { setP(await api.previewChannel(q.trim())); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const reset = () => { setP(null); setInput(''); };
  return (
    <div class="picker">
      <form class="ainline" onSubmit={(e) => { e.preventDefault(); run(input); }}>
        <input type="search" enterKeyHint="search" aria-label="Tìm kênh: @tenkenh, link hoặc tên kênh" placeholder="@tenkenh, link hoặc tên kênh" value={input} onInput={(e) => setInput((e.target as HTMLInputElement).value)} />
        <button class="btn pri" disabled={busy}>{busy ? 'Đang tìm…' : 'Tìm kênh'}</button>
      </form>
      {suggestions && !p && (
        <details class="sugg" open={suggestOpen || undefined}>
          <summary>Gợi ý kênh nên tìm</summary>
          <p class="muted">Bấm một tên để xem trước. App tìm theo tên nên con nhớ kiểm tra đúng kênh chính chủ (tên, số người đăng ký, video gần đây) rồi mới thêm.</p>
          {suggestions.map((g) => (
            <div key={g.group} class="sgroup">
              <div class="lbl">{g.group}</div>
              <div class="topics">
                {g.names.map((n) => <button key={n} type="button" class="topic" disabled={busy} onClick={() => { setInput(n); run(n); }}>{n}</button>)}
              </div>
            </div>
          ))}
        </details>
      )}
      {err && <p class="aerr" role="alert">{err}</p>}
      {p && <Preview p={p}>{children(p, reset)}</Preview>}
    </div>
  );
}

function Preview({ p, children }: { p: ChannelPreview; children: preact.ComponentChildren }) {
  const ch = p.channel;
  const young = ch.publishedAt && Date.now() - Date.parse(ch.publishedAt) < 180 * DAY;
  const flagged = p.videos.filter((v) => v.risk.level === 'WARN' || v.risk.level === 'HIDE');
  const reasons = [...new Set(flagged.flatMap((v) => v.risk.reasons).filter((r) => !r.startsWith('Nhận xét')))].slice(0, 4);
  return (
    <div class="preview">
      <div class="pch">
        {ch.thumb && <img class="avatar" src={ch.thumb} alt="" />}
        <div>
          <strong>{ch.title}</strong>
          <div class="muted">
            {[ch.handle, ch.subscriberCount != null ? `${fmtSubs(ch.subscriberCount)} người đăng ký` : '', channelAge(ch.publishedAt),
              ch.videoCount != null ? `${ch.videoCount.toLocaleString('vi-VN')} video` : ''].filter(Boolean).join(' · ')}
          </div>
        </div>
      </div>
      {(young || flagged.length > 0) ? (
        <div class="vet bad">
          <strong>⚠ Con cân nhắc trước khi thêm</strong>
          <ul>
            {young && <li>Kênh mới lập chưa tới 6 tháng.</li>}
            {flagged.length > 0 && <li>{flagged.length}/{p.videos.length} video gần đây có dấu hiệu đáng ngờ.</li>}
            {reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      ) : p.videos.length > 0 && (
        <div class="vet ok">Chưa thấy dấu hiệu đáng ngờ trong {p.videos.length} video gần đây. Con vẫn nên xem thử vài video.</div>
      )}
      <div class="pvids">
        {p.videos.map((v) => (
          <a key={v.id} class="pv" href={`https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`} target="_blank" rel="noopener">
            <div class="th sm"><img src={thumbOf(v)} alt="" /><RiskBadge risk={v.risk} /></div>
            <span>{v.title}</span>
          </a>
        ))}
        {!p.videos.length && <p class="muted">Kênh chưa có video công khai.</p>}
      </div>
      {children}
    </div>
  );
}
