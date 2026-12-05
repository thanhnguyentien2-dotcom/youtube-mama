// Chế độ dùng thử: mọi thứ chạy ngay trong trình duyệt bằng dữ liệu mẫu, lưu vào localStorage.
// Đóng vai cả mẹ lẫn con trên cùng một máy để thử luồng "Hỏi con".
import { demoData, demoSearch } from '../../shared/demo.ts';
import { scoreVideo } from '../../shared/risk.ts';
import {
  channelCategories, isShort, notApproved, textSizeOf, DEFAULT_CATEGORIES, DEFAULT_KEYWORDS, DEFAULT_SETTINGS, MAX_CATEGORIES_PER_CHANNEL,
  type BlockedChannel, type ChannelInfo, type Family, type HistoryEntry, type LinkedDevice, type Question,
  type TrustedChannel, type VideoInfo, type VideoItem,
} from '../../shared/types.ts';
import type { Api, Role } from './types.ts';
import { enabledStrictTopics, markUnapproved, matchesQuery, rankForMom } from '../../shared/topics.ts';

interface State {
  role: Role;
  family: Family;
  trusted: TrustedChannel[];
  blocked: BlockedChannel[];
  questions: Question[];
  history: HistoryEntry[];
  devices: LinkedDevice[];
  linkCode?: { code: string; expiresAt: number };
}

const KEY = 'ytm-demo-v1';
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);

export function demoApi(): Api {
  const { channels, videos } = demoData();
  const chMap = new Map(channels.map((c) => [c.id, c]));

  const fresh = (): State => ({
    role: 'none',
    family: { id: 'demo', childUid: 'demo', childName: 'Con', categories: DEFAULT_CATEGORIES, keywords: DEFAULT_KEYWORDS, settings: DEFAULT_SETTINGS, createdAt: Date.now() },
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
      s.devices = [...s.devices.filter((d) => d.id !== 'demo-mom'), { id: 'demo-mom', name: 'iPhone của mẹ (dùng thử)', linkedAt: Date.now() }];
      s.linkCode = undefined;
      save();
      return { role: 'mom', familyId: 'demo' };
    },
    signOut: async () => { s.role = 'none'; save(); },

    async homeFeed() {
      await wait();
      const ids = new Set(s.trusted.map((t) => t.id));
      const list = videos.filter((v) => ids.has(v.channelId) && !isShort(v)).map((v) => assess(v)).filter((v) => v.risk.level !== 'HIDE')
        .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
      return {
        videos: list, categories: s.family.categories, childName: s.family.childName,
        trustedOnly: s.family.settings?.trustedOnly === true, textSize: textSizeOf(s.family.settings?.textSize),
      };
    },
    async search(q) {
      await wait(500);
      const trustedIds = new Set(s.trusted.map((t) => t.id));
      if (s.family.settings?.trustedOnly) {
        const list = videos.filter((v) => trustedIds.has(v.channelId) && !isShort(v)).map((v) => assess(v))
          .filter((v) => v.risk.level !== 'HIDE' && matchesQuery(q, v));
        return { videos: rankForMom(list), hiddenCount: 0 };
      }
      const all = demoSearch(q, videos, channels).filter((v) => !isShort(v)).map((v) => assess(v));
      const visible = all.filter((v) => v.risk.level !== 'HIDE');
      const ids = new Set(visible.map((v) => v.id));
      const fromTrusted = videos.filter((v) => trustedIds.has(v.channelId) && !ids.has(v.id)).map((v) => assess(v))
        .filter((v) => v.risk.level !== 'HIDE' && matchesQuery(q, v));
      const marked = markUnapproved(visible, q, enabledStrictTopics(s.family.settings));
      return { videos: rankForMom([...fromTrusted, ...marked]), hiddenCount: all.length - visible.length };
    },
    async watch(id) {
      await wait(150);
      const v = findVideo(id);
      if (!v) return null;
      const [marked] = markUnapproved([assess(v)], '', enabledStrictTopics(s.family.settings));
      const item = s.family.settings?.trustedOnly ? notApproved(marked) : marked;
      if (s.role === 'mom' && item.risk.level !== 'HIDE' && !s.history.some((h) => h.video.id === id && h.watchedAt > Date.now() - 6 * 3_600_000)) {
        s.history = [{ id: uid(), video: item, watchedAt: Date.now() }, ...s.history].slice(0, 150);
        save();
      }
      return item;
    },
    async channelPage(id) {
      await wait(300);
      const ch = chMap.get(id);
      if (!ch) throw new Error('Không tìm thấy kênh này.');
      const blocked = s.blocked.some((b) => b.id === id);
      const trusted = !blocked && s.trusted.some((t) => t.id === id);
      if (blocked) return { channel: ch, trusted, blocked, videos: [], hiddenCount: 0 };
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
    async createLinkCode() {
      await wait();
      s.linkCode = { code: String(Math.floor(Math.random() * 1e6)).padStart(6, '0'), expiresAt: Date.now() + 10 * 60_000 };
      save();
      return s.linkCode;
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
