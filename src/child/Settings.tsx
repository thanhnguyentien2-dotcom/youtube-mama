import { useEffect, useRef, useState } from 'preact/hooks';
import {
  DEFAULT_KID_MINUTES, KID_MINUTE_CHOICES, KIDS_CATEGORY, TEXT_SIZES, VIEWER_CALLS, textSizeOf, viewerOf,
  type Family, type LinkedDevice, type TrustedChannel, type ViewerCall, type ViewerMode, type ViewerProfile,
} from '../../shared/types.ts';
import type { PushState } from '../api/types.ts';
import { useApp, useLive } from '../lib/ctx.ts';
import { clock } from '../lib/time.ts';
import { toast } from '../lib/toast.ts';
import { navigate, replace, useRoute } from '../lib/router.ts';
import { deviceIcon, oldApp, quiet, seenText } from './viewers.ts';
import { enabledStrictTopics, STRICT_TOPICS } from '../../shared/topics.ts';

export function Settings() {
  const { api, session, setSession } = useApp();
  const fam = useLive<Family>((cb) => api.onFamily(cb));
  if (!fam) return <p class="muted" aria-busy="true"><span class="spinner" /> Đang tải…</p>;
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
  const route = useRoute();
  const devices = useLive<LinkedDevice[]>((cb) => api.onDevices(cb));
  const trusted = useLive<TrustedChannel[]>((cb) => api.onTrusted(cb));
  const noKidChannels = trusted != null && !trusted.some((t) => t.categories.includes(KIDS_CATEGORY));
  const focus = route.query.get('may') ?? '';
  const [openLink, setOpenLink] = useState(route.query.has('noi'));
  const linkRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (route.query.has('noi')) { setOpenLink(true); requestAnimationFrame(() => linkRef.current?.scrollIntoView({ block: 'start' })); } }, [route.query.has('noi')]);
  const showLink = openLink || (devices != null && !devices.length);
  const [code, setCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [qr, setQr] = useState('');
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<ViewerMode>('senior');
  const [call, setCall] = useState<ViewerCall>('mẹ');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const callRef = useRef(call);
  callRef.current = call;

  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [code]);

  const make = async () => {
    setBusy(true);
    try {
      const c = await api.createLinkCode(mode === 'kid' ? { mode: 'kid', minutesPerDay: DEFAULT_KID_MINUTES } : { mode: 'senior', call });
      if (modeRef.current !== mode || callRef.current !== call) return; // con đã đổi lựa chọn trong lúc chờ: bỏ mã cũ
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
      <div class="arow">
        <h2>Người xem{devices?.length ? ` (${devices.length})` : ''}</h2>
        {!!devices?.length && !showLink && <button class="btn small" onClick={() => setOpenLink(true)}>＋ Nối thêm máy</button>}
      </div>
      {devices && !devices.length && <p class="muted">Chưa có máy nào. Làm theo 2 bước dưới đây để nối máy của ông bà hoặc của bé.</p>}
      <ul class="alist">
        {devices?.map((d) => <DeviceRow key={d.id} d={d} focus={focus === d.id} />)}
      </ul>
      {showLink && (
        <div class="linkflow" ref={linkRef}>
          <h3>Nối máy mới</h3>
          <p class="lbl" id="mode-q">1. Máy này dành cho ai?</p>
          <ModePicker value={mode} disabled={busy} onChange={(m) => { setMode(m); setCode(null); }} />
          {mode === 'senior' && (
            <CallPicker value={call} disabled={busy} onChange={(c) => { setCall(c); setCode(null); }} />
          )}
          {mode === 'kid' && (
            <p class="muted">Mặc định bé xem {DEFAULT_KID_MINUTES} phút mỗi ngày, đổi được sau khi nối. Nhớ vào mục Kênh, gắn chủ đề “{KIDS_CATEGORY}” cho các kênh dành cho bé.</p>
          )}
          {mode === 'kid' && noKidChannels && (
            <div class="kidwarn" role="note">
              <p>Chưa có kênh nào cho bé. Máy của bé sẽ trống cho tới khi bạn thêm kênh có chủ đề “{KIDS_CATEGORY}”.</p>
              <button class="btn small" onClick={() => navigate('/con/kenh?chu-de=thieu-nhi')}>Thêm kênh cho bé</button>
            </div>
          )}
          <p class="lbl">2. Làm trên máy {mode === 'kid' ? 'của bé' : 'của ông bà'}</p>
          <ol class="steps">
            <li>Trên máy {mode === 'kid' ? 'của bé' : 'của ông bà'}, mở trang này bằng Safari, bấm Chia sẻ → <b>Thêm vào MH chính</b>.</li>
            <li>Mở app từ màn hình chính, chọn <b>Ông bà, bé xem video</b>.</li>
            <li>Nhập 6 số dưới đây, hoặc bấm <b>Quét mã QR</b> rồi đưa camera vào mã.</li>
            {mode === 'kid' && <li>Để bé không thoát ra ngoài: trên iPhone/iPad bật <b>Truy cập được hướng dẫn</b> (Cài đặt › Trợ năng), trên Android dùng <b>Ghim ứng dụng</b>.</li>}
          </ol>
          {code && left > 0 ? (
            <div class="linkbox">
              <div class="bigcode" aria-label={`Mã ${code.code.split('').join(' ')}`}>{code.code.slice(0, 3)} {code.code.slice(3)}</div>
              <div class="qr" dangerouslySetInnerHTML={{ __html: qr }} />
              <p class="muted" aria-live="off">Mã dùng một lần, còn {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}. Nối xong, máy mới sẽ hiện trong danh sách ở trên.</p>
            </div>
          ) : (
            <button class="btn pri wide" disabled={busy} onClick={make}>{code ? 'Mã đã hết hạn, tạo mã mới' : busy ? 'Đang tạo mã…' : mode === 'kid' ? 'Tạo mã cho máy của bé' : 'Tạo mã cho máy của ông bà'}</button>
          )}
          {!!devices?.length && <button class="btn small wide ghostbtn" onClick={() => { setOpenLink(false); setCode(null); }}>Thôi, để sau</button>}
        </div>
      )}
    </section>
  );
}

