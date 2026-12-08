import { useEffect, useState } from 'preact/hooks';
import { friendlyError } from '../lib/net.ts';
import type { ChannelPage } from '../api/types.ts';
import { remember, useApp } from '../lib/ctx.ts';
import { goHome } from '../lib/router.ts';
import { track } from '../lib/motion.ts';
import { isKid, momPrefs } from '../lib/momPrefs.ts';
import { ApprovedMark, ErrorBox, SkeletonList, VideoList, WithMark } from '../components.tsx';
import { who, Who, kin } from '../lib/who.ts';

/** Chỉ nhớ trang của kênh con đã duyệt; kênh khác luôn hỏi lại máy chủ (con có thể vừa đổi chế độ). */
const cache = new Map<string, ChannelPage>();
const fmtSubs = (n: number) => n >= 1e6 ? `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} triệu` : n >= 1e3 ? `${Math.round(n / 1e3).toLocaleString('vi-VN')} nghìn` : String(n);

/** Trang kênh: mẹ bấm tên kênh để xem các video mới của kênh đó. */
export function MomChannel({ id }: { id: string }) {
  const { api, session } = useApp();
  const prefs = momPrefs.use();
  const kid = session.role === 'mom' && isKid(prefs);
  const [page, setPage] = useState<ChannelPage | null>(kid ? null : cache.get(id) ?? null);
  const [err, setErr] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setErr('');
    // Máy của bé: luôn hỏi máy chủ (quyền xem phụ thuộc chế độ, không dùng trang đã nhớ)
    if (!kid && cache.has(id)) { setPage(cache.get(id)!); return; }
    setPage(null);
    track(api.channelPage(id)).then((p) => { if (p.trusted && !p.locked && !kid) cache.set(id, p); remember(p.videos); setPage(p); }).catch((e) => setErr(friendlyError(e)));
  }, [id, kid, retry]);

  const ch = page?.channel;
  return (
    <div class={kid ? "mom kid" : "mom"}>
      <header class="top slim">
        <button class="back-top" onClick={goHome}>← Về trang chủ</button>
      </header>
      <main class="wrap">
        {err ? <ErrorBox text={err} onRetry={() => setRetry((r) => r + 1)} onHome={goHome} /> : !page || !ch ? <SkeletonList n={2} /> : (
          <>
            <div class="chead">
              {ch.thumb ? <img class="chavatar" src={ch.thumb} alt="" /> : <span class="chavatar ph" aria-hidden="true">▶</span>}
              <div>
                <h2><WithMark text={ch.title} mark={page.trusted} /></h2>
                <p class="meta">
                  {[ch.subscriberCount != null ? `${fmtSubs(ch.subscriberCount)} người đăng ký` : '',
                    ch.videoCount != null ? `${ch.videoCount.toLocaleString('vi-VN')} video` : ''].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
            {page.blocked ? (
              <div class="alert"><strong>⛔ Kênh này {kin()} đã chặn</strong>{Who()} đừng xem kênh này nhé.</div>
            ) : page.locked && kid ? (
              <div class="unapproved big-note"><span aria-hidden="true">🔒</span> Kênh này bố mẹ chưa chọn cho bé. Bé xem video ở trang chủ nhé.</div>
            ) : page.locked ? (
              <div class="unapproved big-note"><span aria-hidden="true">🔒</span> Kênh này {kin()} chưa duyệt nên {who()} chưa xem được. {Who()} xem video ở trang chủ nhé.</div>
            ) : (
              <>
                {!page.trusted && <div class="unapproved"><span aria-hidden="true">⚠</span> Kênh này {kin()} chưa duyệt. Thấy lạ thì {who()} đừng tin theo nhé.</div>}
                {page.hiddenCount > 0 && <div class="note">🛡 Đã ẩn {page.hiddenCount} video có dấu hiệu đáng ngờ.</div>}
                <VideoList videos={page.videos} empty="Kênh này chưa có video mới." />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
