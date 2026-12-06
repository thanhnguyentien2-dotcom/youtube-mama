import { useState } from 'preact/hooks';
import { KIDS_CATEGORY, viewerOf, type Family, type HistoryEntry, type LinkedDevice, type Question, type TrustedChannel } from '../../shared/types.ts';
import { navigate } from '../lib/router.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { clock, relTime } from '../lib/time.ts';
import { thumbOf } from '../lib/thumb.ts';
import { ApprovedMark, RiskBadge } from '../components.tsx';
import { toast } from '../lib/toast.ts';

export function Dashboard({ questions }: { questions?: Question[] }) {
  const { api } = useApp();
  const trusted = useLive<TrustedChannel[]>((cb) => api.onTrusted(cb));
  const fam = useLive<Family>((cb) => api.onFamily(cb));
  const devices = useLive<LinkedDevice[]>((cb) => api.onDevices(cb));
  const history = useLive<HistoryEntry[]>((cb) => api.onHistory(cb));
  // Chờ đủ danh sách kênh và cài đặt, để không lỡ hiện nút "An toàn" sai khi mẹ chỉ xem kênh đã duyệt
  if (!questions || !trusted || !fam) return <Loading />;
  const trustedIds = new Set((trusted ?? []).map((t) => t.id));
  const trustedOnly = fam?.settings?.trustedOnly === true;
  const pending = questions.filter((q) => q.status === 'pending');
  const done = questions.filter((q) => q.status !== 'pending').slice(0, 15);
  return (
    <>
      <Setup trusted={trusted} devices={devices} />
      <Today history={history} />
      {pending.length > 0 && (
        <>
          <h2>Câu hỏi chờ trả lời ({pending.length})</h2>
          {pending.map((q) => <QuestionCard key={q.id} q={q} approved={trustedIds.has(q.video.channelId)} trustedOnly={trustedOnly} />)}
        </>
      )}
      {done.length > 0 && (
        <details class="adetails">
          <summary>Câu hỏi đã trả lời ({done.length})</summary>
          <ul class="alist">
            {done.map((q) => (
              <li key={q.id}>
                <img src={thumbOf(q.video)} alt="" />
                <div>
                  <div class="t">{q.video.title}</div>
                  <div class="muted">
                    {q.status === 'safe' ? <span class="tag ok">An toàn{q.trustedChannel ? ' + đã duyệt kênh' : ''}</span> : <span class="tag bad">Đừng tin{q.blockedChannel ? ' + đã chặn kênh' : ''}</span>}
                    {' '}· {q.answeredAt ? clock(q.answeredAt) : ''} {q.momUnseen ? '· mẹ chưa xem' : '· mẹ đã xem'}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Loading() {
  return <p class="muted" aria-busy="true"><span class="spinner" /> Đang tải…</p>;
}

/** Các bước bắt đầu: chỉ hiện khi còn bước chưa xong, để người quản lý mới biết làm gì tiếp. */
function Setup({ trusted, devices }: { trusted: TrustedChannel[]; devices?: LinkedDevice[] }) {
  if (!devices) return null;
  const hasKid = devices.some((d) => viewerOf(d.profile).mode === 'kid');
  const kidChannels = trusted.filter((t) => t.categories.includes(KIDS_CATEGORY)).length;
  const steps = [
    { done: trusted.length > 0, title: 'Thêm kênh tin cậy', text: 'Chọn các kênh uy tín. Trang chủ của người xem chỉ có video từ những kênh này.', go: '/con/kenh', btn: 'Thêm kênh' },
    { done: devices.length > 0, title: 'Nối máy người xem', text: 'Tạo mã 6 số cho máy của ông bà hoặc của bé.', go: '/con/cai-dat', btn: 'Tạo mã' },
    ...(hasKid ? [{ done: kidChannels > 0, title: `Gắn chủ đề “${KIDS_CATEGORY}”`, text: `Máy của bé chỉ hiện kênh có chủ đề “${KIDS_CATEGORY}”.`, go: '/con/kenh', btn: 'Gắn chủ đề' }] : []),
  ];
  const left = steps.filter((s) => !s.done).length;
  if (!left) return null;
  return (
    <section class="setup" aria-labelledby="setup-h">
      <h2 id="setup-h">Bắt đầu ({steps.length - left}/{steps.length})</h2>
      <ol class="setup-list">
        {steps.map((s, i) => (
          <li key={s.title} class={s.done ? 'done' : ''}>
            <span class="setup-n" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
            <div>
              <div class="t">{s.title}{s.done && <span class="sr"> (đã xong)</span>}</div>
              {!s.done && <p class="muted">{s.text}</p>}
            </div>
            {!s.done && <button class="btn pri small" onClick={() => navigate(s.go)}>{s.btn}</button>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Hôm nay: số video đã xem, số video bị cảnh báo, lối tắt sang Lịch sử. */
function Today({ history }: { history?: HistoryEntry[] }) {
  if (!history) return null;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const today = history.filter((h) => h.watchedAt >= start.getTime());
  const warn = today.filter((h) => h.video.risk.level === 'WARN').length;
  return (
    <section aria-labelledby="today-h">
      <h2 id="today-h">Hôm nay</h2>
      <div class="stats">
        <a class="stat" href="#/con/lich-su"><b>{today.length}</b><span>video đã xem</span></a>
        <a class={'stat' + (warn ? ' warn' : '')} href="#/con/lich-su"><b>{warn}</b><span>video bị cảnh báo</span></a>
      </div>
      {!history.length && <p class="muted">Khi người xem mở video, lịch sử sẽ hiện ở đây và ở mục Lịch sử.</p>}
    </section>
  );
}

/**
 * approved: kênh của video đã nằm trong danh sách tin cậy.
 * Kênh chưa duyệt thì có thêm nút "An toàn + duyệt kênh" để một chạm vừa trả lời mẹ vừa thêm kênh vào trang chủ của mẹ.
 * Khi mẹ chỉ xem kênh đã duyệt, "An toàn" phải kèm duyệt kênh thì mẹ mới mở được video.
 */
function QuestionCard({ q, approved, trustedOnly }: { q: Question; approved: boolean; trustedOnly: boolean }) {
  const { api } = useApp();
  const [busy, setBusy] = useState(false);
  const act = async (verdict: 'safe' | 'unsafe', block = false, trust = false) => {
    if (block && !confirm(`Chặn kênh “${q.video.channelTitle}”? Mẹ sẽ không thấy video nào của kênh này nữa.`)) return;
    setBusy(true);
    try {
      await api.answer(q.id, verdict, block, trust);
      toast(trust ? `Đã trả lời mẹ và duyệt kênh “${q.video.channelTitle}”. Chọn chủ đề cho kênh ở mục Kênh.` : 'Đã gửi câu trả lời cho mẹ.');
    } catch (e: any) { toast(e.message); setBusy(false); }
  };
  const v = q.video;
  return (
    <article class="qcard">
      <a class="qthumb" href={`https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`} target="_blank" rel="noopener">
        <img src={thumbOf(v)} alt="" />
        <RiskBadge risk={v.risk} />
      </a>
      <div class="qbody">
        <h3>{v.title}</h3>
        <p class="muted">
          {v.channelTitle} {approved ? <ApprovedMark /> : <span class="tag warnt">kênh chưa duyệt</span>} · mẹ hỏi {relTime(q.createdAt)}
        </p>
        {v.risk.reasons.length > 0 && v.risk.level !== 'TRUSTED' && (
          <ul class="reasons">{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        )}
        {v.risk.level === 'NONE' && <p class="muted">Hệ thống chưa thấy dấu hiệu đáng ngờ.</p>}
        <div class="abtns">
          {!approved && (
            <button class="btn ok wide2" disabled={busy} onClick={() => act('safe', false, true)}>✓ An toàn + duyệt kênh</button>
          )}
          {(approved || !trustedOnly) && (
            <button class={'btn ' + (approved ? 'ok' : 'okl')} disabled={busy} onClick={() => act('safe')}>{approved ? 'An toàn' : 'Chỉ video này'}</button>
          )}
          <button class="btn warn" disabled={busy} onClick={() => act('unsafe')}>Đừng tin</button>
          <button class="btn bad" disabled={busy} onClick={() => act('unsafe', true)}>Đừng tin + chặn kênh</button>
        </div>
      </div>
    </article>
  );
}
