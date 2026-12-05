import { useEffect, useState } from 'preact/hooks';
import { TEXT_SIZES, textSizeOf, type Family, type LinkedDevice, type TrustedChannel } from '../../shared/types.ts';
import type { PushState } from '../api/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { clock, relTime } from '../lib/time.ts';
import { toast } from '../lib/toast.ts';
import { replace } from '../lib/router.ts';
import { enabledStrictTopics, STRICT_TOPICS } from '../../shared/topics.ts';

export function Settings() {
  const { api, session, setSession } = useApp();
  const fam = useLive<Family>((cb) => api.onFamily(cb));
  if (!fam) return <p class="muted">Đang tải…</p>;
  return (
    <>
      <LinkDevice />
      <MomScreen fam={fam} />
      {!fam.settings?.trustedOnly && <StrictTopics fam={fam} />}
      <Notifications fam={fam} />
      <General fam={fam} />
      <section class="asec">
        <h2>Tài khoản</h2>
        <p class="muted">Đang đăng nhập: {session.email ?? session.displayName ?? 'Con'}</p>
        <button class="btn small" onClick={async () => { await api.signOut(); setSession({ role: 'none' }); replace('/'); }}>Đăng xuất</button>
      </section>
    </>
  );
}

function LinkDevice() {
  const { api } = useApp();
  const devices = useLive<LinkedDevice[]>((cb) => api.onDevices(cb));
  const [code, setCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [qr, setQr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [code]);

  const make = async () => {
    setBusy(true);
    try {
      const c = await api.createLinkCode();
      setCode(c);
      const url = `${location.origin}${import.meta.env.BASE_URL}#/lien-ket?code=${c.code}`;
      const qrcode = (await import('qrcode-generator')).default;
      const q = qrcode(0, 'M');
      q.addData(url);
      q.make();
      setQr(q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }));
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };

  const left = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0;
  return (
    <section class="asec">
      <h2>Nối máy của mẹ</h2>
      <ol class="steps">
        <li>Trên iPhone của mẹ, mở trang này bằng Safari, bấm Chia sẻ → <b>Thêm vào MH chính</b>.</li>
        <li>Mở app “YouTube Mẹ” từ màn hình chính, chọn <b>Mẹ: nhập mã của con</b>.</li>
        <li>Nhập 6 số dưới đây, hoặc bấm <b>Quét mã QR</b> rồi đưa camera vào mã.</li>
      </ol>
      {code && left > 0 ? (
        <div class="linkbox">
          <div class="bigcode" aria-label={`Mã ${code.code.split('').join(' ')}`}>{code.code.slice(0, 3)} {code.code.slice(3)}</div>
          <div class="qr" dangerouslySetInnerHTML={{ __html: qr }} />
          <p class="muted">Mã dùng một lần, còn {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}.</p>
        </div>
      ) : (
        <button class="btn pri" disabled={busy} onClick={make}>{code ? 'Mã đã hết hạn, tạo mã mới' : 'Tạo mã cho máy của mẹ'}</button>
      )}
      <h3>Máy đã nối</h3>
      {devices && !devices.length && <p class="muted">Chưa có máy nào.</p>}
      <ul class="alist">
        {devices?.map((d) => (
          <li key={d.id}>
            <span class="avatar ph">📱</span>
            <div><div class="t">{d.name}</div><div class="muted">Nối lúc {clock(d.linkedAt)}{d.lastSeenAt ? ` · mở app ${relTime(d.lastSeenAt)}` : ''}</div></div>
            <button class="btn small" onClick={() => confirm(`Ngắt kết nối “${d.name}”? Máy đó sẽ phải nhập mã mới.`) && api.unlinkDevice(d.id)}>Ngắt</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PUSH_TEXT: Record<PushState, string> = {
  on: 'Máy này đang nhận thông báo.',
  off: 'Máy này chưa bật thông báo.',
  denied: 'Thông báo đang bị chặn. Vào Cài đặt của máy → Thông báo để cho phép.',
  unsupported: 'Trình duyệt này không hỗ trợ thông báo (hoặc đang ở chế độ dùng thử).',
  'need-install': 'Trên iPhone, cần thêm app ra màn hình chính rồi mở từ đó mới bật được thông báo (iOS 16.4 trở lên).',
};

function Notifications({ fam }: { fam: Family }) {
  const { api } = useApp();
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => { api.pushState().then(setState).catch(() => setState('unsupported')); }, []);
  const toggle = (k: keyof Family['settings']) => (e: Event) =>
    api.updateFamily({ settings: { ...fam.settings, [k]: (e.target as HTMLInputElement).checked } });
  return (
    <section class="asec">
      <h2>Thông báo</h2>
      <label class="check"><input type="checkbox" checked={fam.settings?.notifyOnAsk !== false} onChange={toggle('notifyOnAsk')} /> Báo khi mẹ hỏi về một video</label>
      <label class="check"><input type="checkbox" checked={fam.settings?.notifyOnWarn !== false} onChange={toggle('notifyOnWarn')} /> Báo khi mẹ xem video bị cảnh báo</label>
      <p class="muted">{state ? PUSH_TEXT[state] : '…'}</p>
      {(state === 'off') && (
        <button class="btn pri" onClick={async () => {
          try { const s = await api.enablePush(); setState(s); if (s === 'on') toast('Đã bật thông báo trên máy này.'); } catch (e: any) { toast(e.message || 'Không bật được thông báo.'); }
        }}>Bật thông báo trên máy này</button>
      )}
    </section>
  );
}

function General({ fam }: { fam: Family }) {
  const { api } = useApp();
  const trusted = useLive<TrustedChannel[]>((cb) => api.onTrusted(cb));
  const [name, setName] = useState(fam.childName);
  const [cat, setCat] = useState('');
  const cats = fam.categories ?? [];
  const clean = (list: string[]) => [...new Set(list.map((c) => c.trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
  const saveCats = (list: string[]) => api.updateFamily({ categories: clean(list) }).catch((e) => toast(e.message));
  // Đổi tên / xoá chủ đề thì cập nhật luôn các kênh đang dùng chủ đề đó
  const syncChannels = async (from: string, to?: string) => {
    const hit = (trusted ?? []).filter((t) => t.categories.includes(from));
    await Promise.all(hit.map((t) => api.setTrustedCategories(t.id,
      clean(t.categories.flatMap((c) => (c === from ? (to ? [to] : []) : [c]))))));
  };
  const used = (c: string) => (trusted ?? []).filter((t) => t.categories.includes(c)).length;
  const rename = async (c: string) => {
    const n = prompt(`Đổi tên chủ đề “${c}” thành:`, c)?.trim().slice(0, 40);
    if (!n || n === c) return;
    try { await saveCats(cats.map((x) => (x === c ? n : x))); await syncChannels(c, n); toast('Đã đổi tên chủ đề.'); } catch (e: any) { toast(e.message); }
  };
  const remove = async (c: string) => {
    const k = used(c);
    if (!confirm(`Xoá chủ đề “${c}”?${k ? ` ${k} kênh đang dùng chủ đề này sẽ được bỏ chủ đề đó.` : ''}`)) return;
    try { await saveCats(cats.filter((x) => x !== c)); await syncChannels(c); } catch (e: any) { toast(e.message); }
  };
  const move = (i: number) => { const a = [...cats]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; saveCats(a); };
  return (
    <section class="asec">
      <h2>Chung</h2>
      <label class="lbl" for="cname">Mẹ gọi con là</label>
      <form class="ainline" onSubmit={(e) => { e.preventDefault(); api.updateFamily({ childName: name.trim().slice(0, 40) || 'Con' }).then(() => toast('Đã lưu.')); }}>
        <input id="cname" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <button class="btn">Lưu</button>
      </form>
      <label class="lbl">Chủ đề trên trang chủ của mẹ</label>
      <p class="muted">Thứ tự ở đây là thứ tự mẹ thấy. Chủ đề chưa có video sẽ tự ẩn với mẹ.</p>
      <ul class="catlist">
        {cats.map((c, i) => (
          <li key={c}>
            <span class="cname">{c} <span class="muted nowrap">· {used(c)} kênh</span></span>
            <button class="ibtn" disabled={i === 0} aria-label={`Đưa ${c} lên trước`} onClick={() => move(i)}>↑</button>
            <button class="ibtn" aria-label={`Đổi tên ${c}`} onClick={() => rename(c)}>✎</button>
            <button class="ibtn" aria-label={`Xoá ${c}`} onClick={() => remove(c)}>×</button>
          </li>
        ))}
      </ul>
      <form class="ainline" onSubmit={(e) => { e.preventDefault(); if (cat.trim()) { saveCats([...cats, cat]); setCat(''); } }}>
        <input placeholder="Chủ đề mới, ví dụ: Thể dục" value={cat} onInput={(e) => setCat((e.target as HTMLInputElement).value)} />
        <button class="btn">Thêm</button>
      </form>
    </section>
  );
}

/** Chủ đề nhạy cảm: khi mẹ tìm, chỉ hiện video của kênh con đã duyệt. */
function StrictTopics({ fam }: { fam: Family }) {
  const { api } = useApp();
  const on = enabledStrictTopics(fam.settings);
  const toggle = (k: string, checked: boolean) => api.updateFamily({
    settings: { ...fam.settings, strictTopics: STRICT_TOPICS.map((t) => t.key).filter((x) => (x === k ? checked : on.includes(x))) },
  }).catch((e) => toast(e.message));
  return (
    <section class="asec">
      <h2>Ưu tiên kênh con đã duyệt</h2>
      <p class="muted">Khi mẹ tìm về những chủ đề này, video từ kênh con chưa duyệt có dấu “⚠ Chưa duyệt” và xếp sau video của kênh con đã chọn.</p>
      {STRICT_TOPICS.map((t) => (
        <label key={t.key} class="check">
          <input type="checkbox" checked={on.includes(t.key)} onChange={(e) => toggle(t.key, (e.target as HTMLInputElement).checked)} />
          <span><b>{t.label}</b> <span class="muted">· {t.hint}</span></span>
        </label>
      ))}
    </section>
  );
}

/** Màn hình của mẹ: chỉ xem kênh đã duyệt, cỡ chữ. Áp dụng khi máy mẹ tải lại trang chủ. */
function MomScreen({ fam }: { fam: Family }) {
  const { api } = useApp();
  const set = (patch: Partial<Family['settings']>) =>
    api.updateFamily({ settings: { ...fam.settings, ...patch } }).then(() => toast('Đã lưu. Máy của mẹ sẽ đổi lần tới mẹ mở app.')).catch((e) => toast(e.message));
  const size = textSizeOf(fam.settings?.textSize);
  return (
    <section class="asec">
      <h2>Màn hình của mẹ</h2>
      <label class="check">
        <input type="checkbox" checked={fam.settings?.trustedOnly === true} onChange={(e) => set({ trustedOnly: (e.target as HTMLInputElement).checked })} />
        <span><b>Mẹ chỉ xem kênh con đã duyệt</b> <span class="muted">· ẩn ô tìm kiếm; mẹ muốn xem kênh khác thì bấm “Hỏi con”, con bấm “An toàn + duyệt kênh”</span></span>
      </label>
      <label class="lbl">Cỡ chữ trên máy của mẹ</label>
      <div class="seg" role="radiogroup" aria-label="Cỡ chữ trên máy của mẹ">
        {TEXT_SIZES.map((t) => (
          <button key={t.key} role="radio" aria-checked={size === t.key} style={{ fontSize: `${Math.round(15 * t.zoom)}px` }}
            onClick={() => size !== t.key && set({ textSize: t.key })}>{t.label}</button>
        ))}
      </div>
    </section>
  );
}
