import { useEffect, useState } from 'preact/hooks';
import type { Risk, VideoItem } from '../shared/types.ts';
import { canSpeak, speak, stopSpeaking } from './lib/speak.ts';
import { relTime } from './lib/time.ts';
import { thumbOf } from './lib/thumb.ts';
import { navigate } from './lib/router.ts';
import { remember } from './lib/ctx.ts';
import { isIOS, isStandalone } from './lib/device.ts';
import { toast } from './lib/toast.ts';

export function SpeakButton({ text, class: cls = 'big sec' }: { text: string; class?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  if (!canSpeak()) return null;
  const click = () => {
    if (on) { stopSpeaking(); setOn(false); return; }
    if (speak(text, () => setOn(false))) setOn(true);
    else toast('Máy này chưa đọc được tiếng Việt.');
  };
  return <button class={cls} onClick={click} aria-pressed={on}>{on ? '■ Dừng đọc' : '🔊 Đọc cho mẹ nghe'}</button>;
}

export function RiskBadge({ risk }: { risk: Risk }) {
  if (risk.level === 'TRUSTED') return <span class="badge b-ok">✓ Con đã duyệt</span>;
  if (risk.level === 'WARN') return <span class="badge b-warn">⚠ Cẩn thận</span>;
  if (risk.level === 'HIDE') return <span class="badge b-hide">Đã ẩn</span>;
  return null;
}

export function VideoCard({ v }: { v: VideoItem }) {
  const open = () => { remember([v]); navigate('/xem/' + encodeURIComponent(v.id)); };
  return (
    <button class="card" onClick={open}>
      <div class="th">
        <img src={thumbOf(v)} alt="" loading="lazy" />
        <RiskBadge risk={v.risk} />
      </div>
      <h3>{v.title}</h3>
      <p class="meta">{v.channelTitle} · {relTime(v.publishedAt)}</p>
    </button>
  );
}

export function VideoList({ videos, empty }: { videos: VideoItem[]; empty: string }) {
  if (!videos.length) return <div class="empty">{empty}</div>;
  return <div class="grid">{videos.map((v) => <VideoCard key={v.id} v={v} />)}</div>;
}

export function SearchBox({ initial = '' }: { initial?: string }) {
  const [q, setQ] = useState(initial);
  useEffect(() => setQ(initial), [initial]);
  return (
    <form class="sf" role="search" onSubmit={(e) => {
      e.preventDefault();
      (document.activeElement as HTMLElement)?.blur();
      if (q.trim()) navigate('/tim?q=' + encodeURIComponent(q.trim()));
    }}>
      <input type="search" enterKeyHint="search" placeholder="Mẹ muốn xem gì?" aria-label="Mẹ muốn xem gì?"
        value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} autocomplete="off" />
      <button type="submit">Tìm</button>
    </form>
  );
}

export function Loading({ text = 'Đang tải…' }: { text?: string }) {
  return <div class="empty" aria-busy="true"><span class="spinner" /> {text}</div>;
}

/** Hướng dẫn thêm ra màn hình chính trên iPhone (Safari). */
export function InstallHint() {
  if (!isIOS() || isStandalone()) return null;
  return (
    <div class="note info">
      <strong>Cài ra màn hình chính iPhone:</strong> bấm nút Chia sẻ <span aria-hidden="true">⬆︎</span> ở dưới Safari,
      chọn <b>“Thêm vào MH chính”</b>, rồi mở app từ biểu tượng mới. Nên cài trước rồi mới nối máy với con.
    </div>
  );
}

export function riskSpeech(v: VideoItem): string {
  const r = v.risk;
  if (r.level === 'WARN' || r.level === 'HIDE') {
    return 'Mẹ cẩn thận với video này. ' + r.reasons.join('. ') + '. Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video. Nếu chưa chắc, mẹ bấm nút Hỏi con.';
  }
  if (r.level === 'TRUSTED') return 'Kênh này con đã chọn, mẹ xem yên tâm. Video: ' + v.title;
  return 'Video: ' + v.title + '. Kênh này con chưa duyệt. Nếu thấy lạ, mẹ bấm nút Hỏi con.';
}
