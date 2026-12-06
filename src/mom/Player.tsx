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

  useEffect(() => {
    let plyr: any;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    setFailed(false);
    import('plyr').then(({ default: Plyr }) => {
      if (!alive || !host.current) return;
      host.current.innerHTML = '';
      const el = document.createElement('div');
      el.setAttribute('data-plyr-provider', 'youtube');
      el.setAttribute('data-plyr-embed-id', id);
      host.current.appendChild(el);
      plyr = new Plyr(el, {
        controls: ['play-large', 'rewind', 'play', 'fast-forward', 'progress', 'current-time', 'mute', 'fullscreen'],
        seekTime: 10,
        i18n: I18N,
        hideControls: false,
        resetOnEnd: true,
        tooltips: { controls: false, seek: false },
        fullscreen: { enabled: true, fallback: true, iosNative: false },
        youtube: { noCookie: true, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, hl: 'vi', cc_lang_pref: 'vi' },
      });
      let ready = false;
      plyr.on('ready', () => { ready = true; });
      plyr.on('ended', () => alive && ended.current?.());
      plyr.on('error', () => alive && setFailed(true));
      // Mạng chặn script YouTube: sau 12 giây chưa sẵn sàng thì dùng khung phát thường
      timer = setTimeout(() => { if (alive && !ready) setFailed(true); }, 12_000);
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; clearTimeout(timer); try { plyr?.destroy(); } catch { /* */ } };
  }, [id]);

  if (failed) {
    // Không tải được trình phát: dùng khung phát thường của YouTube
    return (
      <div class="player">
        <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&hl=vi`}
          title={title} allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowFullScreen />
      </div>
    );
  }
  return <div class="player plyr-box" ref={host} aria-label={title} />;
}
