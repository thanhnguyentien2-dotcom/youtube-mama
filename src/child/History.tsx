import { useState } from 'preact/hooks';
import type { BlockedChannel, HistoryEntry, LinkedDevice, TrustedChannel } from '../../shared/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { replace, useRoute } from '../lib/router.ts';
import { thumbOf } from '../lib/thumb.ts';
import { toast } from '../lib/toast.ts';
import { RiskBadge } from '../components.tsx';
import { dayLabel, deviceIcon, hhmm, isWarn } from './viewers.ts';

const WARN = 'canh-bao';

export function History() {
  const { api } = useApp();
  const route = useRoute();
  const items = useLive<HistoryEntry[]>((cb) => api.onHistory(cb));
  const devices = useLive<LinkedDevice[]>((cb) => api.onDevices(cb));
  const trusted = useLive<TrustedChannel[]>((cb) => api.onTrusted(cb));
  const blocked = useLive<BlockedChannel[]>((cb) => api.onBlocked(cb));
  // Bộ lọc nằm trên địa chỉ (?loc=canh-bao hoặc ?loc=<mã máy>) để Tổng quan mở thẳng được
  const filter = route.query.get('loc') ?? '';
  const setFilter = (f: string) => replace('/con/lich-su' + (f ? '?loc=' + encodeURIComponent(f) : ''));
  if (!items) return <p class="muted" aria-busy="true"><span class="spinner" /> Đang tải…</p>;
  const byId = new Map((devices ?? []).map((d) => [d.id, d]));
  const many = (devices?.length ?? 0) > 1;
  const warnCount = items.filter(isWarn).length;
  const list = items.filter((h) => (filter === WARN ? isWarn(h) : filter ? h.deviceId === filter : true));
  const trustedIds = new Set((trusted ?? []).map((t) => t.id));
  const blockedIds = new Set((blocked ?? []).map((b) => b.id));

  // Gom theo ngày: Hôm nay, Hôm qua, ...
  const groups: { label: string; items: HistoryEntry[] }[] = [];
  for (const h of list) {
    const label = dayLabel(h.watchedAt);
    const g = groups[groups.length - 1];
    if (g?.label === label) g.items.push(h); else groups.push({ label, items: [h] });
  }
  const chips: [string, string, number][] = [
    ['', 'Tất cả', items.length],
    [WARN, '⚠ Bị cảnh báo', warnCount],
    ...(many ? (devices ?? []).map((d): [string, string, number] => [d.id, `${deviceIcon(d)} ${d.name}`, items.filter((h) => h.deviceId === d.id).length]) : []),
  ];
  return (
    <>
      <div class="achips" role="group" aria-label="Lọc lịch sử">
        {chips.map(([k, label, n]) => (
          <button key={k} class="achip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} <span>{n}</span></button>
        ))}
      </div>
      {!list.length && <div class="aempty">{filter === WARN ? 'Không có video nào bị cảnh báo. Tốt quá!' : filter ? 'Máy này chưa xem video nào.' : 'Chưa có video nào. Khi người xem mở video, video sẽ hiện ở đây kèm giờ xem.'}</div>}
      {groups.map((g) => (
        <section key={g.label} aria-label={g.label}>
          <h2 class="dayh">{g.label}</h2>
          <ul class="alist">
            {g.items.map((h) => {
              const d = h.deviceId ? byId.get(h.deviceId) : undefined;
              return (
                <li key={h.id} class={isWarn(h) ? 'flag' : ''}>
                  <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(h.video.id)}`} target="_blank" rel="noopener" class="lthumb" aria-label={`Mở trên YouTube: ${h.video.title}`}>
                    <img src={thumbOf(h.video)} alt="" />
                  </a>
                  <div>
                    <div class="t">{h.video.title}</div>
                    <div class="muted">
                      {many && d ? `${deviceIcon(d)} ${d.name} · ` : ''}{h.video.channelTitle} · <span class="nowrap">{hhmm(h.watchedAt)}</span> <RiskBadge risk={h.video.risk} />
                    </div>
                    {isWarn(h) && (
                      <WarnDetail h={h} trusted={trustedIds.has(h.video.channelId)} blocked={blockedIds.has(h.video.channelId)} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Video bị cảnh báo: vì sao hệ thống cảnh báo, và chặn kênh ngay tại đây. */
function WarnDetail({ h, trusted, blocked }: { h: HistoryEntry; trusted: boolean; blocked: boolean }) {
  const { api } = useApp();
  const [busy, setBusy] = useState(false);
  const v = h.video;
  const block = async () => {
    if (!confirm(`Chặn kênh “${v.channelTitle}”?\n\nMọi video của kênh này sẽ bị ẩn trên tất cả máy người xem. Bỏ chặn được ở mục Chặn.`)) return;
    setBusy(true);
    try { await api.block(v.channelId); toast(`Đã chặn “${v.channelTitle}”.`); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <div class="why">
      <p class="why-h">Vì sao bị cảnh báo</p>
      <ul class="reasons">{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      {blocked
        ? <p class="okline small">✓ Đã chặn kênh này</p>
        : !trusted && <button class="btn small bad" disabled={busy} onClick={block}>{busy ? 'Đang chặn…' : 'Chặn kênh này'}</button>}
    </div>
  );
}
