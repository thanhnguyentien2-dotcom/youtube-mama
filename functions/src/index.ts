// Cloud Functions cho "YouTube của Mẹ".
// Một hàm callable duy nhất `api` nhận { action, ...dữ liệu } để giảm số lần khởi động lạnh.
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { randomInt } from 'node:crypto';
import {
  DEFAULT_CATEGORIES, DEFAULT_KEYWORDS, DEFAULT_SETTINGS,
  type ChannelInfo, type Family, type VideoInfo, type VideoItem,
} from '../../shared/types.ts';
import { needsLlm, scoreVideo } from '../../shared/risk.ts';
import { demoData } from '../../shared/demo.ts';
import { demoSource, youtubeSource, type Source } from './source.ts';
import { analyze } from './gemini.ts';
import { notifyChild } from './push.ts';

initializeApp();
const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });

// Đặt giá trị trong Secret Manager. Đặt YOUTUBE_API_KEY = "demo" để chạy bằng dữ liệu mẫu.
const YOUTUBE_API_KEY = defineSecret('YOUTUBE_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const REGION = 'asia-southeast1';
const MAX_SEARCHES_PER_DAY = 60;
const LINK_CODE_TTL = 10 * 60_000;

type Role = 'child' | 'mom';
interface Caller { uid: string; familyId: string; role: Role }

const fam = (fid: string) => db.collection('families').doc(fid);

function getSource(): Source {
  const key = (YOUTUBE_API_KEY.value() || '').trim();
  return !key || key.toLowerCase() === 'demo' ? demoSource() : youtubeSource(key);
}
function geminiKey(): string | undefined {
  const k = (GEMINI_API_KEY.value() || '').trim();
  return k && k.toLowerCase() !== 'demo' ? k : undefined;
}

function requireAuth(req: CallableRequest): { uid: string; anonymous: boolean } {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  return { uid: req.auth.uid, anonymous: req.auth.token.firebase?.sign_in_provider === 'anonymous' };
}

async function caller(req: CallableRequest, role?: Role): Promise<Caller> {
  const { uid } = requireAuth(req);
  const m = await db.collection('members').doc(uid).get();
  if (!m.exists) throw new HttpsError('permission-denied', 'Máy này chưa được nối với gia đình nào.');
  const c = { uid, familyId: m.get('familyId') as string, role: m.get('role') as Role };
  if (role && c.role !== role) throw new HttpsError('permission-denied', 'Chỉ người con mới làm được việc này.');
  return c;
}

const str = (v: unknown, max = 200) => {
  if (typeof v !== 'string' || !v.trim()) throw new HttpsError('invalid-argument', 'Thiếu dữ liệu.');
  return v.trim().slice(0, max);
};
const videoIdOf = (v: unknown) => {
  const s = str(v, 20);
  if (!/^[\w-]{5,20}$/.test(s)) throw new HttpsError('invalid-argument', 'Mã video không đúng.');
  return s;
};

// ---------- Chấm điểm một loạt video theo cấu hình của gia đình ----------
interface FamilyCtx { family: Family; trusted: Map<string, { category: string }>; blocked: Set<string> }

async function familyCtx(fid: string): Promise<FamilyCtx> {
  const [f, t, b] = await Promise.all([fam(fid).get(), fam(fid).collection('trusted').get(), fam(fid).collection('blocked').get()]);
  if (!f.exists) throw new HttpsError('not-found', 'Không tìm thấy gia đình.');
  return {
    family: { id: f.id, ...(f.data() as Omit<Family, 'id'>) },
    trusted: new Map(t.docs.map((d) => [d.id, { category: d.get('category') as string }])),
    blocked: new Set(b.docs.map((d) => d.id)),
  };
}

async function reportCounts(channelIds: string[]): Promise<Map<string, number>> {
  const ids = [...new Set(channelIds)];
  if (!ids.length) return new Map();
  const snaps = await db.getAll(...ids.map((id) => db.collection('channelReports').doc(id)));
  return new Map(snaps.map((s) => [s.id, (s.get('families') as string[] | undefined)?.length ?? 0]));
}

async function assess(src: Source, videos: VideoInfo[], ctx: FamilyCtx, useLlm = true): Promise<VideoItem[]> {
  const chIds = [...new Set(videos.map((v) => v.channelId))];
  const [channels, reports] = await Promise.all([src.channels(chIds), reportCounts(chIds)]);
  const rc = (id: string) => ({
    trusted: new Set(ctx.trusted.keys()), blocked: ctx.blocked,
    keywords: ctx.family.keywords?.length ? ctx.family.keywords : DEFAULT_KEYWORDS,
    reportCount: reports.get(id) ?? 0,
  });
  const first = videos.map((v) => ({ v, ch: channels.get(v.channelId), r: scoreVideo(v, channels.get(v.channelId), rc(v.channelId)) }));
  const llm = useLlm ? await analyze(first.filter((x) => needsLlm(x.r)).map((x) => x.v), geminiKey()) : new Map();
  return first.map(({ v, ch, r }) => {
    const risk = llm.has(v.id) ? scoreVideo(v, ch, rc(v.channelId), llm.get(v.id)) : r;
    return { ...v, category: ctx.trusted.get(v.channelId)?.category, risk };
  });
}

/** Bản gọn để lưu vào câu hỏi / lịch sử */
const slim = (v: VideoItem): VideoItem => ({ ...v, description: v.description.slice(0, 300) });

// ---------- Các hành động ----------
const actions: Record<string, (req: CallableRequest<any>) => Promise<unknown>> = {
  /** Con đăng nhập Google lần đầu: tạo gia đình */
  async setupFamily(req) {
    const { uid, anonymous } = requireAuth(req);
    if (anonymous) throw new HttpsError('permission-denied', 'Người con cần đăng nhập bằng Google.');
    const member = await db.collection('members').doc(uid).get();
    if (member.exists && member.get('role') === 'mom') throw new HttpsError('failed-precondition', 'Tài khoản này đang là máy của mẹ.');
    const ref = fam(uid);
    if (!(await ref.get()).exists) {
      const name = String(req.auth!.token.name || 'Con').split(' ').pop() || 'Con';
      const batch = db.batch();
      batch.set(ref, {
        childUid: uid, childName: name, categories: DEFAULT_CATEGORIES, keywords: DEFAULT_KEYWORDS,
        settings: DEFAULT_SETTINGS, createdAt: Date.now(),
      });
      batch.set(db.collection('members').doc(uid), { familyId: uid, role: 'child', createdAt: Date.now() });
      // Chế độ mẫu: thêm sẵn vài kênh tin cậy để thấy giao diện
      if (getSource().demo) {
        for (const c of demoData().channels.filter((c) => c.trustedByDefault)) {
          batch.set(ref.collection('trusted').doc(c.id), { title: c.title, handle: c.handle, category: c.category, addedAt: Date.now() });
        }
      }
      await batch.commit();
    }
    return { familyId: uid, role: 'child' };
  },

  async createLinkCode(req) {
    const c = await caller(req, 'child');
    let code = '';
    for (let i = 0; i < 10; i++) {
      code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const ok = await db.runTransaction(async (tx) => {
        const ref = db.collection('linkCodes').doc(code);
        const s = await tx.get(ref);
        if (s.exists && s.get('expireAt') > Date.now()) return false;
        tx.set(ref, { familyId: c.familyId, expireAt: Date.now() + LINK_CODE_TTL, createdAt: Date.now() });
        return true;
      });
      if (ok) return { code, expiresAt: Date.now() + LINK_CODE_TTL };
    }
    throw new HttpsError('unavailable', 'Không tạo được mã, thử lại nhé.');
  },

  /** Máy của mẹ (đăng nhập ẩn danh) nhập mã 6 số */
  async redeemLinkCode(req) {
    const { uid } = requireAuth(req);
    const code = String(req.data?.code ?? '').replace(/\D/g, '');
    const attemptsRef = db.collection('linkAttempts').doc(uid);
    const att = await attemptsRef.get();
    const recent = ((att.get('times') as number[] | undefined) ?? []).filter((t) => t > Date.now() - 3_600_000);
    if (recent.length >= 10) throw new HttpsError('resource-exhausted', 'Nhập sai nhiều lần quá. Mẹ đợi một lúc rồi thử lại nhé.');
    const ref = db.collection('linkCodes').doc(code.padStart(6, '0').slice(0, 6));
    const result = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (code.length !== 6 || !s.exists || s.get('expireAt') < Date.now()) return null;
      const familyId = s.get('familyId') as string;
      const name = String(req.data?.deviceName ?? 'Điện thoại của mẹ').slice(0, 60);
      tx.set(db.collection('members').doc(uid), { familyId, role: 'mom', createdAt: Date.now() });
      tx.set(fam(familyId).collection('devices').doc(uid), { name, linkedAt: Date.now() });
      tx.delete(ref);
      return familyId;
    });
    if (!result) {
      await attemptsRef.set({ times: [...recent, Date.now()] });
      throw new HttpsError('not-found', 'Mã không đúng hoặc đã hết hạn. Mẹ nhờ con tạo mã mới nhé.');
    }
    return { familyId: result, role: 'mom' };
  },

  async unlinkDevice(req) {
    const c = await caller(req, 'child');
    const deviceId = str(req.data?.deviceId, 128);
    const m = await db.collection('members').doc(deviceId).get();
    const batch = db.batch();
    if (m.exists && m.get('familyId') === c.familyId && m.get('role') === 'mom') batch.delete(m.ref);
    batch.delete(fam(c.familyId).collection('devices').doc(deviceId));
    await batch.commit();
    return { ok: true };
  },

  /** Trang chủ của mẹ: video mới nhất từ các kênh tin cậy */
  async homeFeed(req) {
    const c = await caller(req);
    const src = getSource();
    const ctx = await familyCtx(c.familyId);
    const trustedIds = [...ctx.trusted.keys()].filter((id) => !ctx.blocked.has(id));
    const channels = await src.channels(trustedIds);
    const perChannel = await Promise.all([...channels.values()].map((ch) => src.uploads(ch, 10).catch(() => [] as string[])));
    const ids = perChannel.flat();
    const videos = [...(await src.videos(ids)).values()].filter((v) => v.embeddable !== false);
    const items = (await assess(src, videos, ctx, false)).filter((v) => v.risk.level !== 'HIDE');
    items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    if (c.role === 'mom') fam(c.familyId).collection('devices').doc(c.uid).set({ lastSeenAt: Date.now() }, { merge: true }).catch(() => {});
    return {
      videos: items.slice(0, 80),
      categories: ctx.family.categories ?? DEFAULT_CATEGORIES,
      childName: ctx.family.childName,
      demo: src.demo,
    };
  },

  async search(req) {
    const c = await caller(req);
    const q = str(req.data?.q, 100);
    const src = getSource();
    if (!src.demo) {
      const day = new Date().toISOString().slice(0, 10);
      const usage = fam(c.familyId).collection('usage').doc(day);
      const n = await db.runTransaction(async (tx) => {
        const s = await tx.get(usage);
        const count = (s.get('searches') as number | undefined) ?? 0;
        tx.set(usage, { searches: count + 1 }, { merge: true });
        return count;
      });
      if (n >= MAX_SEARCHES_PER_DAY) throw new HttpsError('resource-exhausted', 'Hôm nay mẹ tìm nhiều quá rồi. Mẹ xem video ở trang chủ nhé, mai tìm tiếp.');
    }
    const [ctx, ids] = await Promise.all([familyCtx(c.familyId), src.search(q)]);
    const vmap = await src.videos(ids);
    const videos = ids.map((id) => vmap.get(id)).filter((v): v is VideoInfo => !!v && v.embeddable !== false);
    const items = await assess(src, videos, ctx, true);
    const visible = items.filter((v) => v.risk.level !== 'HIDE');
    return { videos: visible, hiddenCount: items.length - visible.length, demo: src.demo };
  },

  /** Mẹ mở một video: trả về mức rủi ro, ghi lịch sử, báo con nếu bị cảnh báo */
  async watch(req) {
    const c = await caller(req);
    const id = videoIdOf(req.data?.videoId);
    const src = getSource();
    const [ctx, vmap] = await Promise.all([familyCtx(c.familyId), src.videos([id])]);
    const v = vmap.get(id);
    if (!v || v.embeddable === false) return { video: null };
    const [item] = await assess(src, [v], ctx, true);
    if (c.role === 'mom' && item.risk.level !== 'HIDE') {
      const hist = fam(c.familyId).collection('history');
      const recent = await hist.where('videoId', '==', id).where('watchedAt', '>', Date.now() - 6 * 3_600_000).limit(1).get();
      if (recent.empty) {
        await hist.add({ videoId: id, video: slim(item), watchedAt: Date.now() });
        if (item.risk.level === 'WARN' && ctx.family.settings?.notifyOnWarn !== false) {
          await notifyChild(c.familyId, { title: '⚠ Mẹ đang xem video bị cảnh báo', body: item.title, link: '/#/con/lich-su' });
        }
      }
    }
    return { video: item };
  },

  /** Mẹ bấm "Hỏi con video này" */
  async ask(req) {
    const c = await caller(req);
    const id = videoIdOf(req.data?.videoId);
    const qs = fam(c.familyId).collection('questions');
    const existing = await qs.where('videoId', '==', id).where('status', '==', 'pending').limit(1).get();
    if (!existing.empty) return { questionId: existing.docs[0].id, duplicate: true };
    const src = getSource();
    const [ctx, vmap] = await Promise.all([familyCtx(c.familyId), src.videos([id])]);
    const v = vmap.get(id);
    if (!v) throw new HttpsError('not-found', 'Không tìm thấy video.');
    const [item] = await assess(src, [v], ctx, true);
    const ref = await qs.add({ videoId: id, video: slim(item), status: 'pending', momUnseen: false, createdAt: Date.now(), askedBy: c.uid });
    if (ctx.family.settings?.notifyOnAsk !== false) {
      await notifyChild(c.familyId, { title: '🙋 Mẹ hỏi về một video', body: item.title, link: '/#/con' });
    }
    return { questionId: ref.id };
  },

  async ackAnswer(req) {
    const c = await caller(req);
    const qid = str(req.data?.questionId, 64);
    await fam(c.familyId).collection('questions').doc(qid).update({ momUnseen: false });
    return { ok: true };
  },

  /** Con trả lời: an toàn / đừng tin / đừng tin + chặn kênh */
  async answer(req) {
    const c = await caller(req, 'child');
    const qid = str(req.data?.questionId, 64);
    const verdict = req.data?.verdict === 'safe' ? 'safe' : 'unsafe';
    const block = verdict === 'unsafe' && req.data?.block === true;
    const ref = fam(c.familyId).collection('questions').doc(qid);
    const q = await ref.get();
    if (!q.exists) throw new HttpsError('not-found', 'Không tìm thấy câu hỏi.');
    await ref.update({ status: verdict, momUnseen: true, answeredAt: Date.now(), blockedChannel: block });
    if (block) {
      const v = q.get('video') as VideoItem;
      await blockChannel(c.familyId, { id: v.channelId, title: v.channelTitle });
    }
    return { ok: true };
  },

  /** Con dán @handle hoặc link kênh: xem trước kênh và vài video mới */
  async previewChannel(req) {
    const c = await caller(req, 'child');
    const input = str(req.data?.input, 300);
    const src = getSource();
    const id = await src.resolveChannel(input);
    if (!id) throw new HttpsError('not-found', 'Không tìm thấy kênh này. Thử dán link kênh hoặc @tên kênh.');
    const ch = (await src.channels([id])).get(id);
    if (!ch) throw new HttpsError('not-found', 'Không tìm thấy kênh này.');
    const ids = await src.uploads(ch, 6);
    const ctx = await familyCtx(c.familyId);
    const videos = await assess(src, [...(await src.videos(ids)).values()], ctx, false);
    return { channel: ch, videos };
  },

  async addTrusted(req) {
    const c = await caller(req, 'child');
    const id = str(req.data?.channelId, 64);
    const category = str(req.data?.category ?? 'Khác', 40);
    const ch = (await getSource().channels([id])).get(id);
    if (!ch) throw new HttpsError('not-found', 'Không tìm thấy kênh.');
    const batch = db.batch();
    batch.set(fam(c.familyId).collection('trusted').doc(id), { title: ch.title, handle: ch.handle, thumb: ch.thumb, category, addedAt: Date.now() });
    batch.delete(fam(c.familyId).collection('blocked').doc(id));
    await batch.commit();
    return { ok: true };
  },

  async block(req) {
    const c = await caller(req, 'child');
    const id = str(req.data?.channelId, 64);
    const ch = (await getSource().channels([id])).get(id);
    await blockChannel(c.familyId, ch ?? { id, title: String(req.data?.title ?? id) });
    return { ok: true };
  },

  async unblock(req) {
    const c = await caller(req, 'child');
    const id = str(req.data?.channelId, 64);
    await fam(c.familyId).collection('blocked').doc(id).delete();
    await db.collection('channelReports').doc(id).set({ families: FieldValue.arrayRemove(c.familyId) }, { merge: true });
    return { ok: true };
  },
};

/** Chặn kênh cho gia đình này và ghi vào danh sách báo xấu chung (≥3 gia đình thì ẩn với mọi nhà). */
async function blockChannel(fid: string, ch: Pick<ChannelInfo, 'id' | 'title' | 'handle' | 'thumb'>) {
  const batch = db.batch();
  batch.set(fam(fid).collection('blocked').doc(ch.id), { title: ch.title, handle: ch.handle, thumb: ch.thumb, blockedAt: Date.now() });
  batch.delete(fam(fid).collection('trusted').doc(ch.id));
  batch.set(db.collection('channelReports').doc(ch.id), { title: ch.title, families: FieldValue.arrayUnion(fid), updatedAt: Date.now() }, { merge: true });
  await batch.commit();
}

export const api = onCall(
  { region: REGION, secrets: [YOUTUBE_API_KEY, GEMINI_API_KEY], memory: '512MiB', timeoutSeconds: 60, maxInstances: 10 },
  async (req) => {
    const action = actions[String(req.data?.action)];
    if (!action) throw new HttpsError('invalid-argument', 'Không rõ yêu cầu.');
    return action(req);
  },
);
