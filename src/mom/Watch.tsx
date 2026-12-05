import { useEffect, useState } from 'preact/hooks';
import type { VideoItem } from '../../shared/types.ts';
import { feedCache, useApp, videoCache } from '../lib/ctx.ts';
import { goBack, navigate } from '../lib/router.ts';
import { ChannelLine, Loading, riskSpeech, SpeakButton, VideoCard } from '../components.tsx';
import { toast } from '../lib/toast.ts';
import { Player } from './Player.tsx';
import { isKid, momPrefs } from '../lib/momPrefs.ts';
import { startCounting } from '../lib/screenTime.ts';
import { TimeLeft } from '../kid/Kid.tsx';

export function MomWatch({ id }: { id: string }) {
  const { api, session } = useApp();
  const [v, setV] = useState<VideoItem | null | undefined>(videoCache.get(id));
  const [asking, setAsking] = useState(false);
  /** Máy chủ đã trả lời cho video này (chấm điểm mới nhất, đúng chế độ con đang bật) */
  const [fresh, setFresh] = useState(false);
  const prefs = momPrefs.use();
  // Máy của bé: chỉ video bố mẹ chọn cho bé, không có nút hỏi
  const kid = session.role === 'mom' && isKid(prefs);
  const trustedOnly = prefs.trustedOnly || kid;

  useEffect(() => {
    let alive = true;
    setV(videoCache.get(id)); setFresh(false);
    // Luôn hỏi máy chủ: chấm điểm mới nhất + ghi lịch sử xem
    api.watch(id).then((x) => { if (alive) { if (x) videoCache.set(id, x); setV(x); setFresh(true); } })
      .catch(() => {
        if (!alive) return;
        const cached = videoCache.get(id);
        // Không hỏi được máy chủ: chỉ cho xem tiếp video của kênh con đã duyệt
        // Máy của bé: không hỏi được máy chủ thì không mở
        if (!cached || kid || (trustedOnly && cached.risk.level !== 'TRUSTED')) setV(null);
        else setFresh(true); // mất mạng, chế độ thường: vẫn xem như trước
      });
    return () => { alive = false; };
  }, [id, trustedOnly, kid]); // con đổi chế độ khi mẹ đang mở video: kiểm tra lại
  // Video kênh chưa duyệt lấy từ bộ nhớ tạm: chờ máy chủ xác nhận rồi mới mở trình phát
  // Máy của bé: "đã duyệt" là cho cả nhà, chưa chắc cho bé, nên luôn chờ máy chủ xác nhận
  const canPlay = !!v && (fresh || (!kid && v.risk.level === 'TRUSTED'));
  const playing = kid && canPlay && v!.risk.level !== 'HIDE';
  // Bé đang xem: đếm giờ xem hôm nay
  useEffect(() => (playing ? startCounting() : undefined), [playing]);

  const ask = async () => {
    setAsking(true);
    try { await api.ask(id); navigate('/da-gui'); } catch (e: any) { toast(e.message); } finally { setAsking(false); }
  };

  // Gợi ý xem tiếp: video khác cùng chủ đề trong trang chủ (chỉ kênh con đã chọn)
  const next = v ? nextVideos(v) : [];

  return (
    <div class={kid ? "mom kid has-bar" : "mom has-bar"}>
      <header class="top slim">
        <button class="back-top" onClick={() => goBack('/')}>← Quay lại</button>
      </header>
      <main class="wrap wt">
        {v === undefined ? <Loading /> : v === null ? (
          <>
            <div class="alert"><strong>Không mở được video này</strong>Video có thể đã bị xoá hoặc không cho xem trong app. Mẹ quay lại chọn video khác nhé.</div>
            <div class="actbar"><button class="big pri" onClick={() => navigate('/')}>Về trang chủ</button></div>
          </>
        ) : v.risk.kid || (kid && v.risk.level === 'HIDE') ? (
          <>
            <div class="unapproved big-note"><span aria-hidden="true">🔒</span> Video này bố mẹ chưa chọn cho bé. Bé xem video khác ở trang chủ nhé.</div>
            <div class="actbar"><button class="big pri" onClick={() => navigate('/')}>Về trang chủ</button></div>
          </>
        ) : v.risk.notApproved ? (
          <>
            <div class="unapproved big-note"><span aria-hidden="true">🔒</span> Kênh này con chưa duyệt nên mẹ chưa xem được. Mẹ muốn xem thì bấm “Hỏi con”.</div>
            <div class="actbar">
              <button class="big pri" disabled={asking} onClick={ask}>{asking ? 'Đang gửi…' : '🙋 Hỏi con'}</button>
              <button class="big sec" onClick={() => navigate('/')}>Trang chủ</button>
            </div>
          </>
        ) : v.risk.level === 'HIDE' ? (
          <>
            <div class="alert"><strong>⚠ Video này đã bị ẩn để mẹ không phải xem</strong>
              <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <p>Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.</p>
            </div>
            <div class="actbar">
              <button class="big pri" onClick={() => navigate('/')}>Trang chủ</button>
              <SpeakButton text={riskSpeech(v)} label="🔊 Nghe" />
            </div>
          </>
        ) : (
          <>
            {api.demo || v.id.startsWith('demo') ? (
              <div class="player"><div class="ph">Đây là video mẫu. Khi con cài YouTube API key, video thật sẽ phát ở đây.</div></div>
            ) : canPlay ? <Player id={v.id} title={v.title} /> : <div class="player"><div class="ph"><Loading text="Đang kiểm tra video…" /></div></div>}
            {kid && <TimeLeft />}
            <h2 class="wtitle">{v.title}</h2>
            <ChannelLine v={v} link />
            {v.risk.level === 'WARN' && (
              <div class="alert" role="alert">
                <strong>⚠ Mẹ cẩn thận với video này</strong>
                <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                <p class="must">Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.</p>
              </div>
            )}
            {v.risk.level === 'NONE' && (v.risk.topic
              ? <div class="unapproved"><span aria-hidden="true">⚠</span> Kênh này con chưa duyệt. Video về {v.risk.topic.toLowerCase()} mẹ nên hỏi con trước khi tin theo.</div>
              : <p class="hint">Kênh này con chưa duyệt. Thấy lạ thì mẹ bấm “Hỏi con”.</p>)}
            {next.length > 0 && (
              <section class="next">
                <h2>Xem tiếp</h2>
                <div class="grid">{next.map((x) => <VideoCard key={x.id} v={x} />)}</div>
              </section>
            )}
            {!kid && <div class="actbar">
              <button class="big pri" disabled={asking} onClick={ask}>{asking ? 'Đang gửi…' : '🙋 Hỏi con'}</button>
              {v.risk.level === 'WARN' && <SpeakButton text={riskSpeech(v)} label="🔊 Nghe" />}
            </div>}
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
