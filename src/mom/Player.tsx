import { useEffect, useRef, useState } from 'preact/hooks';
import 'plyr/dist/plyr.css';
import { isIOS } from '../lib/device.ts';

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
 */
type Phase = 'loading' | 'playing' | 'muted' | 'tap';

export function Player({ id, title, thumb, onEnded }: { id: string; title: string; thumb?: string; onEnded?: () => void }) {
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const host = useRef<HTMLDivElement>(null);
  const plyrRef = useRef<any>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  /** Dùng khung phát gốc của YouTube: khi không tải được Plyr, hoặc iPhone không cho bật tiếng từ ngoài khung */
  const [native, setNative] = useState<null | { start: number; tapHint: boolean }>(null);

  useEffect(() => {
    let plyr: any;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let alive = true;
    setNative(null); setPhase('loading');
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
        youtube: { noCookie: true, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, hl: 'vi', cc_lang_pref: 'vi' },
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
      plyr.on('ended', () => alive && ended.current?.());
      plyr.on('error', () => alive && setNative({ start: 0, tapHint: false }));
      // Mạng chặn script YouTube: sau 12 giây chưa sẵn sàng thì dùng khung phát thường
      timers.push(setTimeout(() => { if (alive && !ready) setNative({ start: 0, tapHint: false }); }, 12_000));
    }).catch(() => alive && setNative({ start: 0, tapHint: false }));
    return () => { alive = false; timers.forEach(clearTimeout); plyrRef.current = null; try { plyr?.destroy(); } catch { /* */ } };
  }, [id]);

  // Chạm vào video: bật tiếng và phát
  const playWithSound = () => {
    const p = plyrRef.current;
    if (!p) return;
    p.muted = false;
    p.volume = 1;
    try { p.play(); } catch { /* */ }
    setPhase('playing');
    // iPhone không cho bật tiếng từ ngoài khung YouTube (video bị dừng hoặc vẫn tắt tiếng):
    // chuyển sang khung phát gốc của YouTube, đúng chỗ đang xem; chạm nút ▶ của YouTube là có tiếng
    setTimeout(() => {
      if (plyrRef.current !== p) return;
      const state = p.embed?.getPlayerState?.();
      if (![1, 3].includes(state) || p.embed?.isMuted?.()) {
        setNative({ start: Math.floor(p.currentTime || 0), tapHint: true });
      }
    }, 1200);
  };

  if (native) {
    const q = `autoplay=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&hl=vi${native.start ? `&start=${native.start}` : ''}`;
    return (
      <>
        <div class="player">
          <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${q}`}
            title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowFullScreen />
        </div>
        {native.tapHint && <p class="player-hint">Chạm vào nút ▶ trên video để xem có tiếng.</p>}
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
      {phase === 'tap' && <button class="player-tap" onClick={playWithSound}><span class="big" aria-hidden="true">▶</span> Chạm để xem</button>}
    </div>
  );
}
