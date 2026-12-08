import { useState } from 'preact/hooks';
import { KIDS_CATEGORY, viewerOf, type Family, type HistoryEntry, type LinkedDevice, type Question, type TrustedChannel } from '../../shared/types.ts';
import { navigate } from '../lib/router.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { clock, relTime } from '../lib/time.ts';
import { vnDay } from '../../functions/src/kidTime.ts';
import { dayLabel, deviceIcon, hhmm, isWarn, oldApp, quiet, seenText, startOfToday } from './viewers.ts';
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
      <Status devices={devices} history={history} pending={pending.length} />
      <Viewers devices={devices} history={history} />
      <Recent history={history} devices={devices} />
      {pending.length > 0 && (
        <>
          <h2 id="cau-hoi">Câu hỏi chờ trả lời ({pending.length})</h2>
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

const go = (to: string) => (e: Event) => { e.preventDefault(); navigate(to); };

/**
 * Thẻ trạng thái đầu trang: nhìn một lần là biết hôm nay có gì cần làm không.
 * Mỗi việc cần để ý có một lối tắt tới đúng chỗ xử lý.
 */
function Status({ devices, history, pending }: { devices?: LinkedDevice[]; history?: HistoryEntry[]; pending: number }) {
  if (!devices || !history || !devices.length) return null;
  const today = startOfToday();
  const warn = history.filter((h) => h.watchedAt >= today && isWarn(h)).length;
  const items: { text: string; to: string; btn: string }[] = [];
  if (pending) items.push({ text: `${pending} câu hỏi về video đang chờ bạn trả lời.`, to: '#cau-hoi', btn: 'Trả lời' });
  if (warn) items.push({ text: `${warn} video bị cảnh báo được mở hôm nay.`, to: '/con/lich-su?loc=canh-bao', btn: 'Xem lý do' });
  for (const d of devices) {
    if (quiet(d)) items.push({ text: `${d.name}: ${d.lastSeenAt ? `không mở app từ ${relTime(d.lastSeenAt)}` : 'chưa mở app lần nào'}.`, to: '/con/cai-dat?may=' + encodeURIComponent(d.id), btn: 'Xem máy' });
    else if (oldApp(d)) items.push({ text: `${d.name} đang dùng bản app cũ. Tắt hẳn app trên máy đó rồi mở lại để cập nhật.`, to: '/con/cai-dat?may=' + encodeURIComponent(d.id), btn: 'Xem máy' });
  }
  if (!items.length) {
    return (
      <section class="status ok" aria-labelledby="status-h">
        <span class="status-ico" aria-hidden="true">✓</span>
        <div>
          <h2 id="status-h">Mọi thứ ổn</h2>
          <p>Hôm nay chưa có video nào bị cảnh báo. Các máy người xem vẫn mở app bình thường.</p>
        </div>
      </section>
    );
  }
  return (
    <section class="status warn" aria-labelledby="status-h">
      <h2 id="status-h"><span aria-hidden="true">⚠ </span>Cần bạn xem ({items.length})</h2>
      <ul>
        {items.map((it) => (
          <li key={it.text}>
            <span>{it.text}</span>
            {it.to.startsWith('#')
              ? <a class="btn small" href={it.to} onClick={(e) => { e.preventDefault(); document.getElementById(it.to.slice(1))?.scrollIntoView({ block: 'start' }); }}>{it.btn}</a>
              : <a class="btn small" href={'#' + it.to} onClick={go(it.to)}>{it.btn}</a>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Mỗi máy đã nối là một người xem: lần mở app gần nhất, số video hôm nay, chế độ. Bấm để sửa. */
function Viewers({ devices, history }: { devices?: LinkedDevice[]; history?: HistoryEntry[] }) {
  if (!devices || !devices.length) return null;
  const today = startOfToday();
  const watched = (d: LinkedDevice) => (history ?? []).filter((h) => h.watchedAt >= today && (h.deviceId ? h.deviceId === d.id : devices.length === 1)).length;
  return (
    <section aria-labelledby="viewers-h">
      <div class="arow">
        <h2 id="viewers-h">Người xem</h2>
        <a class="btn small" href="#/con/cai-dat?noi=1" onClick={go('/con/cai-dat?noi=1')}>＋ Nối thêm máy</a>
      </div>
      <ul class="vlist">
        {devices.map((d) => {
          const p = viewerOf(d.profile);
          const n = watched(d);
          const bad = quiet(d) || oldApp(d);
          return (
            <li key={d.id}>
              <a class="vcard" href={'#/con/cai-dat?may=' + encodeURIComponent(d.id)} onClick={go('/con/cai-dat?may=' + encodeURIComponent(d.id))}>
                <span class="avatar ph" aria-hidden="true">{deviceIcon(d)}</span>
                <span class="vinfo">
                  <b>{d.name}</b>
                  <span class="muted">{p.mode === 'kid' ? `Trẻ em · ${p.minutesPerDay ? p.minutesPerDay + ' phút/ngày' : 'không giới hạn'}` : 'Ông bà'}</span>
                  {p.mode === 'kid' && <span class="muted">{kidToday(d, p.minutesPerDay)}</span>}
                  <span class={'seen' + (bad ? ' bad' : '')}><span class="dot" aria-hidden="true" />{seenText(d)}{oldApp(d) && !quiet(d) ? ' · bản app cũ' : ''}</span>
                </span>
                <span class="vcount"><b>{n}</b><small>video<br />hôm nay</small></span>
                <span class="chev" aria-hidden="true">›</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Hôm nay đã xem X/Y phút" theo máy chủ (chỉ tính khi số liệu là của hôm nay, giờ Việt Nam) */
function kidToday(d: LinkedDevice, minutesPerDay?: number): string {
  const w = d.kidWatch;
  const min = w && w.day === vnDay(Date.now()) ? Math.floor(w.sec / 60) : 0;
  return minutesPerDay ? `Hôm nay đã xem ${min}/${minutesPerDay} phút` : `Hôm nay đã xem ${min} phút`;
}

/** Vài video xem gần nhất, để khỏi phải mở mục Lịch sử. */
function Recent({ history, devices }: { history?: HistoryEntry[]; devices?: LinkedDevice[] }) {
  if (!history) return null;
  const many = (devices?.length ?? 0) > 1;
  const byId = new Map((devices ?? []).map((d) => [d.id, d]));
  const list = history.slice(0, 5);
  return (
    <section aria-labelledby="recent-h">
      <div class="arow">
        <h2 id="recent-h">Xem gần đây</h2>
        {history.length > 0 && <a class="linkbtn" href="#/con/lich-su" onClick={go('/con/lich-su')}>Xem tất cả ›</a>}
      </div>
      {!list.length && <div class="aempty">Chưa có video nào. Khi người xem mở video, video sẽ hiện ở đây kèm giờ xem.</div>}
      <ul class="alist compact">
        {list.map((h) => {
          const d = h.deviceId ? byId.get(h.deviceId) : undefined;
          return (
            <li key={h.id} class={isWarn(h) ? 'flag' : ''}>
              <img src={thumbOf(h.video)} alt="" />
              <div>
                <div class="t">{h.video.title}</div>
                <div class="muted">
                  {many && d ? `${deviceIcon(d)} ${d.name} · ` : ''}{dayLabel(h.watchedAt) === 'Hôm nay' ? hhmm(h.watchedAt) : `${dayLabel(h.watchedAt)} ${hhmm(h.watchedAt)}`}
                  {' '}<RiskBadge risk={h.video.risk} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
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
    ...(hasKid ? [{ done: kidChannels > 0, title: `Thêm kênh cho bé (chủ đề “${KIDS_CATEGORY}”)`, text: `Máy của bé chỉ hiện kênh có chủ đề “${KIDS_CATEGORY}”.`, go: '/con/kenh?chu-de=thieu-nhi', btn: 'Thêm kênh cho bé' }] : []),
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