const MODES: { key: ViewerMode; label: string; icon: string; desc: string }[] = [
  { key: 'senior', label: 'Ông bà', icon: '👵', desc: 'Chữ to, nút to, dễ bấm. Cảnh báo video đáng ngờ.' },
  { key: 'kid', label: 'Trẻ em', icon: '🧒', desc: `Chỉ kênh “${KIDS_CATEGORY}”, không tìm kiếm, giới hạn giờ xem.` },
];

function ModePicker({ value, onChange, disabled = false, compact = false }: { value: ViewerMode; onChange: (m: ViewerMode) => void; disabled?: boolean; compact?: boolean }) {
  return (
    <div class={'seg' + (compact ? '' : ' modes')} role="radiogroup" aria-label="Chế độ người xem">
      {MODES.map((m) => (
        <button key={m.key} role="radio" aria-checked={value === m.key} disabled={disabled} onClick={() => value !== m.key && onChange(m.key)}>
          <span class="mode-t"><span aria-hidden="true">{m.icon}</span> {m.label}</span>
          {!compact && <span class="mode-d">{m.desc}</span>}
        </button>
      ))}
    </div>
  );
}

const callLabel = (c: ViewerCall) => c.charAt(0).toUpperCase() + c.slice(1);

/** Con chọn app gọi người xem là gì ("Chào ông!", "Ông hiểu rồi"...) */
function CallPicker({ value, onChange, disabled = false }: { value: ViewerCall; onChange: (c: ViewerCall) => void; disabled?: boolean }) {
  return (
    <>
      <p class="lbl">Gọi người xem là:</p>
      <div class="seg wrap-seg call-seg" role="radiogroup" aria-label="Gọi người xem là">
        {VIEWER_CALLS.map((c) => (
          <button key={c} role="radio" aria-checked={value === c} disabled={disabled} onClick={() => value !== c && onChange(c)}>{callLabel(c)}</button>
        ))}
      </div>
    </>
  );
}

const minutesLabel = (m: number) => (m ? `${m} phút` : 'Không giới hạn');

