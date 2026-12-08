import { useEffect, useState } from 'preact/hooks';
import type { BlockedChannel, Family, TrustedChannel } from '../../shared/types.ts';
import type { ChannelPreview } from '../api/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { toast } from '../lib/toast.ts';
import { useRoute } from '../lib/router.ts';
import { KIDS_CATEGORY } from '../../shared/types.ts';
import { ChannelPicker } from './ChannelPicker.tsx';
import { TopicPicker } from './TopicPicker.tsx';
import { CHANNEL_SUGGESTIONS, KIDS_SUGGESTION_GROUP } from './suggestions.ts';

const ALL = 'Tất cả';
const NONE = 'Chưa có chủ đề';

export function Channels() {
  const { api } = useApp();
  const fam = useLive<Family>((cb) => api.onFamily(cb));
  const trusted = useLive<TrustedChannel[]>((cb) => api.onTrusted(cb));
  const cats = fam?.categories ?? [];
  const forKid = useRoute().query.get('chu-de') === 'thieu-nhi';
  const [filter, setFilter] = useState(ALL);
  const [editing, setEditing] = useState<string | null>(null);

  const list = trusted ?? [];
  const suggestions = forKid ? [...CHANNEL_SUGGESTIONS].sort((a, b) => +(b.group === KIDS_SUGGESTION_GROUP) - +(a.group === KIDS_SUGGESTION_GROUP)) : CHANNEL_SUGGESTIONS;
  const count = (c: string) => list.filter((t) => (c === NONE ? !t.categories.length : t.categories.includes(c))).length;
  const filters = [ALL, ...cats.filter((c) => count(c) > 0), ...(count(NONE) ? [NONE] : [])];
  const shown = list.filter((t) => filter === ALL || (filter === NONE ? !t.categories.length : t.categories.includes(filter)));

  return (
    <>
      <h2>Thêm kênh tin cậy</h2>
      <p class="muted">Video mới của các kênh này hiện ở trang chủ người xem, kèm dấu tích xanh. Gắn chủ đề “Thiếu nhi” để kênh hiện trên máy của bé.</p>
      <ChannelPicker suggestions={suggestions} suggestOpen={trusted != null && !list.length}>
        {(p, reset) => <AddChannel key={p.channel.id} p={p} cats={cats} kid={forKid} existing={list.find((t) => t.id === p.channel.id)} done={reset} />}
      </ChannelPicker>

      <h2>Kênh đang tin cậy ({list.length})</h2>
      {trusted && !list.length && <div class="aempty">Chưa có kênh nào. Trang chủ của người xem sẽ trống cho tới khi bạn thêm kênh. Mở “Gợi ý kênh nên tìm” ở trên để bắt đầu nhanh.</div>}
      {filters.length > 2 && (
        <div class="achips" role="group" aria-label="Lọc theo chủ đề">
          {filters.map((c) => (
            <button key={c} class="achip" aria-pressed={filter === c} onClick={() => setFilter(c)}>
              {c} <span>{c === ALL ? list.length : count(c)}</span>
            </button>
          ))}
        </div>
      )}
      <ul class="clist">
        {shown.map((t) => (
          <li key={t.id}>
            <div class="crow">
              {t.thumb ? <img class="avatar" src={t.thumb} alt="" /> : <span class="avatar ph" aria-hidden="true">▶</span>}
              <div class="cinfo">
                <div class="t">{t.title}</div>
                <div class="muted">{t.handle}</div>
              </div>
              <button class="btn small" aria-expanded={editing === t.id} aria-label={editing === t.id ? 'Xong' : `Sửa ${t.title}`} onClick={() => setEditing(editing === t.id ? null : t.id)}>
                {editing === t.id ? 'Xong' : 'Sửa'}
              </button>
            </div>
            {editing === t.id ? (
              <div class="cedit">
                <TopicPicker all={cats} value={t.categories} label={`Chủ đề của ${t.title}`}
                  onChange={(v) => api.setTrustedCategories(t.id, v).catch((e) => toast(e.message))} />
                <button class="btn small danger" onClick={() => confirm(`Bỏ “${t.title}” khỏi danh sách tin cậy?`) && api.removeTrusted(t.id)}>
                  Bỏ kênh này
                </button>
              </div>
            ) : (
              <div class="ctags">
                {t.categories.length ? t.categories.map((c) => <span key={c} class="ctag">{c}</span>) : <span class="muted">Chưa có chủ đề</span>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function AddChannel({ p, cats, kid, existing, done }: { p: ChannelPreview; cats: string[]; kid: boolean; existing?: TrustedChannel; done: () => void }) {
  const { api } = useApp();
  const blocked = useLive<BlockedChannel[]>((cb) => api.onBlocked(cb));
  const initial = () => existing?.categories ?? (kid && cats.includes(KIDS_CATEGORY) ? [KIDS_CATEGORY] : []);
  const [picked, setPicked] = useState<string[]>(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPicked(initial()), [existing?.id, cats.length]);
  const isBlocked = blocked?.some((b) => b.id === p.channel.id);

  const save = async () => {
    setBusy(true);
    try {
      if (existing) await api.setTrustedCategories(p.channel.id, picked);
      else await api.addTrusted(p.channel.id, picked);
      toast(existing ? `Đã lưu chủ đề cho “${p.channel.title}”.` : `Đã thêm “${p.channel.title}”.`);
      done();
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };

  return (
    <div class="addch">
      {existing && <p class="okline">✓ Kênh này đã có trong danh sách tin cậy. Con có thể đổi chủ đề.</p>}
      {isBlocked && <p class="aerr">Kênh này đang bị chặn. Thêm vào danh sách tin cậy sẽ bỏ chặn.</p>}
      <div class="lbl">Chọn chủ đề (chọn được nhiều)</div>
      <TopicPicker all={cats} value={picked} onChange={setPicked} label="Chủ đề của kênh" />
      {!picked.length && <p class="nohint">Chưa chọn chủ đề: kênh chỉ hiện ở mục “Tất cả”, không hiện trên máy của bé.</p>}
      <button class="btn ok wide" disabled={busy} onClick={save}>
        {busy ? 'Đang lưu…' : existing ? 'Lưu chủ đề' : picked.length ? `Thêm kênh (${picked.length} chủ đề)` : 'Thêm kênh'}
      </button>
    </div>
  );
}
