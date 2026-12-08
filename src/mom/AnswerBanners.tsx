import type { Question } from '../../shared/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { navigate } from '../lib/router.ts';
import { SpeakButton } from '../components.tsx';
import { thumbOf } from '../lib/thumb.ts';
import { remember } from '../lib/ctx.ts';
import { who, Who, Kin } from '../lib/who.ts';

/** Băng rôn to trên trang chủ khi con đã trả lời câu hỏi của mẹ. */
export function AnswerBanners() {
  const { api } = useApp();
  const qs = useLive<Question[]>((cb) => api.onAnswers(cb)) ?? [];
  if (!qs.length) return null;
  return (
    <div class="answers">
      {qs.map((q) => {
        const safe = q.status === 'safe';
        const head = safe ? `${Kin()} trả lời: An toàn` : `${Kin()} dặn: Đừng tin video này`;
        const extra = !safe && q.blockedChannel ? ` ${Kin()} đã chặn kênh này.`
          : safe && q.trustedChannel ? ` ${Kin()} đã thêm kênh ${q.video.channelTitle} vào trang chủ của ${who()}.` : '';
        const speech = `${head}. Video: ${q.video.title}.${extra}${safe ? '' : ` ${Who()} đừng làm theo, đừng mua hàng hay chuyển tiền theo video này.`}`;
        return (
          <section key={q.id} class={'answer ' + (safe ? 'safe' : 'unsafe')} aria-live="polite">
            <strong class="answer-head"><span class="answer-ico" aria-hidden="true">{safe ? '✓' : '!'}</span>{head}</strong>
            <div class="answer-video">
              <img src={thumbOf(q.video)} alt="" />
              <span>{q.video.title}</span>
            </div>
            {extra && <p>{extra.trim()}</p>}
            <div class="acts">
              <button class="big pri" onClick={() => api.ackAnswer(q.id)}>{Who()} biết rồi</button>
              {safe
                ? <button class="big sec" onClick={() => { remember([q.video]); api.ackAnswer(q.id); navigate('/xem/' + q.video.id); }}>▶ Xem video</button>
                : <SpeakButton text={speech} />}
            </div>
          </section>
        );
      })}
    </div>
  );
}
