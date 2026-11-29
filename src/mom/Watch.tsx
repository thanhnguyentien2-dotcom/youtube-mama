import { useEffect, useState } from 'preact/hooks';
import type { VideoItem } from '../../shared/types.ts';
import { feedCache, useApp, videoCache } from '../lib/ctx.ts';
import { goBack, navigate } from '../lib/router.ts';
import { ChannelLine, Loading, riskSpeech, SpeakButton, VideoCard } from '../components.tsx';
import { toast } from '../lib/toast.ts';

export function MomWatch({ id }: { id: string }) {
  const { api } = useApp();
  const [v, setV] = useState<VideoItem | null | undefined>(videoCache.get(id));
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let alive = true;
    setV(videoCache.get(id));
    // Luôn hỏi máy chủ: chấm điểm mới nhất + ghi lịch sử xem
    api.watch(id).then((x) => { if (alive) { if (x) videoCache.set(id, x); setV(x); } })
      .catch(() => { if (alive && !videoCache.has(id)) setV(null); });
    return () => { alive = false; };
  }, [id]);

  const ask = async () => {
    setAsking(true);
    try { await api.ask(id); navigate('/da-gui'); } catch (e: any) { toast(e.message); } finally { setAsking(false); }
  };

  // Gợi ý xem tiếp: video khác cùng chủ đề trong trang chủ (chỉ kênh con đã chọn)
  const next = v ? nextVideos(v) : [];

  return (
    <div class="mom has-bar">
      <header class="top slim">
        <button class="back-top" onClick={() => goBack('/')}>← Quay lại</button>
      </header>
      <main class="wrap wt">
        {v === undefined ? <Loading /> : v === null ? (
          <div class="alert"><strong>Không mở được video này</strong>Video có thể đã bị xoá hoặc không cho xem trong app. Mẹ quay lại chọn video khác nhé.</div>
        ) : v.risk.level === 'HIDE' ? (
          <>
            <div class={v.risk.topic ? 'note info big-note' : 'alert'}><strong>{v.risk.topic ? `Kênh này con chưa duyệt` : '⚠ Video này đã bị ẩn để mẹ không phải xem'}</strong>
              {!v.risk.topic && <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
              <p>{v.risk.topic ? 'Video về ' + v.risk.topic.toLowerCase() + ' mẹ chỉ xem từ kênh con đã chọn. Muốn xem, mẹ bấm “Hỏi con”.' : 'Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.'}</p>
            </div>
            {v.risk.topic ? (
              <div class="actbar">
                <button class="big pri" disabled={asking} onClick={ask}>{asking ? 'Đang gửi…' : '🙋 Hỏi con'}</button>
              </div>
            ) : <div class="actbar"><SpeakButton text={riskSpeech(v)} /></div>}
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
            <ChannelLine v={v} />
            {v.risk.level === 'WARN' && (
              <div class="alert" role="alert">
                <strong>⚠ Mẹ cẩn thận với video này</strong>
                <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                <p class="must">Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.</p>
              </div>
            )}
            {v.risk.level === 'NONE' && <p class="hint">Kênh này con chưa duyệt. Thấy lạ thì mẹ bấm “Hỏi con”.</p>}
            {next.length > 0 && (
              <section class="next">
                <h2>Xem tiếp</h2>
                <div class="grid">{next.map((x) => <VideoCard key={x.id} v={x} />)}</div>
              </section>
            )}
            <div class="actbar">
              <button class="big pri" disabled={asking} onClick={ask}>{asking ? 'Đang gửi…' : '🙋 Hỏi con'}</button>
              {v.risk.level === 'WARN' && <SpeakButton text={riskSpeech(v)} label="🔊 Nghe" />}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function nextVideos(v: VideoItem): VideoItem[] {
  const all = (feedCache.feed?.videos ?? []).filter((x) => x.id !== v.id);
  const cats = new Set(v.categories ?? []);
  const same = all.filter((x) => x.channelId === v.channelId || x.categories?.some((c) => cats.has(c)));
  return [...same, ...all.filter((x) => !same.includes(x))].slice(0, 6);
}
