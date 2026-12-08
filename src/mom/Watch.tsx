import { useEffect, useState } from 'preact/hooks';
import type { VideoItem } from '../../shared/types.ts';
import { feedCache, feedRound, gotFeed, useApp, videoCache } from '../lib/ctx.ts';
import { goHome } from '../lib/router.ts';
import { ChannelLine, ErrorBox, Loading, riskSpeech, SpeakButton, VideoGrid, WatchSkeleton } from '../components.tsx';
import { track } from '../lib/motion.ts';
import { Player } from './Player.tsx';
import { isKid, momPrefs } from '../lib/momPrefs.ts';
import { startCounting, syncServer } from '../lib/screenTime.ts';
import { TimeLeft, TimeUp } from '../kid/Kid.tsx';
import { online, onReconnect } from '../lib/net.ts';
import { toast } from '../lib/toast.ts';
import { canSpeak, speak, stopSpeaking } from '../lib/speak.ts';
import { startFor } from '../lib/resume.ts';
import { who, Who, kin } from '../lib/who.ts';

/** Chỉ dùng khi chụp ảnh kiểm thử: bản dùng thử vẫn mở trình phát (với YouTube giả) */
const TEST_PLAYER = import.meta.env.VITE_TEST_PLAYER === '1';

export function MomWatch({ id }: { id: string }) {
  const { api, session } = useApp();
  const [v, setV] = useState<VideoItem | null | undefined>(videoCache.get(id));
  /** Máy chủ đã trả lời cho video này (chấm điểm mới nhất, đúng chế độ con đang bật) */
  const [fresh, setFresh] = useState(false);
  /** Không mở được vì mạng (khác với video bị xoá): cho mẹ bấm Thử lại */
  const [netErr, setNetErr] = useState(false);
  /** Máy mất mạng: video không phát được (YouTube không cho lưu video về máy) */
  const [offline, setOffline] = useState(false);
  const on = online.use();
  const [retry, setRetry] = useState(0);
  /** Máy chủ báo bé hết giờ xem hôm nay */
  const [timedUp, setTimedUp] = useState(false);
  const prefs = momPrefs.use();
  // Máy của bé: chỉ video bố mẹ chọn cho bé
  const kid = session.role === 'mom' && isKid(prefs);
  const trustedOnly = prefs.trustedOnly || kid;
  // Mở lại video đang xem dở (thoát app giữa chừng): phát tiếp từ chỗ đó
  const [start] = useState(() => startFor(id));

  useEffect(() => {
    let alive = true;
    setV(videoCache.get(id)); setFresh(false); setNetErr(false); setOffline(false); setTimedUp(false);
    // Luôn hỏi máy chủ: chấm điểm mới nhất + ghi lịch sử xem
    track(api.watch(id)).then((r) => {
      if (!alive) return;
      if (r.timeUp) {
        syncServer(r.kidUsedSec); setTimedUp(true);
        // Lấy lại cài đặt mới nhất: màn "Hết giờ" của cả app sẽ thay màn tạm này
        api.homeFeed(feedRound()).then((f) => { if (alive) gotFeed(f); }).catch(() => { /* mạng lỗi: giữ màn tạm */ });
        return;
      }
      const x = r.video;
      if (x) videoCache.set(id, x);
      setV(x); setFresh(true);
    })
      .catch(() => {
        if (!alive) return;
        const cached = videoCache.get(id);
        if (navigator.onLine === false) { setOffline(true); return; }
        // Không hỏi được máy chủ: chỉ cho xem tiếp video của kênh con đã duyệt
        // Máy của bé: không hỏi được máy chủ thì không mở
        if (!cached || kid || (trustedOnly && cached.risk.level !== 'TRUSTED')) { setV(null); setNetErr(true); }
        else setFresh(true); // mất mạng, chế độ thường: vẫn xem như trước
      });
    return () => { alive = false; };
  }, [id, trustedOnly, kid, retry]);
  // Có mạng lại khi đang báo lỗi mạng: tự mở lại
  useEffect(() => (netErr || offline ? onReconnect(() => setRetry((r) => r + 1)) : undefined), [netErr, offline]);
  // Bấm vào video lúc đang mất mạng (trước khi máy chủ kịp trả lời): báo ngay, khỏi chờ
  useEffect(() => { if (!on && !fresh) setOffline(true); }, [on, fresh]);
  // Hết video: có gợi ý thì thẻ "Xem tiếp" hiện ngay trên khung phát (Player); không có thì cuộn xuống phần "Xem tiếp"
  const onEnded = () => {
    if (next.length > 0) return;
    const el = document.querySelector('.next');
    if (el) { el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); toast('Hết video. Chọn video xem tiếp ở dưới nhé.'); }
  };
  // Video kênh chưa duyệt lấy từ bộ nhớ tạm: chờ máy chủ xác nhận rồi mới mở trình phát
  // Máy của bé: "đã duyệt" là cho cả nhà, chưa chắc cho bé, nên luôn chờ máy chủ xác nhận
  const canPlay = !!v && (fresh || (!kid && v.risk.level === 'TRUSTED'));
  const playing = kid && canPlay && v!.risk.level !== 'HIDE';
  // Bé đang xem: đếm giờ xem hôm nay
  useEffect(() => (playing ? startCounting((sec) => api.kidTick(sec)) : undefined), [playing]);

  // Gợi ý xem tiếp: video khác cùng chủ đề trong trang chủ (chỉ kênh con đã chọn)
  const next = v ? nextVideos(v) : [];
  // Nút to, luôn ở cuối màn hình: đóng video về trang chủ (app cũng tự lên bản mới lúc này nếu có)
  const closeBtn = kid
    ? <button class="ctl-btn home" onClick={goHome} aria-label="Về nhà"><span class="emo" aria-hidden="true">🏠</span><span class="cap">Về nhà</span></button>
    : <button class="big pri close" onClick={goHome}>✕ Đóng video</button>;

  if (timedUp) return <TimeUp />;
  return (
    <div class={kid ? "mom kid has-bar" : "mom has-bar"}>
      {!kid && <header class="top slim">
        <button class="back-top" onClick={goHome}>← Về trang chủ</button>
      </header>}
      <main class="wrap wt">
        {offline ? <OfflineWatch v={v && visibleOffline(v, kid, trustedOnly) ? v : null} kid={kid} /> : v === undefined ? <><WatchSkeleton />{kid && <div class="actbar ctl kidbar">{closeBtn}</div>}</> : v === null && netErr ? (
          <ErrorBox text="Mạng yếu nên chưa mở được video. Kiểm tra Wi-Fi hoặc 4G rồi bấm Thử lại nhé." onRetry={() => setRetry((r) => r + 1)} onHome={goHome} />
        ) : v === null ? (
          <>
            <div class="alert"><strong>Không mở được video này</strong>Video có thể đã bị xoá hoặc không cho xem trong app. {Who()} quay lại chọn video khác nhé.</div>
            <div class="actbar"><button class="big pri" onClick={goHome}>Về trang chủ</button></div>
          </>
        ) : v.risk.kid || (kid && v.risk.level === 'HIDE') ? (
          <>
            <div class="unapproved big-note"><span aria-hidden="true">🔒</span> Video này bố mẹ chưa chọn cho bé. Bé xem video khác ở trang chủ nhé.</div>
            <div class="actbar"><button class="big pri" onClick={goHome}>Về trang chủ</button></div>
          </>
        ) : v.risk.notApproved ? (
          <>
            <div class="unapproved big-note"><span aria-hidden="true">🔒</span> Kênh này {kin()} chưa duyệt nên {who()} chưa xem được. {Who()} xem video khác ở trang chủ nhé.</div>
            <div class="actbar"><button class="big pri" onClick={goHome}>Về trang chủ</button></div>
          </>
        ) : v.risk.level === 'HIDE' ? (
          <>
            <div class="alert"><strong>⚠ Video này đã bị ẩn để {who()} không phải xem</strong>
              <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <p>Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.</p>
            </div>
            <div class="actbar">
              <button class="big pri" onClick={goHome}>Trang chủ</button>
              <SpeakButton text={riskSpeech(v)} label="🔊 Nghe" />
            </div>
          </>
        ) : (
          <>
            {(api.demo || v.id.startsWith('demo')) && !TEST_PLAYER ? (
              <>
                <div class="player"><div class="ph">Đây là video mẫu. Khi con cài YouTube API key, video thật sẽ phát ở đây.</div></div>
                <div class={kid ? "actbar ctl kidbar" : "actbar"}>{closeBtn}</div>
              </>
            ) : canPlay ? (
              // Bảng nút to: lùi / phát / tới, tiếng, và nút Đóng video, luôn ở dưới cùng màn hình
              <Player id={v.id} title={v.title} thumb={v.thumb} start={start} kid={kid} next={next} onEnded={onEnded}>{closeBtn}</Player>
            ) : (
              <>
                <div class="player"><div class="ph"><Loading text="Đang kiểm tra video…" /></div></div>
                <div class={kid ? "actbar ctl kidbar" : "actbar"}>{closeBtn}</div>
              </>
            )}
            {kid && <TimeLeft />}
            {kid ? (
              <>
                <div class="wtitle-row"><h2 class="wtitle">{v.title}</h2><KidSay text={v.title} /></div>
                <div class="wmeta"><ChannelLine v={v} link /></div>
              </>
            ) : (
              <>
                <h2 class="wtitle">{v.title}</h2>
                <div class="wmeta">
                  <ChannelLine v={v} link />
                  <SpeakButton text={v.title} class="small sec say" label="🔊 Đọc tên" />
                </div>
              </>
            )}
            {v.risk.level === 'WARN' && (
              <div class="alert" role="alert">
                <strong>⚠ {Who()} cẩn thận với video này</strong>
                <ul>{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                <p class="must">Đừng bỏ thuốc, đừng mua hàng hay chuyển tiền theo video.</p>
                {!kid && <div class="acts"><SpeakButton text={riskSpeech(v)} label="🔊 Nghe lời dặn" /></div>}
              </div>
            )}
            {v.risk.level === 'NONE' && (v.risk.topic
              ? <div class="unapproved"><span aria-hidden="true">⚠</span> Kênh này {kin()} chưa duyệt. Video về {v.risk.topic.toLowerCase()} {who()} nên hỏi {kin()} trước khi tin theo.</div>
              : <p class="hint">Kênh này {kin()} chưa duyệt. Thấy lạ thì {who()} đừng tin theo nhé.</p>)}
            {next.length > 0 && (
              <section class="next">
                <h2>Xem tiếp</h2>
                <VideoGrid videos={next} />
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

/** Nút tròn 🔊 cho bé: bấm là máy đọc tên video */
function KidSay({ text }: { text: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  if (!canSpeak()) return null;
  const click = () => {
    if (on) { stopSpeaking(); setOn(false); return; }
    if (speak(text, () => setOn(false))) setOn(true);
    else toast('Máy này chưa đọc được tiếng Việt.');
  };
  return <button class="say-round" onClick={click} aria-pressed={on} aria-label="Đọc tên video"><span aria-hidden="true">{on ? '⏹' : '🔊'}</span></button>;
}

function nextVideos(v: VideoItem): VideoItem[] {
  const all = (feedCache.feed?.videos ?? []).filter((x) => x.id !== v.id);
  const cats = new Set(v.categories ?? []);
  const same = all.filter((x) => x.channelId === v.channelId || x.categories?.some((c) => cats.has(c)));
  return [...same, ...all.filter((x) => !same.includes(x))].slice(0, 6);
}

/** Đã lưu trên máy mà máy này được xem: chỉ hiện tên và ảnh video (không phát) lúc mất mạng */
function visibleOffline(v: VideoItem, kid: boolean, trustedOnly: boolean): boolean {
  if (v.risk.level === 'HIDE' || v.risk.notApproved || v.risk.kid) return false;
  return !trustedOnly && !kid ? true : v.risk.level === 'TRUSTED';
}

/** Mất mạng: nói rõ là xem video cần có mạng, có mạng lại thì tự mở */
function OfflineWatch({ v, kid }: { v: VideoItem | null; kid: boolean }) {
  const ask = kid ? 'Bé nhờ bố mẹ bật' : `${Who()} bật`;
  return (
    <>
      <div class="player offline-player">
        {v?.thumb && <img src={v.thumb} alt="" />}
        <div class="ph"><span aria-hidden="true">📶</span><b>Xem video cần có mạng</b>Máy đang mất mạng. {ask} Wi-Fi hoặc 4G, có mạng lại video sẽ tự mở.</div>
      </div>
      {v && <><h2 class="wtitle">{v.title}</h2><ChannelLine v={v} /></>}
      <div class="actbar"><button class="big pri" onClick={goHome}>← Về trang chủ chọn video khác</button></div>
    </>
  );
}
