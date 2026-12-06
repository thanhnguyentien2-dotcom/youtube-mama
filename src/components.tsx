import { useEffect, useState } from 'preact/hooks';
import type { Risk, VideoItem } from '../shared/types.ts';
import { canSpeak, speak, stopSpeaking } from './lib/speak.ts';
import { relTime } from './lib/time.ts';
import { placeholderThumb, thumbOf } from './lib/thumb.ts';
import { navigate } from './lib/router.ts';
import { FEED_PAGE, feedCache, remember } from './lib/ctx.ts';
import { isIOS, isStandalone } from './lib/device.ts';
import { warmPlayer } from './lib/warmPlayer.ts';
import { toast } from './lib/toast.ts';
import { online } from './lib/net.ts';

export function SpeakButton({ text, class: cls = 'big sec', label = '🔊 Đọc cho mẹ nghe' }: { text: string; class?: string; label?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  if (!canSpeak()) return null;
  const click = () => {
    if (on) { stopSpeaking(); setOn(false); return; }
    if (speak(text, () => setOn(false))) setOn(true);
    else toast('Máy này chưa đọc được tiếng Việt.');
  };
  return <button class={cls} onClick={click} aria-pressed={on}>{on ? '■ Dừng đọc' : label}</button>;
}

/** Dấu tích xanh nhỏ "Con đã duyệt" (thay cho dòng chữ dài). */
export function ApprovedMark({ class: cls = '' }: { class?: string }) {
  return (
    <span class={'okmark ' + cls} role="img" aria-label="Con đã duyệt" title="Con đã duyệt">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg>
    </span>
  );
}

/** Chữ kèm dấu tích xanh, dấu tích không bị rớt một mình xuống dòng dưới. */
export function WithMark({ text, mark }: { text: string; mark: boolean }) {
  if (!mark) return <>{text}</>;
  const i = text.trimEnd().lastIndexOf(' ');
  return <>{text.slice(0, i + 1)}<span class="nowrap">{text.slice(i + 1).trimEnd()}{' '}<ApprovedMark /></span></>;
}

/** Nhãn trên ảnh video: chỉ hiện khi cần mẹ để ý. Kênh con đã duyệt dùng dấu tích xanh nhỏ. */
export function RiskBadge({ risk }: { risk: Risk }) {
  if (risk.level === 'TRUSTED') return <ApprovedMark class="on-thumb" />;
  if (risk.level === 'WARN') return <span class="badge b-warn">⚠ Cẩn thận</span>;
  if (risk.topic) return <span class="badge b-unapproved">⚠ Chưa duyệt</span>;
  if (risk.level === 'HIDE') return <span class="badge b-hide">Đã ẩn</span>;
  return null;
}

/** Tên kênh, kèm dấu tích xanh nếu con đã duyệt. */
export function ChannelLine({ v, time = true, link = false }: { v: VideoItem; time?: boolean; link?: boolean }) {
  return (
    <p class="meta">
      {link
        ? <a class="chname chlink" href={'#/kenh/' + encodeURIComponent(v.channelId)}
            onClick={(e) => { e.preventDefault(); navigate('/kenh/' + encodeURIComponent(v.channelId)); }}>{v.channelTitle} ›</a>
        : <span class="chname">{v.channelTitle}</span>}
      {v.risk.level === 'TRUSTED' && <ApprovedMark />}
      {time && <span class="when"> · {relTime(v.publishedAt)}</span>}
    </p>
  );
}

export function VideoCard({ v }: { v: VideoItem }) {
  const open = () => { remember([v]); navigate('/xem/' + encodeURIComponent(v.id)); };
  return (
    <button class="card" onPointerDown={warmPlayer} onClick={open}>
      <div class="th">
        <img src={thumbOf(v)} alt="" loading="lazy" onError={(e) => { const i = e.currentTarget; const ph = placeholderThumb(v.channelTitle || v.id); if (i.src !== ph) i.src = ph; }} />
        {v.risk.level !== 'TRUSTED' && <RiskBadge risk={v.risk} />}
      </div>
      <h3>{v.title}</h3>
      <ChannelLine v={v} />
    </button>
  );
}

export function VideoList({ videos, empty }: { videos: VideoItem[]; empty: string }) {
  if (!videos.length) return <div class="empty">{empty}</div>;
  return <div class="grid">{videos.map((v) => <VideoCard key={v.id} v={v} />)}</div>;
}

/**
 * Danh sách hiện từng phần: bấm "Xem thêm video" thì nối thêm video phía dưới, phần đã hiện giữ nguyên.
 * Số video đang hiện được nhớ lại, nên xem xong quay về vẫn thấy đủ như lúc nãy.
 */
export function PagedVideoList({ videos, empty }: { videos: VideoItem[]; empty: string }) {
  const [, rerender] = useState(0);
  const n = feedCache.shown;
  const more = () => { feedCache.shown = n + FEED_PAGE; rerender((x) => x + 1); };
  if (!videos.length) return <div class="empty">{empty}</div>;
  return (
    <>
      <VideoList videos={videos.slice(0, n)} empty={empty} />
      <div class="more">
        {videos.length > n
          ? <button class="big sec" onClick={more}>Xem thêm video ↓</button>
          : <p class="note">Đã hết video. Lần sau mở app sẽ có thứ tự mới.</p>}
      </div>
    </>
  );
}

export function SearchBox({ initial = '', onBack }: { initial?: string; onBack?: () => void }) {
  const [q, setQ] = useState(initial);
  useEffect(() => setQ(initial), [initial]);
  return (
    <form class="sf" role="search" onSubmit={(e) => {
      e.preventDefault();
      (document.activeElement as HTMLElement)?.blur();
      if (q.trim()) navigate('/tim?q=' + encodeURIComponent(q.trim()));
    }}>
      {onBack && <button type="button" class="sf-back" onClick={onBack} aria-label="Quay lại">←</button>}
      <input type="search" enterKeyHint="search" placeholder="Mẹ muốn xem gì?" aria-label="Mẹ muốn xem gì?"
        value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} autocomplete="off" />
      <button type="submit">Tìm</button>
    </form>
  );
}

