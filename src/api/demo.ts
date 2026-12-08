import { OFFLINE_MSG } from '../lib/net.ts';
// Chế độ dùng thử: mọi thứ chạy ngay trong trình duyệt bằng dữ liệu mẫu, lưu vào localStorage.
// Đóng vai cả mẹ lẫn con trên cùng một máy để thử luồng "Hỏi con".
import { demoData, demoSearch } from '../../shared/demo.ts';
import { mixFeed } from '../../shared/feedMix.ts';
import { scoreVideo } from '../../shared/risk.ts';
import {
  channelCategories, isShort, notApproved, textSizeOf, viewerOf, channelFitsViewer, kidLocked, KIDS_CATEGORY, SENIOR, DEFAULT_CATEGORIES, DEFAULT_KEYWORDS, DEFAULT_SETTINGS, MAX_CATEGORIES_PER_CHANNEL,
  type BlockedChannel, type ChannelInfo, type Family, type HistoryEntry, type LinkedDevice, type Question,
  type TrustedChannel, type VideoInfo, type VideoItem, type ViewerProfile,
} from '../../shared/types.ts';
import type { Api, Role } from './types.ts';
import { applyTick, vnDay } from '../../functions/src/kidTime.ts';
import { enabledStrictTopics, markUnapproved, matchesQuery, rankForMom } from '../../shared/topics.ts';

interface State {
  role: Role;
  family: Family;
  trusted: TrustedChannel[];
  blocked: BlockedChannel[];
  questions: Question[];
  history: HistoryEntry[];
  devices: LinkedDevice[];
  linkCode?: { code: string; expiresAt: number; profile?: ViewerProfile };
  /** Máy đang dùng ở vai người xem (máy của mẹ hoặc máy của bé) */
  deviceId?: string;
}

const KEY = 'ytm-demo-v2';
/** Giả như gọi máy chủ: mất mạng thì báo lỗi như bản thật, để bản dùng thử cũng thấy được chế độ mất mạng */
const wait = (ms = 250) => new Promise((r, j) => setTimeout(() => (navigator.onLine === false ? j(new Error(OFFLINE_MSG)) : r(undefined)), ms));
const uid = () => Math.random().toString(36).slice(2, 10);

