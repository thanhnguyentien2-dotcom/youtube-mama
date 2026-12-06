import { useState } from 'preact/hooks';
import { viewerOf, type HistoryEntry, type LinkedDevice } from '../../shared/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { clock } from '../lib/time.ts';
import { thumbOf } from '../lib/thumb.ts';
import { RiskBadge } from '../components.tsx';

export function History() {
  const { api } = useApp();
  const items = useLive<HistoryEntry[]>((cb) => api.onHistory(cb));
  const devices = useLive<LinkedDevice[]>((cb) => api.onDevices(cb));
  const byId = new Map((devices ?? []).map((d) => [d.id, d]));
  // Có nhiều máy thì ghi rõ máy nào xem
  const who = (h: HistoryEntry) => {
    if (!h.deviceId || (devices?.length ?? 0) < 2) return '';
    const d = byId.get(h.deviceId);
    return d ? `${viewerOf(d.profile).mode === 'kid' ? '🧒 ' : ''}${d.name} · ` : '';
  };
  const [onlyWarn, setOnlyWarn] = useState(false);
  if (!items) return <p class="muted" aria-busy="true"><span class="spinner" /> Đang tải…</p>;
  const list = onlyWarn ? items.filter((h) => h.video.risk.level === 'WARN') : items;
  const warnCount = items.filter((h) => h.video.risk.level === 'WARN').length;
  return (
    <>
      <div class="arow">
        <h2>Đã xem</h2>
        <label class="check"><input type="checkbox" checked={onlyWarn} onChange={(e) => setOnlyWarn((e.target as HTMLInputElement).checked)} /> Chỉ video bị cảnh báo ({warnCount})</label>
      </div>
      {!list.length && <div class="aempty">{onlyWarn ? 'Không có video nào bị cảnh báo.' : 'Chưa có video nào. Khi người xem mở video, video sẽ hiện ở đây kèm giờ xem.'}</div>}
      <ul class="alist">
        {list.map((h) => (
          <li key={h.id} class={h.video.risk.level === 'WARN' ? 'flag' : ''}>
            <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(h.video.id)}`} target="_blank" rel="noopener" class="lthumb">
              <img src={thumbOf(h.video)} alt="" />
            </a>
            <div>
              <div class="t">{h.video.title}</div>
              <div class="muted">{who(h)}{h.video.channelTitle} · <span class="nowrap">{clock(h.watchedAt)}</span> <RiskBadge risk={h.video.risk} /></div>
              {h.video.risk.level === 'WARN' && <ul class="reasons">{h.video.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
