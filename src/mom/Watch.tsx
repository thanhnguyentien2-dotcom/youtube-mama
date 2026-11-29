import { useEffect, useState } from 'preact/hooks';
import type { VideoItem } from '../../shared/types.ts';
import { useApp, videoCache } from '../lib/ctx.ts';
import { goBack, navigate } from '../lib/router.ts';
import { relTime } from '../lib/time.ts';
import { Loading, riskSpeech, SpeakButton } from '../components.tsx';
import { toast } from '../lib/toast.ts';

export function MomWatch({ id }: { id: string }) {
  const { api } = useApp();
  const [v, setV] = useState<VideoItem | null | undefined>(videoCache.get(id));
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let alive = true;
    // Luôn hỏi máy chủ: chấm điểm mới nhất + ghi lịch sử xem
    api.watch(id).then((x) => { if (alive) { if (x) videoCache.set(id, x); setV(x); } })
      .catch(() => { if (alive && !videoCache.has(id)) setV(null); });
    return () => { alive = false; };
  }, [id]);

  const ask = async () => {
    setAsking(true);
    try { await api.ask(id); navigate('/da-gui'); } catch (e: any) { toast(e.message); } finally { setAsking(false); }
  };

  return (
    <div class="mom">
      <header class="top slim">
        <button class="back-top" onClick={() => goBack('/')}>← Quay lại</button>
      </header>
      <main class="wrap wt">
        {v === undefined ? <Loading /> : v === null ? (
          <div class="alert"><strong>Không mở được video này</strong>Video có thể đã bị xoá hoặc không cho xem trong app. Mẹ quay lại chọn video khác nhé.</div>
        ) : v.risk.level === 'HIDE' ? (
          <>
            <div class="alert"><strong>⚠ Video này đã bị ẩn để mẹ không phải xem</strong>
              <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <p>Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.</p>
            </div>
            <div class="acts"><SpeakButton text={riskSpeech(v)} /></div>
          </>
        ) : (
          <>
            <div class="player">
              {api.demo || v.id.startsWith('demo') ? (
                <div class="ph">Đây là video mẫu. Khi con cài YouTube API key, video thật sẽ phát ở đây.</div>
              ) : (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.id)}?playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&hl=vi`}
                  title={v.title}
                  allow="encrypted-media; picture-in-picture; fullscreen"
                  referrerpolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              )}
            </div>
            <h2 class="wtitle">{v.title}</h2>
            <p class="meta">{v.channelTitle} · {relTime(v.publishedAt)}</p>
            {v.risk.level === 'WARN' && (
              <div class="alert" role="alert">
                <strong>⚠ Mẹ cẩn thận với video này</strong>
                <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                <p class="must">Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.</p>
              </div>
            )}
            {v.risk.level === 'TRUSTED' && <div class="okbox">✓ Kênh này con đã chọn, mẹ xem yên tâm.</div>}
            <div class="acts">
              <button class="big pri" disabled={asking} onClick={ask}>{asking ? 'Đang gửi…' : '🙋 Hỏi con video này'}</button>
              <SpeakButton text={riskSpeech(v)} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
