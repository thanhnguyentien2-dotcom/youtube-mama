import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import 'plyr/dist/plyr.css';
import { isIOS } from '../lib/device.ts';
import { clearSpot, saveSpot } from '../lib/resume.ts';
import type { VideoItem } from '../../shared/types.ts';
import { thumbOf } from '../lib/thumb.ts';
import { navigate } from '../lib/router.ts';
import { remember } from '../lib/ctx.ts';

/** Chỉ khi chụp ảnh kiểm thử: không tải YouTube, có window.__ytmEnd() để giả lập "hết video" */
const TEST_PLAYER = import.meta.env.VITE_TEST_PLAYER === '1';

// Trình phát YouTube dùng thư viện Plyr: nút to, tua 10 giây, phóng to toàn màn hình chạy được cả trên iPhone.
const I18N = {
  play: 'Phát', pause: 'Dừng', rewind: 'Lùi {seektime} giây', fastForward: 'Tới {seektime} giây', seek: 'Tua',
  seekLabel: '{currentTime} / {duration}', played: 'Đã xem', buffered: 'Đã tải', currentTime: 'Thời gian', duration: 'Độ dài',
  volume: 'Âm lượng', mute: 'Tắt tiếng', unmute: 'Bật tiếng', enterFullscreen: 'Phóng to', exitFullscreen: 'Thu nhỏ',
  settings: 'Cài đặt', speed: 'Tốc độ', normal: 'Bình thường', quality: 'Chất lượng', loop: 'Lặp lại',
};

/**
 * loading: đang tải (hiện ảnh video, không để màn đen)
 * playing: đang phát có tiếng
 * muted:   máy chỉ cho tự phát không tiếng: chạm vào bất kỳ đâu trên video để có tiếng
 * tap:     máy không cho tự phát: chạm vào video để xem
 * back:    mẹ vừa quay lại app, iPhone đã dừng video lúc mẹ ra ngoài: chạm để xem tiếp
 */
type Phase = 'loading' | 'playing' | 'muted' | 'tap' | 'back';