/** Một máy đã nối: tên, chế độ người xem, giới hạn giờ cho bé */
function DeviceRow({ d, focus = false }: { d: LinkedDevice; focus?: boolean }) {
  const { api } = useApp();
  const [open, setOpen] = useState(focus);
  const ref = useRef<HTMLLIElement>(null);
  // Mở từ Tổng quan: mở sẵn phần sửa và cuộn tới máy này
  useEffect(() => { if (focus) { setOpen(true); requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'center' })); } }, [focus]);
  const [name, setName] = useState(d.name);
  const p = viewerOf(d.profile);
  const save = (patch: { name?: string; profile?: ViewerProfile }) =>
    api.setDeviceProfile(d.id, patch).then(() => toast('Đã lưu. Máy đó sẽ đổi lần tới mở app.')).catch((e) => toast(e.message));
  const icon = deviceIcon(d);
  const unlink = async () => {
    if (!confirm(`Ngắt kết nối “${d.name}”?\n\nMáy đó sẽ không xem được nữa cho tới khi nhập mã nối máy mới.`)) return;
    try { await api.unlinkDevice(d.id); toast(`Đã ngắt kết nối “${d.name}”.`); } catch (e: any) { toast(e.message); }
  };
  return (
    <li class={'devrow' + (focus ? ' focus' : '')} ref={ref}>
      <span class="avatar ph" aria-hidden="true">{icon}</span>
      <div>
        <div class="t">{d.name}</div>
        <div class="muted">
          {p.mode === 'kid' ? `Trẻ em · ${minutesLabel(p.minutesPerDay ?? 0)}/ngày` : `Ông bà · gọi là ${p.call ?? 'mẹ'}`}
        </div>
        <div class={'seen' + (quiet(d) || oldApp(d) ? ' bad' : '')}><span class="dot" aria-hidden="true" />{seenText(d)}</div>
        {oldApp(d) && <div class="muted warnt">Đang dùng bản app cũ. Trên máy đó, tắt hẳn app rồi mở lại để cập nhật.</div>}
      </div>
      <button class="btn small" aria-expanded={open} aria-label={open ? 'Xong' : `Sửa ${d.name}`} onClick={() => setOpen(!open)}>{open ? 'Xong' : 'Sửa'}</button>
      {open && (
        <div class="devedit">
          <label class="lbl" for={'dn-' + d.id}>Tên máy</label>
          <form class="ainline" onSubmit={(e) => { e.preventDefault(); if (name.trim() && name.trim() !== d.name) save({ name: name.trim() }); }}>
            <input id={'dn-' + d.id} value={name} maxLength={40} placeholder="Ví dụ: iPad của bé Na" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
            <button class="btn">Lưu</button>
          </form>
          <label class="lbl">Người xem</label>
          <ModePicker compact value={p.mode} onChange={(m) => save({ profile: m === 'kid' ? { mode: 'kid', minutesPerDay: DEFAULT_KID_MINUTES } : { mode: 'senior' } })} />
          {p.mode === 'senior' && <CallPicker value={p.call ?? 'mẹ'} onChange={(c) => save({ profile: { mode: 'senior', call: c } })} />}
          {p.mode === 'kid' && (
            <>
              <label class="lbl">Bé được xem mỗi ngày</label>
              <div class="seg wrap-seg" role="radiogroup" aria-label="Thời gian xem mỗi ngày">
                {KID_MINUTE_CHOICES.map((m) => (
                  <button key={m} role="radio" aria-checked={(p.minutesPerDay ?? 0) === m}
                    onClick={() => (p.minutesPerDay ?? 0) !== m && save({ profile: { mode: 'kid', minutesPerDay: m } })}>{minutesLabel(m)}</button>
                ))}
              </div>
            </>
          )}
          <p class="muted">Nối lúc {clock(d.linkedAt)}.</p>
          <button class="btn small danger" onClick={unlink}>Ngắt kết nối máy này</button>
        </div>
      )}
    </li>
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
      <label class="check"><input type="checkbox" checked={fam.settings?.notifyOnWarn !== false} onChange={toggle('notifyOnWarn')} /> Báo khi người xem mở video bị cảnh báo</label>
      <label class="check"><input type="checkbox" checked={fam.settings?.notifyOnAsk !== false} onChange={toggle('notifyOnAsk')} /> Báo khi có câu hỏi về một video</label>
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
      <label class="lbl" for="cname">Người xem gọi bạn là</label>
      <p class="muted">Dùng trong câu như “Video từ các kênh con đã chọn”.</p>
      <form class="ainline" onSubmit={(e) => { e.preventDefault(); api.updateFamily({ childName: name.trim().slice(0, 40) || 'Con' }).then(() => toast('Đã lưu.')); }}>
        <input id="cname" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <button class="btn">Lưu</button>
      </form>
      <p class="lbl">Chủ đề trên trang chủ</p>
      <p class="muted">Thứ tự ở đây là thứ tự người xem thấy. Chủ đề chưa có video sẽ tự ẩn.</p>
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
        <input aria-label="Chủ đề mới" placeholder="Chủ đề mới, ví dụ: Thể dục" value={cat} onInput={(e) => setCat((e.target as HTMLInputElement).value)} />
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
      <h2>Khi ông bà tìm kiếm</h2>
      <p class="muted">Với các chủ đề được đánh dấu, video từ kênh chưa duyệt có nhãn “⚠ Chưa duyệt” và xếp sau video của kênh tin cậy.</p>
      {STRICT_TOPICS.map((t) => (
        <label key={t.key} class="check">
          <input type="checkbox" checked={on.includes(t.key)} onChange={(e) => toggle(t.key, (e.target as HTMLInputElement).checked)} />
          <span><b>{t.label}</b><span class="muted desc">{t.hint}</span></span>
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
      <h2>Máy của ông bà</h2>
      <label class="check">
        <input type="checkbox" checked={fam.settings?.trustedOnly === true} onChange={(e) => set({ trustedOnly: (e.target as HTMLInputElement).checked })} />
        <span><b>Chỉ xem kênh đã duyệt</b><span class="muted desc">Ẩn ô tìm kiếm. Máy của ông bà chỉ có video từ các kênh tin cậy. Nên bật nếu ông bà dễ bấm nhầm.</span></span>
      </label>
      <p class="lbl">Cỡ chữ</p>
      <div class="seg" role="radiogroup" aria-label="Cỡ chữ trên máy của ông bà">
        {TEXT_SIZES.map((t) => (
          <button key={t.key} role="radio" aria-checked={size === t.key} style={{ fontSize: `${Math.round(15 * t.zoom)}px` }}
            onClick={() => size !== t.key && set({ textSize: t.key })}>{t.label}</button>
        ))}
      </div>
    </section>
  );
}
