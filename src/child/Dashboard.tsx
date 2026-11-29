import { useState } from 'preact/hooks';
import type { Question } from '../../shared/types.ts';
import { useApp } from '../lib/ctx.ts';
import { clock, relTime } from '../lib/time.ts';
import { thumbOf } from '../lib/thumb.ts';
import { RiskBadge } from '../components.tsx';
import { toast } from '../lib/toast.ts';

export function Dashboard({ questions }: { questions?: Question[] }) {
  if (!questions) return <p class="muted">Đang tải…</p>;
  const pending = questions.filter((q) => q.status === 'pending');
  const done = questions.filter((q) => q.status !== 'pending').slice(0, 15);
  return (
    <>
      <h2>Mẹ đang hỏi ({pending.length})</h2>
      {!pending.length && <div class="aempty">Chưa có câu hỏi nào. Khi mẹ bấm “Hỏi con video này”, câu hỏi sẽ hiện ở đây.</div>}
      {pending.map((q) => <QuestionCard key={q.id} q={q} />)}
      {done.length > 0 && (
        <>
          <h2>Đã trả lời</h2>
          <ul class="alist">
            {done.map((q) => (
              <li key={q.id}>
                <img src={thumbOf(q.video)} alt="" />
                <div>
                  <div class="t">{q.video.title}</div>
                  <div class="muted">
                    {q.status === 'safe' ? <span class="tag ok">An toàn</span> : <span class="tag bad">Đừng tin{q.blockedChannel ? ' + đã chặn kênh' : ''}</span>}
                    {' '}· {q.answeredAt ? clock(q.answeredAt) : ''} {q.momUnseen ? '· mẹ chưa xem' : '· mẹ đã xem'}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function QuestionCard({ q }: { q: Question }) {
  const { api } = useApp();
  const [busy, setBusy] = useState(false);
  const act = async (verdict: 'safe' | 'unsafe', block = false) => {
    if (block && !confirm(`Chặn kênh “${q.video.channelTitle}”? Mẹ sẽ không thấy video nào của kênh này nữa.`)) return;
    setBusy(true);
    try { await api.answer(q.id, verdict, block); toast('Đã gửi câu trả lời cho mẹ.'); } catch (e: any) { toast(e.message); setBusy(false); }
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
        <p class="muted">{v.channelTitle} · mẹ hỏi {relTime(q.createdAt)}</p>
        {v.risk.reasons.length > 0 && v.risk.level !== 'TRUSTED' && (
          <ul class="reasons">{v.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        )}
        {v.risk.level === 'NONE' && <p class="muted">Hệ thống chưa thấy dấu hiệu đáng ngờ.</p>}
        <div class="abtns">
          <button class="btn ok" disabled={busy} onClick={() => act('safe')}>An toàn</button>
          <button class="btn warn" disabled={busy} onClick={() => act('unsafe')}>Đừng tin</button>
          <button class="btn bad" disabled={busy} onClick={() => act('unsafe', true)}>Đừng tin + chặn kênh</button>
        </div>
      </div>
    </article>
  );
}
