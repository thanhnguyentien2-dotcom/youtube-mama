import { useEffect, useRef, useState } from 'preact/hooks';
import 'plyr/dist/plyr.css';

// Trình phát YouTube dùng thư viện Plyr: nút to, tua 10 giây, phóng to toàn màn hình chạy được cả trên iPhone.
const I18N = {
  play: 'Phát', pause: 'Dừng', rewind: 'Lùi {seektime} giây', fastForward: 'Tới {seektime} giây', seek: 'Tua',
  seekLabel: '{currentTime} / {duration}', played: 'Đã xem', buffered: 'Đã tải', currentTime: 'Thời gian', duration: 'Độ dài',
  volume: 'Âm lượng', mute: 'Tắt tiếng', unmute: 'Bật tiếng', enterFullscreen: 'Phóng to', exitFullscreen: 'Thu nhỏ',
  settings: 'Cài đặt', speed: 'Tốc độ', normal: 'Bình thường', quality: 'Chất lượng', loop: 'Lặp lại',
};

export function Player({ id, title, onEnded }: { id: string; title: string; onEnded?: () => void }) {
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  /** Máy không cho tự phát có tiếng: đang phát không tiếng, hiện nút to "Bật tiếng" */
  const [muted, setMuted] = useState(false);
  /** Máy không cho tự phát chút nào: hiện nút to "Bấm để xem" */
  const [blocked, setBlocked] = useState(false);
  const plyrRef = useRef<any>(null);

  useEffect(() => {
    let plyr: any;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let alive = true;
    setFailed(false); setMuted(false); setBlocked(false);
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
      plyr.on('playing', () => { started = true; if (alive) setBlocked(false); });
      // YouTube đang phát (kể cả khi sự kiện "playing" đến trước lúc Plyr sẵn sàng)
      const isPlaying = () => started || [1, 3].includes(plyr.embed?.getPlayerState?.());
      plyr.on('ready', () => {
        ready = true;
        try { plyr.play(); } catch { /* */ }
        // Trình duyệt (nhất là iPhone) chặn tự phát có tiếng: thử phát không tiếng
        timers.push(setTimeout(() => {
          if (!alive || isPlaying()) return;
          plyr.muted = true;
          try { plyr.play(); } catch { /* */ }
          setMuted(true);
          // Vẫn không phát được: hiện nút to "Bấm để xem"
          timers.push(setTimeout(() => { if (alive && !isPlaying()) { setMuted(false); setBlocked(true); } }, 2500));
        }, 3500)); // chờ lâu hơn chút cho 4G chậm
      });
      plyr.on('ended', () => alive && ended.current?.());
      plyr.on('error', () => alive && setFailed(true));
      // Mạng chặn script YouTube: sau 12 giây chưa sẵn sàng thì dùng khung phát thường
      timer = setTimeout(() => { if (alive && !ready) setFailed(true); }, 12_000);
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; clearTimeout(timer); timers.forEach(clearTimeout); plyrRef.current = null; try { plyr?.destroy(); } catch { /* */ } };
  }, [id]);

  // Người dùng bấm: bật tiếng và phát (cú bấm này luôn được trình duyệt cho phép)
  const playWithSound = () => {
    const p = plyrRef.current;
    if (!p) return;
    p.muted = false;
    p.volume = 1;
    try { p.play(); } catch { /* */ }
    setMuted(false); setBlocked(false);
  };

  if (failed) {
    // Không tải được trình phát: dùng khung phát thường của YouTube
    return (
      <div class="player">
        <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&hl=vi`}
          title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowFullScreen />
      </div>
    );
  }
  return (
    <div class="player-wrap">
      <div class="player plyr-box" ref={host} aria-label={title} />
      {muted && <button class="player-tap sound" onClick={playWithSound}>🔊 Bấm để bật tiếng</button>}
      {blocked && <button class="player-tap" onClick={playWithSound}><span aria-hidden="true">▶</span> Bấm để xem</button>}
    </div>
  );
}
