import { useEffect, useRef, useState } from 'preact/hooks';
import 'plyr/dist/plyr.css';
import { isIOS } from '../lib/device.ts';
import { clearSpot, saveSpot } from '../lib/resume.ts';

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
export function Player({ id, title, thumb, start = 0, onEnded }: { id: string; title: string; thumb?: string; start?: number; onEnded?: () => void }) {
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const info = useRef({ title, thumb, start });
  info.current = { title, thumb, start };
  const host = useRef<HTMLDivElement>(null);
  const plyrRef = useRef<any>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  /** Không tải được Plyr: dùng khung phát gốc của YouTube */
  const [native, setNative] = useState(false);

  useEffect(() => {
    let plyr: any;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const offs: (() => void)[] = [];
    let alive = true;
    setNative(false); setPhase('loading');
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
        controls: ['play-large', 'rewind', 'play', 'fast-forward', 'progress', 'current-time', 'mute', 'fullscreen'],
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
      plyr.on('ended', () => { clearSpot(id); if (alive) ended.current?.(); });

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

  // Chạm vào video: bật tiếng và phát
  const playWithSound = () => {
    const p = plyrRef.current;
    if (!p) return;
    p.muted = false;
    p.volume = 1;
    try { p.play(); } catch { /* */ }
    setPhase('playing');
    // Bật tiếng mà video bị dừng (iPhone): hiện lại nút to "Chạm để xem", vẫn giữ nút điều khiển tiếng Việt
    setTimeout(() => {
      if (plyrRef.current !== p) return;
      if (![1, 3].includes(p.embed?.getPlayerState?.())) setPhase('tap');
    }, 1200);
  };

  if (native) {
    const q = `autoplay=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&hl=vi`;
    return (
      <>
        <div class="player">
          <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${q}`}
            title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowFullScreen />
        </div>
      </>
    );
  }
  return (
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
    </div>
  );
}