export function demoApi(): Api {
  const { channels, videos } = demoData();
  const chMap = new Map(channels.map((c) => [c.id, c]));

  const fresh = (): State => ({
    role: 'none',
    family: { id: 'demo', childUid: 'demo', childName: 'Con', categories: [...DEFAULT_CATEGORIES, KIDS_CATEGORY], keywords: DEFAULT_KEYWORDS, settings: DEFAULT_SETTINGS, createdAt: Date.now() },
    trusted: channels.filter((c) => c.trustedByDefault).map((c) => ({ id: c.id, title: c.title, handle: c.handle, categories: c.categories ?? [], addedAt: Date.now() })),
    blocked: [],
    questions: [],
    history: [],
    devices: [],
  });

  let s: State;
  // Dữ liệu cũ lưu một chủ đề / kênh: đổi sang danh sách chủ đề
  const load = (raw: string | null): State => {
    const st: State = { ...fresh(), ...JSON.parse(raw || '{}') };
    st.trusted = st.trusted.map((t) => ({ ...t, categories: channelCategories(t), category: undefined }));
    return st;
  };
  try { s = load(localStorage.getItem(KEY)); } catch { s = fresh(); }
  const subs = new Set<() => void>();
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* bộ nhớ bị chặn: vẫn chạy trong phiên này */ }
    subs.forEach((f) => f());
  };
  // Đồng bộ giữa 2 tab (một tab vai mẹ, một tab vai con)
  addEventListener('storage', (e: StorageEvent) => {
    if (e.key !== KEY) return;
    try { s = load(e.newValue); subs.forEach((f) => f()); } catch { /* bỏ qua */ }
  });
  const watchState = <T,>(pick: () => T, cb: (v: T) => void) => {
    const f = () => cb(pick());
    subs.add(f); f();
    return () => { subs.delete(f); };
  };

  const assess = (v: VideoInfo, ignoreTrust = false): VideoItem => {
    const trusted = new Set(ignoreTrust ? [] : s.trusted.map((t) => t.id));
    const risk = scoreVideo(v, chMap.get(v.channelId), {
      trusted, blocked: new Set(s.blocked.map((b) => b.id)), keywords: s.family.keywords, reportCount: 0,
    });
    return { ...v, categories: s.trusted.find((t) => t.id === v.channelId)?.categories, risk };
  };
  const findVideo = (id: string) => videos.find((v) => v.id === id);
  const viewer = (): ViewerProfile => (s.role === 'mom' ? viewerOf(s.devices.find((d) => d.id === s.deviceId)?.profile) : SENIOR);
  const kidUsed = () => {
    const w = s.devices.find((d) => d.id === s.deviceId)?.kidWatch;
    return w && w.day === vnDay(Date.now()) ? w.sec : 0;
  };
  const ensureKids = () => { if (!s.family.categories.includes(KIDS_CATEGORY)) s.family = { ...s.family, categories: [...s.family.categories, KIDS_CATEGORY] }; };

  const resolve = (input: string): ChannelInfo | undefined => {
    const q = input.trim().toLowerCase();
    return channels.find((c) => c.id.toLowerCase() === q || c.handle === q || c.handle === '@' + q || (q.length > 3 && (q.includes(c.handle!.slice(1)) || c.title.toLowerCase().includes(q))));
  };

  return {
    demo: true,
    session: async () => ({ role: s.role, familyId: 'demo', displayName: s.role === 'child' ? 'Con (dùng thử)' : undefined }),
    signInChild: async () => { await wait(); s.role = 'child'; save(); return { role: 'child', familyId: 'demo', displayName: 'Con (dùng thử)' }; },
    async linkMom(code) {
      await wait(400);
      if (!/^\d{6}$/.test(code)) throw new Error('Mã phải có 6 chữ số.');
      if (s.linkCode && s.linkCode.code !== code && s.linkCode.expiresAt > Date.now()) throw new Error('Mã không đúng hoặc đã hết hạn. Mẹ nhờ con tạo mã mới nhé.');
      s.role = 'mom';
      const profile = viewerOf(s.linkCode?.profile);
      const kid = profile.mode === 'kid';
      s.deviceId = kid ? 'demo-kid' : 'demo-mom';
      const name = kid ? 'Máy của bé (dùng thử)' : 'iPhone của mẹ (dùng thử)';
      s.devices = [...s.devices.filter((d) => d.id !== s.deviceId), { id: s.deviceId, name, profile, linkedAt: Date.now() }];
      s.linkCode = undefined;
      save();
      return { role: 'mom', familyId: 'demo' };
    },
    signOut: async () => { s.role = 'none'; save(); },

    async homeFeed(round = { seed: Math.floor(Math.random() * 2 ** 31), recent: [] as string[] }) {
      await wait();
      if (s.role === 'mom' && s.deviceId) {
        s.devices = s.devices.map((d) => (d.id === s.deviceId ? { ...d, lastSeenAt: Date.now(), appVersion: __BUILD_ID__ } : d));
        save();
      }
      const ids = new Set(s.trusted.map((t) => t.id));
      const list = videos.filter((v) => ids.has(v.channelId) && !isShort(v)).map((v) => assess(v)).filter((v) => v.risk.level !== 'HIDE');
      const me = viewer();
      const watched = s.role === 'mom' ? s.history.filter((h) => (h.deviceId ?? s.deviceId) === s.deviceId).map((h) => h.video.id) : [];
      const kidUsedSec = me.mode === 'kid' ? kidUsed() : undefined;
      return {
        ...(kidUsedSec !== undefined ? { kidUsedSec, kidDay: vnDay(Date.now()) } : {}),
        videos: mixFeed(list.filter((v) => channelFitsViewer(v.categories, me)), { seed: round.seed, recent: round.recent, watched, limit: 150 }), viewer: me, categories: s.family.categories, childName: s.family.childName,
        trustedOnly: s.family.settings?.trustedOnly === true, textSize: textSizeOf(s.family.settings?.textSize),
      };
    },
    async search(q) {
      await wait(500);
      const trustedIds = new Set(s.trusted.map((t) => t.id));
      const me = viewer();
      if (s.family.settings?.trustedOnly || me.mode === 'kid') {
        const list = videos.filter((v) => trustedIds.has(v.channelId) && !isShort(v)).map((v) => assess(v))
          .filter((v) => v.risk.level !== 'HIDE' && channelFitsViewer(v.categories, me) && matchesQuery(q, v));
        return { videos: rankForMom(list), hiddenCount: 0 };
      }
      const all = demoSearch(q, videos, channels).filter((v) => !isShort(v)).map((v) => assess(v));
      const visible = all.filter((v) => v.risk.level !== 'HIDE');
      const ids = new Set(visible.map((v) => v.id));
      const fromTrusted = videos.filter((v) => trustedIds.has(v.channelId) && !ids.has(v.id)).map((v) => assess(v))
        .filter((v) => v.risk.level !== 'HIDE' && matchesQuery(q, v));
      const marked = markUnapproved(visible, q, enabledStrictTopics(s.family.settings));
      return { videos: rankForMom([...fromTrusted, ...marked]).filter((v) => channelFitsViewer(v.categories, me)), hiddenCount: all.length - visible.length };
    },
    async kidTick(sec) {
      const me = viewer();
      if (s.role !== 'mom' || me.mode !== 'kid') throw new Error('Máy này không phải máy của bé.');
      const next = applyTick(s.devices.find((d) => d.id === s.deviceId)?.kidWatch, Date.now(), sec);
      s.devices = s.devices.map((d) => (d.id === s.deviceId ? { ...d, kidWatch: next } : d));
      save();
      return { usedSec: next.sec, day: next.day, minutesPerDay: me.minutesPerDay ?? 0 };
    },
    async watch(id) {
      await wait(150);
      const me = viewer();
      if (me.mode === 'kid' && me.minutesPerDay && kidUsed() >= me.minutesPerDay * 60) return { video: null, timeUp: true, kidUsedSec: kidUsed(), kidDay: vnDay(Date.now()) };
      const v = findVideo(id);
      if (!v) return { video: null };
      const [marked] = markUnapproved([assess(v)], '', enabledStrictTopics(s.family.settings));
      const item = viewer().mode === 'kid' ? kidLocked(marked) : s.family.settings?.trustedOnly ? notApproved(marked) : marked;
      if (s.role === 'mom' && item.risk.level !== 'HIDE' && !s.history.some((h) => h.video.id === id && (h.deviceId ?? s.deviceId) === s.deviceId && h.watchedAt > Date.now() - 6 * 3_600_000)) {
        s.history = [{ id: uid(), video: item, watchedAt: Date.now(), deviceId: s.deviceId }, ...s.history].slice(0, 150);
        save();
      }
      return { video: item };
    },
    async channelPage(id) {
      await wait(300);
      const ch = chMap.get(id);
      if (!ch) throw new Error('Không tìm thấy kênh này.');
      const blocked = s.blocked.some((b) => b.id === id);
      const trusted = !blocked && s.trusted.some((t) => t.id === id);
      if (blocked) return { channel: ch, trusted, blocked, videos: [], hiddenCount: 0 };
      const me = viewer();
      if (me.mode === 'kid' && !(trusted && channelFitsViewer(s.trusted.find((t) => t.id === id)?.categories, me))) {
        return { channel: ch, trusted, blocked, locked: true, videos: [], hiddenCount: 0 };
      }
      if (!trusted && s.family.settings?.trustedOnly) return { channel: ch, trusted, blocked, locked: true, videos: [], hiddenCount: 0 };
      const all = videos.filter((v) => v.channelId === id && !isShort(v)).map((v) => assess(v));
      const visible = all.filter((v) => v.risk.level !== 'HIDE');
      return {
        channel: ch, trusted, blocked,
        videos: markUnapproved(visible, '', enabledStrictTopics(s.family.settings)).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)),
        hiddenCount: all.length - visible.length,
      };
    },
    async ask(id) {
      await wait(400);
      if (viewer().mode === 'kid') throw new Error('Máy của bé chưa hỏi được.');
      const v = findVideo(id);
      if (!v || s.questions.some((q) => q.video.id === id && q.status === 'pending')) return;
      s.questions = [{ id: uid(), video: assess(v), status: 'pending', momUnseen: false, createdAt: Date.now() }, ...s.questions];
      save();
    },
    onAnswers: (cb) => watchState(() => s.questions.filter((q) => q.momUnseen), cb),
    ackAnswer: async (qid) => { s.questions = s.questions.map((q) => (q.id === qid ? { ...q, momUnseen: false } : q)); save(); },

    onFamily: (cb) => watchState(() => s.family, cb),
    onQuestions: (cb) => watchState(() => s.questions, cb),
    onHistory: (cb) => watchState(() => s.history, cb),
    onTrusted: (cb) => watchState(() => s.trusted, cb),
    onBlocked: (cb) => watchState(() => s.blocked, cb),
    onDevices: (cb) => watchState(() => s.devices, cb),
    async answer(qid, verdict, block, trust = false) {
      await wait();
      const q = s.questions.find((x) => x.id === qid);
      if (!q) return;
      const trustNow = verdict === 'safe' && trust;
      s.questions = s.questions.map((x) => (x.id === qid ? { ...x, status: verdict, momUnseen: true, answeredAt: Date.now(), blockedChannel: block, trustedChannel: trustNow } : x));
      if (block) blockLocal(q.video.channelId);
      if (trustNow && !s.trusted.some((t) => t.id === q.video.channelId)) {
        const ch = chMap.get(q.video.channelId);
        s.blocked = s.blocked.filter((b) => b.id !== q.video.channelId);
        s.trusted = [...s.trusted, { id: q.video.channelId, title: ch?.title ?? q.video.channelTitle, handle: ch?.handle, categories: [], addedAt: Date.now() }];
      }
      save();
    },
    async previewChannel(input) {
      await wait(500);
      const ch = resolve(input);
      if (!ch) throw new Error('Không tìm thấy kênh này. Ở chế độ dùng thử, hãy thử @bepnhalan, @meohaycuocsong hoặc @suckhoevang247.');
      const list = videos.filter((v) => v.channelId === ch.id).slice(0, 6).map((v) => assess(v, true));
      return { channel: { ...ch, subscriberCount: Math.round((ch.videoCount ?? 0) * 137) }, videos: list };
    },
    async addTrusted(id, categories) {
      const ch = chMap.get(id);
      if (!ch) return;
      s.blocked = s.blocked.filter((b) => b.id !== id);
      s.trusted = [...s.trusted.filter((t) => t.id !== id), { id, title: ch.title, handle: ch.handle, categories: categories.slice(0, MAX_CATEGORIES_PER_CHANNEL), addedAt: Date.now() }];
      save();
    },
    setTrustedCategories: async (id, categories) => {
      s.trusted = s.trusted.map((t) => (t.id === id ? { ...t, categories: categories.slice(0, MAX_CATEGORIES_PER_CHANNEL) } : t));
      save();
    },
    removeTrusted: async (id) => { s.trusted = s.trusted.filter((t) => t.id !== id); save(); },
    block: async (id) => { blockLocal(id); save(); },
    unblock: async (id) => { s.blocked = s.blocked.filter((b) => b.id !== id); save(); },
    updateFamily: async (patch) => { s.family = { ...s.family, ...patch }; save(); },
    async createLinkCode(profile) {
      await wait();
      const p = viewerOf(profile);
      if (p.mode === 'kid') ensureKids();
      s.linkCode = { code: String(Math.floor(Math.random() * 1e6)).padStart(6, '0'), expiresAt: Date.now() + 10 * 60_000, profile: p };
      save();
      return { code: s.linkCode.code, expiresAt: s.linkCode.expiresAt };
    },
    async setDeviceProfile(id, patch) {
      await wait(150);
      const p = patch.profile && viewerOf(patch.profile);
      if (p?.mode === 'kid') ensureKids();
      s.devices = s.devices.map((d) => (d.id !== id ? d : {
        ...d, ...(p ? { profile: p } : {}), ...(patch.name?.trim() ? { name: patch.name.trim().slice(0, 40) } : {}),
      }));
      save();
    },
    unlinkDevice: async (id) => { s.devices = s.devices.filter((d) => d.id !== id); save(); },
    pushState: async () => 'unsupported',
    enablePush: async () => 'unsupported',
  };

  function blockLocal(id: string) {
    const ch = chMap.get(id);
    s.trusted = s.trusted.filter((t) => t.id !== id);
    s.blocked = [{ id, title: ch?.title ?? id, handle: ch?.handle, blockedAt: Date.now() }, ...s.blocked.filter((b) => b.id !== id)];
  }
}