/** start: phát từ giây này (xem tiếp chỗ đang xem dở) */
export function Player({ id, title, thumb, start = 0, kid = false, next = [], onEnded, children }: { id: string; title: string; thumb?: string; start?: number; kid?: boolean; next?: VideoItem[]; onEnded?: () => void; children?: ComponentChildren }) {
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const info = useRef({ title, thumb, start });
  info.current = { title, thumb, start };
  const host = useRef<HTMLDivElement>(null);
  const plyrRef = useRef<any>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  /** Không tải được Plyr: dùng khung phát gốc của YouTube */
  const [native, setNative] = useState(false);
  /** Trạng thái cho bảng nút to bên dưới: đang phát / tắt tiếng / âm lượng */
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(isIOS());
  const [vol, setVol] = useState(1);
  /** Xem hết video: hiện thẻ "Xem tiếp / Xem lại" phủ lên khung phát */
  const [done, setDone] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const showCard = done && next.length > 0;

  useEffect(() => {
    let plyr: any;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const offs: (() => void)[] = [];
    let alive = true;
    setNative(false); setPhase('loading'); setPaused(true); setMuted(isIOS()); setDone(false);
    if (TEST_PLAYER) {
      // Trình phát giả cho ảnh kiểm thử
      setPhase('playing'); setPaused(false);
      if (host.current) { host.current.style.aspectRatio = '16 / 9'; host.current.style.background = `#222 url("${info.current.thumb ?? ''}") center / cover`; }
      (window as any).__ytmEnd = () => { setPaused(true); setDone(true); ended.current?.(); };
      return () => { delete (window as any).__ytmEnd; };
    }
    // iPhone chỉ cho tự phát khi tắt tiếng: phát không tiếng ngay, khỏi chờ thử có tiếng
    const startMuted = isIOS();
    import('plyr').then(({ default: Plyr }) => {
      if (!alive || !host.current) return;
      host.current.innerHTML = '';
      const el = document.createElement('div');
      el.setAttribute('data-plyr-provider', 'youtube');
      el.setAttribute('data-plyr-embed-id', id);
      host.current.appendChild(el);
      plyr = new Plyr(el, {
        // Mở video là phát luôn, không cần bấm
        autoplay: true,
        muted: startMuted,
        // Nút phát, tua, tiếng nằm ở bảng nút to bên dưới video; trên video chỉ còn thanh thời gian và Phóng to
        controls: ['play-large', 'progress', 'current-time', 'duration', 'fullscreen'],
        // Hiện "đã xem / dài bao lâu" (0:15 / 12:34), không hiện thời gian còn lại có dấu trừ
        invertTime: false, displayDuration: true,
        seekTime: 10,
        i18n: I18N,
        hideControls: false,
        resetOnEnd: true,
        tooltips: { controls: false, seek: false },
        fullscreen: { enabled: true, fallback: true, iosNative: false },
        youtube: { noCookie: true, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, hl: 'vi', cc_lang_pref: 'vi', ...(info.current.start > 0 ? { start: Math.floor(info.current.start) } : {}) },
      });
      plyrRef.current = plyr;
      let ready = false;
      let started = false;
      // YouTube đang phát hoặc đang tải để phát
      const isPlaying = () => [1, 3].includes(plyr.embed?.getPlayerState?.());
      plyr.on('playing', () => {
        started = true;
        if (alive) setPhase(plyr.embed?.isMuted?.() ? 'muted' : 'playing');
      });
      plyr.on('ready', () => {
        ready = true;
        try { plyr.play(); } catch { /* */ }
        const check = (ms: number, fn: () => void) => timers.push(setTimeout(() => { if (alive) fn(); }, ms));
        check(1500, () => {
          if (started || isPlaying()) return;
          if (!plyr.muted) {
            // Máy chặn phát có tiếng: phát không tiếng, chạm vào video là có tiếng
            plyr.muted = true;
            try { plyr.play(); } catch { /* */ }
          }
          check(2500, () => { if (!started && !isPlaying()) setPhase('tap'); });
        });
      });
      plyr.on('play', () => { if (alive) { setPaused(false); setDone(false); } });
      plyr.on('pause', () => alive && setPaused(true));
      plyr.on('volumechange', () => { if (alive) { setMuted(!!plyr.muted); setVol(plyr.volume ?? 1); } });
      plyr.on('ended', () => {
        clearSpot(id);
        if (!alive) return;
        // Đang phóng to toàn màn hình thì thu nhỏ lại, để thẻ "Xem tiếp" không bị che
        try { if (plyr.fullscreen?.active) plyr.fullscreen.exit(); } catch { /* */ }
        setPaused(true); setDone(true); ended.current?.();
      });

      // Nhớ chỗ đang xem: iPhone dừng video khi mẹ thoát app hay khoá máy (YouTube không cho phát ngầm),
      // quay lại là xem tiếp đúng chỗ, kể cả khi máy đã tắt hẳn app.
      let lastPlaying = 0;
      let tick = 0;
      const save = (left: boolean) => {
        if (!started) return;
        const t = Number(plyr.currentTime) || 0;
        const duration = Number(plyr.duration) || 0;
        saveSpot({ id, t, duration, title: info.current.title, thumb: info.current.thumb, left });
      };
      const iv = setInterval(() => {
        if (!isPlaying()) return;
        lastPlaying = Date.now();
        if (++tick % 5 === 0) save(false);
      }, 1000);
      let playingWhenLeft = false;
      const onVis = () => {
        if (document.visibilityState === 'hidden') {
          // iPhone có thể dừng video ngay trước lúc này, nên tính cả "vừa phát cách đây vài giây"
          playingWhenLeft = isPlaying() || Date.now() - lastPlaying < 3000;
          save(true);
        } else if (playingWhenLeft && alive) {
          playingWhenLeft = false;
          setTimeout(() => { if (alive && !isPlaying()) setPhase('back'); }, 600);
        }
      };
      const onHide = () => save(true);
      document.addEventListener('visibilitychange', onVis);
      addEventListener('pagehide', onHide);
      offs.push(() => { clearInterval(iv); document.removeEventListener('visibilitychange', onVis); removeEventListener('pagehide', onHide); });
      plyr.on('error', () => alive && setNative(true));
      // Mạng chặn script YouTube: sau 12 giây chưa sẵn sàng thì dùng khung phát thường
      timers.push(setTimeout(() => { if (alive && !ready) setNative(true); }, 12_000));
    }).catch(() => alive && setNative(true));
    return () => {
      alive = false; timers.forEach(clearTimeout); offs.forEach((f) => f());
      // Mẹ tự đóng video (đang nhìn app): không cần nhớ chỗ xem dở nữa
      if (document.visibilityState === 'visible') clearSpot(id);
      plyrRef.current = null; try { plyr?.destroy(); } catch { /* */ } };
  }, [id]);

  // Thẻ hết video hiện ra: đưa tiêu điểm vào nút "Xem tiếp" đầu tiên
  useEffect(() => { if (showCard) cardRef.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }); }, [showCard]);
  const replay = () => {
    setDone(false);
    const x = plyrRef.current;
    if (!x) return;
    try { x.currentTime = 0; x.play(); } catch { /* */ }
  };
  const goNext = (v: VideoItem) => { remember([v]); navigate('/xem/' + encodeURIComponent(v.id)); };

  // Chạm vào video: bật tiếng và phát
  const playWithSound = () => {
    const p = plyrRef.current;
    if (!p) return;
    p.muted = false;
    p.volume = 1;
    try { p.play(); } catch { /* */ }
    setPhase('playing'); setMuted(false); setVol(1);
    // Bật tiếng mà video bị dừng (iPhone): hiện lại nút to "Chạm để xem", vẫn giữ nút điều khiển tiếng Việt
    setTimeout(() => {
      if (plyrRef.current !== p) return;
      if (![1, 3].includes(p.embed?.getPlayerState?.())) setPhase('tap');
    }, 1200);
  };

  // ===== Bảng nút to (dưới video, gần ngón cái) =====
  const p = () => plyrRef.current;
  const playPause = () => {
    const x = p();
    if (!x) return;
    // Đang chờ bấm để xem / đang phát không tiếng: bấm Phát là có tiếng luôn
    if (phase === 'tap' || (phase === 'muted' && paused)) { playWithSound(); return; }
    if (paused) { try { x.play(); } catch { /* */ } } else x.pause();
  };
  const seek = (s: number) => {
    const x = p();
    if (!x) return;
    if (s < 0) x.rewind(-s); else x.forward(s);
  };
  const toggleMute = () => {
    const x = p();
    if (!x) return;
    if (x.muted || phase === 'muted') playWithSound();
    else { x.muted = true; setMuted(true); }
  };
  const step = (d: number) => {
    const x = p();
    if (!x) return;
    if (d > 0 && (x.muted || phase === 'muted')) { playWithSound(); return; }
    const next = Math.round(Math.min(1, Math.max(0, (x.volume ?? 1) + d)) * 10) / 10;
    x.volume = next;
    x.muted = next === 0;
    setVol(next); setMuted(next === 0);
  };
  const soundOff = muted || phase === 'muted';
  const ios = isIOS();
  const bar = kid ? (
    // Máy của bé: một hàng 3 nút to, icon trước chữ sau (bé chưa đọc rành): lùi, phát / dừng, về nhà
    <div class="actbar ctl kidbar" role="group" aria-label="Nút điều khiển video">
      <div class="ctl-row">
        <button class="ctl-btn" onClick={() => seek(-10)} aria-label="Lùi 10 giây"><Ico d="M11 7 5 12l6 5zM19 7l-6 5 6 5z" /><span class="cap">Lùi</span></button>
        <button class="ctl-btn main" onClick={playPause} aria-pressed={!paused} aria-label={paused ? 'Phát' : 'Tạm dừng'}>
          {paused ? <Ico d="M8 5v14l11-7z" /> : <Ico d="M7 5h4v14H7zM13 5h4v14h-4z" />}
          <span class="cap">{paused ? 'Phát' : 'Dừng'}</span>
        </button>
        {children}
      </div>
    </div>
  ) : (
    <div class="actbar ctl" role="group" aria-label="Nút điều khiển video">
      <div class="ctl-row">
        <button class="ctl-btn" onClick={() => seek(-10)} aria-label="Lùi 10 giây"><Ico d="M11 7 5 12l6 5zM19 7l-6 5 6 5z" /><span>Lùi 10s</span></button>
        <button class="ctl-btn main" onClick={playPause} aria-pressed={!paused} aria-label={paused ? 'Phát video' : 'Tạm dừng'}>
          {paused ? <Ico d="M8 5v14l11-7z" /> : <Ico d="M7 5h4v14H7zM13 5h4v14h-4z" />}
          <span>{paused ? 'Phát' : 'Dừng'}</span>
        </button>
        <button class="ctl-btn" onClick={() => seek(10)} aria-label="Tới 10 giây"><Ico d="M13 7l6 5-6 5zM5 7l6 5-6 5z" /><span>Tới 10s</span></button>
      </div>
      <div class="ctl-row">
        {ios ? (
          // iPhone không cho trang web chỉnh to nhỏ: chỉ bật / tắt tiếng, to nhỏ dùng nút bên hông máy
          <button class="ctl-btn snd" onClick={toggleMute} aria-pressed={soundOff}>
            {soundOff ? <Ico d={SPK} s={MUTE} /> : <Ico d={SPK} s={WAVES} />}
            <span>{soundOff ? 'Bật tiếng' : 'Tắt tiếng'}</span>
          </button>
        ) : (
          <>
            <button class="ctl-btn snd" onClick={() => step(-0.2)} disabled={soundOff} aria-label="Nhỏ tiếng hơn"><Ico d={SPK} s="M15.5 9.5a4 4 0 0 1 0 5" /><span>Nhỏ</span></button>
            <button class="ctl-btn snd" onClick={() => step(0.2)} aria-label={soundOff ? 'Bật tiếng' : 'To tiếng hơn'}><Ico d={SPK} s={WAVES} /><span>{soundOff ? 'Bật tiếng' : 'To'}</span></button>
            <span class="sr" role="status">{soundOff ? 'Đã tắt tiếng' : `Âm lượng ${Math.round(vol * 100)}%`}</span>
          </>
        )}
        {children}
      </div>
    </div>
  );

  if (native) {
    const q = `autoplay=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&hl=vi`;
    return (
      <>
        <div class="player">
          <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${q}`}
            title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowFullScreen />
        </div>
        {/* Khung phát gốc của YouTube: không điều khiển được từ ngoài, chỉ giữ nút Đóng */}
        <div class="actbar">{children}</div>
      </>
    );
  }
  return (
    <>
    <div class="player-wrap">
      <div class="player plyr-box" ref={host} aria-label={title} />
      {phase === 'loading' && thumb && <div class="player-poster" style={{ backgroundImage: `url("${thumb}")` }} aria-hidden="true"><span class="spin" /></div>}
      {phase === 'muted' && (
        <button class="player-tap muted" onClick={playWithSound}>
          <span class="chip">🔇 Chạm vào video để bật tiếng</span>
        </button>
      )}
      {phase === 'back' && <button class="player-tap" onClick={playWithSound}><span class="big" aria-hidden="true">▶</span> Chạm để xem tiếp</button>}
      {phase === 'tap' && <button class="player-tap" onClick={playWithSound}><span class="big" aria-hidden="true">▶</span> Chạm để xem</button>}
      {showCard && (
        <div class={'endcard' + (kid ? ' kid' : '')} role="dialog" aria-label="Hết video" ref={cardRef}>
          {kid ? (
            <div class="end-pair">
              {next.slice(0, 2).map((v, i) => (
                <button key={v.id} class="end-thumb" data-first={i === 0 ? '' : undefined} aria-label={'Xem tiếp: ' + v.title} onClick={() => goNext(v)}>
                  <img src={thumbOf(v)} alt="" loading="lazy" /><span class="play" aria-hidden="true">▶</span>
                </button>
              ))}
            </div>
          ) : (
            <button class="end-next" data-first onClick={() => goNext(next[0])}>
              <img src={thumbOf(next[0])} alt="" loading="lazy" />
              <span class="txt"><b>▶ Xem tiếp</b><span class="t">{next[0].title}</span></span>
            </button>
          )}
          <button class="end-again" onClick={replay}>↻ Xem lại</button>
        </div>
      )}
    </div>
    {bar}
    </>
  );
}

const SPK = 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z';
const WAVES = 'M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10';
const MUTE = 'M16 9.5l5 5M21 9.5l-5 5';
/** Biểu tượng nét đơn giản, rõ trên nền sáng và tối */
const Ico = ({ d, s }: { d: string; s?: string }) => (
  <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path class="f" d={d} />{s && <path class="s" d={s} />}</svg>
);
