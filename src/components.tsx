import { useEffect, useRef, useState } from 'preact/hooks';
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
import { loadingCount, reducedMotion, useReveal } from './lib/motion.ts';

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
    <button class="card" data-vid={v.id} onPointerDown={warmPlayer} onClick={open}>
      <div class="th">
        <img src={thumbOf(v)} alt="" loading="lazy" ref={markIfLoaded} onLoad={(e) => shown(e.currentTarget)}
          onError={(e) => { const i = e.currentTarget; const ph = placeholderThumb(v.channelTitle || v.id); if (i.src !== ph) i.src = ph; else shown(i); }} />
        {v.risk.level !== 'TRUSTED' && <RiskBadge risk={v.risk} />}
      </div>
      <h3>{v.title}</h3>
      <ChannelLine v={v} />
    </button>
  );
}

/** Ảnh đã có sẵn trong bộ nhớ (quay lại trang, cuộn lại): hiện ngay, không chờ hiệu ứng */
const shown = (i: HTMLImageElement) => i.parentElement?.classList.add('loaded');
const markIfLoaded = (i: HTMLImageElement | null) => { if (i && i.complete && i.naturalWidth) shown(i); };

/** Lưới video: thẻ hiện dần lần lượt khi cuộn tới */
export function VideoGrid({ videos }: { videos: VideoItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useReveal(ref, [videos.map((v) => v.id).join(',')]);
  return <div class="grid" ref={ref}>{videos.map((v) => <VideoCard key={v.id} v={v} />)}</div>;
}

export function VideoList({ videos, empty }: { videos: VideoItem[]; empty: string }) {
  if (!videos.length) return <div class="empty">{empty}</div>;
  return <VideoGrid videos={videos} />;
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

/** Khung giữ chỗ trang xem video: khung video + tên video, trong lúc chờ máy chủ */
export function WatchSkeleton() {
  return (
    <div class="skel" aria-busy="true" aria-label="Đang mở video">
      <div class="player sk-player" />
      <div class="sk-line wide" /><div class="sk-line short" />
    </div>
  );
}

/** Thanh đỏ mảnh chạy trên cùng màn hình khi đang mở video / tìm / mở kênh (như YouTube) */
export function TopProgress() {
  const n = loadingCount.use();
  const [state, setState] = useState<'' | 'run' | 'done'>('');
  useEffect(() => {
    if (n > 0) { setState('run'); return; }
    if (state !== 'run') return;
    setState('done');
    const t = setTimeout(() => setState(''), 450);
    return () => clearTimeout(t);
  }, [n > 0]);
  return <div class={'topbar ' + state} aria-hidden="true"><span /></div>;
}

/**
 * Kéo xuống ở đầu trang để tải video mới (như app YouTube trên điện thoại).
 * Kéo đủ xa rồi thả tay: vòng tròn quay trong lúc tải, xong thì thu lên.
 */
export function PullToRefresh({ onRefresh, label = 'Kéo xuống để tải video mới' }: { onRefresh: () => Promise<unknown>; label?: string }) {
  const ind = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ind.current;
    if (!el) return;
    const MAX = 110, TRIGGER = 70;
    let y0 = -1, x0 = 0, dist = 0, pulling = false, busy = false;
    const draw = (d: number, anim: boolean) => {
      el.style.transition = anim && !reducedMotion() ? 'transform .25s cubic-bezier(.2,.8,.2,1), opacity .25s' : 'none';
      el.style.transform = `translate(-50%, ${d - 60}px) rotate(${d * 3}deg)`;
      el.style.opacity = String(Math.min(1, d / TRIGGER));
      el.classList.toggle('ready', d >= TRIGGER);
    };
    const start = (e: TouchEvent) => {
      if (busy || e.touches.length !== 1 || window.scrollY > 0) { y0 = -1; return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dist = 0; pulling = false;
    };
    const move = (e: TouchEvent) => {
      if (y0 < 0) return;
      const dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
      // Vuốt ngang (thanh chủ đề) hoặc cuộn lên: để trình duyệt tự xử lý
      if (!pulling && (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0)) { if (Math.abs(dx) > 10 || dy < -10) y0 = -1; return; }
      pulling = true;
      if (e.cancelable) e.preventDefault();
      dist = Math.min(MAX, dy * 0.5);
      draw(dist, false);
    };
    const end = () => {
      if (y0 < 0 || !pulling) { y0 = -1; return; }
      y0 = -1; pulling = false;
      if (dist < TRIGGER) { draw(0, true); return; }
      busy = true; draw(TRIGGER, true); el.classList.add('spinning');
      if (navigator.vibrate) navigator.vibrate(10);
      onRefresh().catch(() => {}).finally(() => { busy = false; el.classList.remove('spinning'); draw(0, true); });
    };
    addEventListener('touchstart', start, { passive: true });
    addEventListener('touchmove', move, { passive: false });
    addEventListener('touchend', end);
    addEventListener('touchcancel', end);
    return () => {
      removeEventListener('touchstart', start); removeEventListener('touchmove', move);
      removeEventListener('touchend', end); removeEventListener('touchcancel', end);
    };
  }, []);
  return <div class="ptr" ref={ind} aria-hidden="true" title={label}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" /></svg></div>;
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