/** Khung xám giữ chỗ trong lúc tải: mẹ thấy ngay chỗ video sẽ hiện, không phải nhìn màn hình trống. */
export function SkeletonList({ n = 3 }: { n?: number }) {
  return (
    <div class="grid" aria-busy="true" aria-label="Đang tải video">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} class="card skel" aria-hidden="true"><div class="th" /><div class="sk-line" /><div class="sk-line short" /></div>
      ))}
    </div>
  );
}

/** Báo lỗi dễ hiểu kèm nút Thử lại to. */
export function ErrorBox({ text, onRetry, onHome }: { text: string; onRetry?: () => void; onHome?: () => void }) {
  return (
    <div class="errbox" role="alert">
      <p>{text}</p>
      <div class="acts">
        {onRetry && <button class="big pri" onClick={onRetry}>↻ Thử lại</button>}
        {onHome && <button class="big sec" onClick={onHome}>Về trang chủ</button>}
      </div>
    </div>
  );
}

/** Băng vàng báo mất mạng (máy của ông bà, bé). */
export function OfflineBar() {
  const on = online.use();
  if (on) return null;
  return <div class="offline" role="status"><span aria-hidden="true">📶</span> Máy đang mất mạng. Có mạng lại app sẽ tự tải.</div>;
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
      chọn <b>“Thêm vào MH chính”</b>, rồi mở app từ biểu tượng mới. Nên cài trước rồi mới nối máy.
    </div>
  );
}

export function riskSpeech(v: VideoItem): string {
  const r = v.risk;
  if (r.level === 'WARN' || r.level === 'HIDE') {
    return 'Mẹ cẩn thận với video này. ' + r.reasons.join('. ') + '. Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video. Nếu chưa chắc, mẹ hỏi lại con nhé.';
  }
  if (r.level === 'TRUSTED') return 'Kênh này con đã chọn, mẹ xem yên tâm. Video: ' + v.title;
  return 'Video: ' + v.title + '. Kênh này con chưa duyệt, mẹ xem cẩn thận nhé.';
}
