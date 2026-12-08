// Cloud Functions cho "YouTube Mama".
// Một hàm callable duy nhất `api` nhận { action, ...dữ liệu } để giảm số lần khởi động lạnh.
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { randomInt } from 'node:crypto';
import {
  channelCategories, isShort, DEFAULT_CATEGORIES, DEFAULT_KEYWORDS, DEFAULT_SETTINGS, MAX_CATEGORIES_PER_CHANNEL,
  textSizeOf, notApproved, viewerOf, channelFitsViewer, kidLocked, KIDS_CATEGORY, SENIOR,
  type ViewerProfile, type ChannelInfo, type Family, type VideoInfo, type VideoItem,
} from '../../shared/types.ts';
import { needsLlm, scoreVideo } from '../../shared/risk.ts';
import { enabledStrictTopics, markUnapproved, matchesQuery, rankForMom } from '../../shared/topics.ts';
import { demoData } from '../../shared/demo.ts';
import { mixFeed, newSeed } from '../../shared/feedMix.ts';
import { demoSource, youtubeSource, type Source } from './source.ts';
import { analyze } from './gemini.ts';
import { notifyChild } from './push.ts';
import * as logger from 'firebase-functions/logger';
import { applyTick, vnDay, type KidWatch } from './kidTime.ts';
import { clientIp, DAY, guarded, HOUR_MS, limit, MINUTE, singleFlight, tryConsume, used } from './guard.ts';

initializeApp();
const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });

// Đặt giá trị trong Secret Manager. Đặt YOUTUBE_API_KEY = "demo" để chạy bằng dữ liệu mẫu.
const YOUTUBE_API_KEY = defineSecret('YOUTUBE_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const REGION = 'asia-southeast1';
const MAX_SEARCHES_PER_DAY = 60;
const LINK_CODE_TTL = 10 * 60_000;
const MAX_TRUSTED_CHANNELS = 60;
const MAX_PENDING_QUESTIONS = 30;
// Chống dò mã nối máy 6 số: giới hạn theo máy, theo IP và tổng toàn hệ thống.
const REDEEM_FAIL_PER_UID_HOUR = 10;
const REDEEM_PER_IP_HOUR = 20;
const REDEEM_FAIL_GLOBAL_HOUR = 100;

type Role = 'child' | 'mom';
interface Caller { uid: string; familyId: string; role: Role }

const fam = (fid: string) => db.collection('families').doc(fid);

/** Hồ sơ người xem của máy đang gọi. Người con xem thử thì như người lớn tuổi. */
async function viewerProfile(c: Caller): Promise<ViewerProfile> {
  if (c.role !== 'mom') return SENIOR;
  const d = await fam(c.familyId).collection('devices').doc(c.uid).get();
  return viewerOf(d.get('profile'));
}

/** Có máy ở chế độ Trẻ em thì thêm chủ đề "Thiếu nhi" để con gắn cho kênh. */
async function ensureKidsCategory(fid: string) {
  await fam(fid).update({ categories: FieldValue.arrayUnion(KIDS_CATEGORY) }).catch(() => {});
}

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
/** Mã kênh / câu hỏi / thiết bị: chỉ chữ, số, gạch ngang, gạch dưới */
const idOf = (v: unknown, max = 128) => {
  const s = str(v, max);
  if (!/^[\w-]+$/.test(s)) throw new HttpsError('invalid-argument', 'Mã không đúng.');
  return s;
};
/** Danh sách chủ đề con gửi lên: chuỗi ngắn, không trùng, tối đa MAX_CATEGORIES_PER_CHANNEL. */
const categoriesOf = (v: unknown): string[] => {
  const list = (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).slice(0, 50)
    .filter((c): c is string => typeof c === 'string').map((c) => c.trim().slice(0, 40)).filter(Boolean);
  return [...new Set(list)].slice(0, MAX_CATEGORIES_PER_CHANNEL);
};
const videoIdOf = (v: unknown) => {
  const s = str(v, 20);
  if (!/^[\w-]{5,20}$/.test(s)) throw new HttpsError('invalid-argument', 'Mã video không đúng.');
  return s;
};

// ---------- Chấm điểm một loạt video theo cấu hình của gia đình ----------
interface FamilyCtx { family: Family; trusted: Map<string, { categories: string[] }>; blocked: Set<string> }

async function familyCtx(fid: string): Promise<FamilyCtx> {
  const [f, t, b] = await Promise.all([fam(fid).get(), fam(fid).collection('trusted').get(), fam(fid).collection('blocked').get()]);
  if (!f.exists) throw new HttpsError('not-found', 'Không tìm thấy gia đình.');
  return {
    family: { id: f.id, ...(f.data() as Omit<Family, 'id'>) },
    trusted: new Map(t.docs.map((d) => [d.id, { categories: channelCategories(d.data()) }])),
    blocked: new Set(b.docs.map((d) => d.id)),
  };
}

async function reportCounts(channelIds: string[]): Promise<Map<string, number>> {
  const ids = [...new Set(channelIds)];
  if (!ids.length) return new Map();
  const snaps = await db.getAll(...ids.map((id) => db.collection('channelReports').doc(id)));
  return new Map(snaps.map((s) => [s.id, (s.get('families') as string[] | undefined)?.length ?? 0]));
}

/**
 * @param ignoreTrust chấm như kênh lạ dù con đã duyệt (dùng khi con xem trước một kênh)
 */
async function assess(src: Source, videos: VideoInfo[], ctx: FamilyCtx, useLlm = true, ignoreTrust = false): Promise<VideoItem[]> {
  const chIds = [...new Set(videos.map((v) => v.channelId))];
  const [channels, reports] = await Promise.all([src.channels(chIds), reportCounts(chIds)]);
  const rc = (id: string) => ({
    trusted: ignoreTrust ? new Set<string>() : new Set(ctx.trusted.keys()), blocked: ctx.blocked,
    keywords: ctx.family.keywords?.length ? ctx.family.keywords : DEFAULT_KEYWORDS,
    reportCount: reports.get(id) ?? 0,
  });
  const first = videos.map((v) => ({ v, ch: channels.get(v.channelId), r: scoreVideo(v, channels.get(v.channelId), rc(v.channelId)) }));
  const llm = useLlm ? await analyze(first.filter((x) => needsLlm(x.r)).map((x) => x.v), geminiKey()) : new Map();
  return first.map(({ v, ch, r }) => {
    const risk = llm.has(v.id) ? scoreVideo(v, ch, rc(v.channelId), llm.get(v.id)) : r;
    return { ...v, categories: ctx.trusted.get(v.channelId)?.categories, risk };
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
          batch.set(ref.collection('trusted').doc(c.id), { title: c.title, handle: c.handle, categories: c.categories ?? [], addedAt: Date.now() });
        }
      }
      await batch.commit();
    }
    return { familyId: uid, role: 'child' };
  },

  async createLinkCode(req) {
    const c = await caller(req, 'child');
    await limit(`link:create:${c.familyId}`, 10, HOUR_MS, 'Con tạo mã nhiều quá, đợi một lúc rồi thử lại nhé.');
    // Mỗi gia đình chỉ có một mã còn hiệu lực: xoá mã cũ để giảm số mã có thể bị dò trúng
    const old = await db.collection('linkCodes').where('familyId', '==', c.familyId).get();
    if (!old.empty) {
      const batch = db.batch();
      old.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    // Máy sắp nối dành cho ai (người lớn tuổi / trẻ em)
    const profile = viewerOf(req.data?.profile);
    if (profile.mode === 'kid') await ensureKidsCategory(c.familyId);
    let code = '';
    for (let i = 0; i < 10; i++) {
      code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const ok = await db.runTransaction(async (tx) => {
        const ref = db.collection('linkCodes').doc(code);
        const s = await tx.get(ref);
        if (s.exists && s.get('expireAt') > Date.now()) return false;
        tx.set(ref, { familyId: c.familyId, profile, expireAt: Date.now() + LINK_CODE_TTL, createdAt: Date.now() });
        return true;
      });
      if (ok) return { code, expiresAt: Date.now() + LINK_CODE_TTL };
    }
    throw new HttpsError('unavailable', 'Không tạo được mã, thử lại nhé.');
  },

  /** Máy của mẹ (đăng nhập ẩn danh) nhập mã 6 số */
  async redeemLinkCode(req) {
    const { uid } = requireAuth(req);
    const ip = clientIp(req);
    const code = String(req.data?.code ?? '').replace(/\D/g, '');
    const tooMany = 'Nhập sai nhiều lần quá. Mẹ đợi một lúc rồi thử lại nhé.';
    // Đọc (không tăng) số lần sai của máy này và của toàn hệ thống trong giờ này
    const [uidFails, globalFails] = await Promise.all([
      used(`link:fail:uid:${uid}`, HOUR_MS), used('link:fail:global', HOUR_MS),
    ]);
    if (uidFails >= REDEEM_FAIL_PER_UID_HOUR) throw new HttpsError('resource-exhausted', tooMany);
    if (globalFails >= REDEEM_FAIL_GLOBAL_HOUR) {
      // Có người đang dò mã hàng loạt (tạo nhiều tài khoản ẩn danh): khoá tạm việc nối máy
      logger.error('Link code brute-force suspected: global failure limit reached', { ip });
      throw new HttpsError('resource-exhausted', 'Việc nối máy đang tạm khoá vì có nhiều lần nhập sai. Mẹ thử lại sau một tiếng nhé.');
    }
    // Tài khoản ẩn danh tạo được vô hạn nên giới hạn thêm theo địa chỉ IP
    await limit(`link:ip:${ip}`, REDEEM_PER_IP_HOUR, HOUR_MS, tooMany);
    const me = await db.collection('members').doc(uid).get();
    if (me.exists && me.get('role') === 'child') {
      throw new HttpsError('failed-precondition', 'Tài khoản này là của người con, không dùng làm máy của mẹ được.');
    }
    const ref = db.collection('linkCodes').doc(code.length === 6 ? code : '000000');
    const result = code.length !== 6 ? null : await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists || s.get('expireAt') < Date.now()) return null;
      const familyId = s.get('familyId') as string;
      const profile = viewerOf(s.get('profile'));
      // Máy này đang thuộc gia đình khác: xoá bản ghi máy cũ để gia đình đó không còn thấy máy ma
      const oldFid = me.exists && me.get('role') === 'mom' ? (me.get('familyId') as string | undefined) : undefined;
      if (oldFid && oldFid !== familyId) tx.delete(fam(oldFid).collection('devices').doc(uid));
      const name = profile.mode === 'kid' ? 'Máy của bé' : String(req.data?.deviceName ?? 'Điện thoại của mẹ').slice(0, 60);
      tx.set(db.collection('members').doc(uid), { familyId, role: 'mom', createdAt: Date.now() });
      tx.set(fam(familyId).collection('devices').doc(uid), { name, profile, linkedAt: Date.now() });
      tx.delete(ref);
      return familyId;
    });
    if (!result) {
      // Đếm trong transaction nên gửi đồng thời nhiều lần cũng không lách được
      await Promise.all([
        tryConsume(`link:fail:uid:${uid}`, Number.MAX_SAFE_INTEGER, HOUR_MS),
        tryConsume('link:fail:global', Number.MAX_SAFE_INTEGER, HOUR_MS),
      ]);
      throw new HttpsError('not-found', 'Mã không đúng hoặc đã hết hạn. Mẹ nhờ con tạo mã mới nhé.');
    }
    return { familyId: result, role: 'mom' };
  },

  /** Con đổi tên hoặc chế độ (người lớn tuổi / trẻ em) của một máy đã nối */
  async setDeviceProfile(req) {
    const c = await caller(req, 'child');
    const deviceId = idOf(req.data?.deviceId, 128);
    const ref = fam(c.familyId).collection('devices').doc(deviceId);
    if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Không tìm thấy máy này.');
    const patch: Record<string, unknown> = {};
    if (req.data?.profile !== undefined) patch.profile = viewerOf(req.data.profile);
    if (req.data?.name !== undefined) patch.name = str(req.data.name, 40);
    if (!Object.keys(patch).length) return { ok: true };
    await ref.update(patch);
    if ((patch.profile as ViewerProfile | undefined)?.mode === 'kid') await ensureKidsCategory(c.familyId);
    return { ok: true };
  },

  async unlinkDevice(req) {
    const c = await caller(req, 'child');
    const deviceId = idOf(req.data?.deviceId, 128);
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
    if (c.role === 'mom') {
      // Ghi lần mở app gần nhất và bản app máy đó đang chạy, để người quản lý biết máy có cần mở lại để cập nhật không
      const v = typeof req.data?.v === 'string' && /^[\w.-]{1,40}$/.test(req.data.v) ? req.data.v : undefined;
      fam(c.familyId).collection('devices').doc(c.uid).set({ lastSeenAt: Date.now(), ...(v ? { appVersion: v } : {}) }, { merge: true }).catch(() => {});
    }
    const viewer = await viewerProfile(c);
    const kidUsedSec = viewer.mode === 'kid' ? (await kidState(c)).usedSec : undefined;
    const kidDay = kidUsedSec !== undefined ? vnDay(Date.now()) : undefined;
    // Nhiều máy cùng mở / bấm tải lại liên tục: cả gia đình dùng chung một lần tính, rồi lọc theo người xem
    const feed = await singleFlight(`feed:${c.familyId}`, async () => {
      const src = getSource();
      const ctx = await familyCtx(c.familyId);
      const items = await trustedVideos(src, ctx);
      return {
        videos: items,
        categories: ctx.family.categories ?? DEFAULT_CATEGORIES,
        childName: ctx.family.childName,
        trustedOnly: ctx.family.settings?.trustedOnly === true,
        textSize: textSizeOf(ctx.family.settings?.textSize),
        demo: src.demo,
      };
    });
    // Lọc theo người xem trước rồi mới xáo và cắt 80 video, để kênh của bé không bị video của người lớn đẩy mất.
    // Máy gửi seed (đổi mỗi lần mở app): cùng seed thì cùng thứ tự, nên xem xong quay lại vẫn thấy danh sách quen.
    const seed = Number.isSafeInteger(req.data?.seed) ? Number(req.data.seed) : newSeed();
    const watched = c.role === 'mom' ? await watchedOn(c) : [];
    const mine = feed.videos.filter((v) => channelFitsViewer(v.categories, viewer));
    // Gửi sẵn 150 video (đã rút gọn mô tả) để nút "Xem thêm video" nối thêm ngay, không phải hỏi máy chủ
    const recent = Array.isArray(req.data?.recent) ? (req.data.recent as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 40) : [];
    return { ...feed, videos: mixFeed(mine, { seed, watched, recent, limit: 150 }).map(slim), viewer, ...(kidUsedSec !== undefined ? { kidUsedSec, kidDay } : {}) };
  },

  async search(req) {
    const c = await caller(req);
    const q = str(req.data?.q, 100).replace(/\s+/g, ' ');
    // Bấm "Tìm" nhiều lần cùng một từ: chỉ chạy và chỉ tính một lượt
    return singleFlight(`search:${c.familyId}:${c.uid}:${q.toLowerCase()}`, () => runSearch(c, q));
  },

  /** Mẹ mở một video: trả về mức rủi ro, ghi lịch sử, báo con nếu bị cảnh báo */
  async watch(req) {
    const c = await caller(req);
    const id = videoIdOf(req.data?.videoId);
    // Bấm mở hai lần: không ghi lịch sử / báo con hai lần
    return singleFlight(`watch:${c.uid}:${id}`, () => runWatch(c, id));
  },

  /** Máy của bé báo số giây vừa xem; máy chủ cộng dồn theo ngày (giờ Việt Nam) và trả về tổng hôm nay */
  async kidTick(req) {
    const c = await caller(req);
    if (c.role !== 'mom') throw new HttpsError('permission-denied', 'Chỉ máy của bé mới báo giờ xem.');
    await limit(`kidtick:${c.uid}`, 12, MINUTE, 'Báo giờ xem quá nhanh, đợi một chút nhé.');
    const addSec = Number(req.data?.sec);
    const ref = fam(c.familyId).collection('devices').doc(c.uid);
    return db.runTransaction(async (tx) => {
      const d = await tx.get(ref);
      const p = viewerOf(d.get('profile'));
      if (!d.exists || p.mode !== 'kid') throw new HttpsError('permission-denied', 'Máy này không phải máy của bé.');
      const next = applyTick(d.get('kidWatch') as KidWatch | undefined, Date.now(), addSec);
      tx.update(ref, { kidWatch: next });
      return { usedSec: next.sec, day: next.day, minutesPerDay: p.minutesPerDay ?? 0 };
    });
  },

  /** Mẹ bấm "Hỏi con video này" */
  async ask(req) {
    const c = await caller(req);
    const id = videoIdOf(req.data?.videoId);
    if ((await viewerProfile(c)).mode === 'kid') throw new HttpsError('permission-denied', 'Máy của bé chưa hỏi được.');
    // Bấm "Hỏi con" nhiều lần cùng lúc: chỉ tạo một câu hỏi
    return singleFlight(`ask:${c.familyId}:${id}`, () => runAsk(c, id));
  },

  async ackAnswer(req) {
    const c = await caller(req);
    const qid = idOf(req.data?.questionId, 64);
    await fam(c.familyId).collection('questions').doc(qid).update({ momUnseen: false });
    return { ok: true };
  },

  /** Con trả lời: an toàn / đừng tin / đừng tin + chặn kênh */
  async answer(req) {
    const c = await caller(req, 'child');
    const qid = idOf(req.data?.questionId, 64);
    const verdict = req.data?.verdict === 'safe' ? 'safe' : 'unsafe';
    const block = verdict === 'unsafe' && req.data?.block === true;
    const trust = verdict === 'safe' && req.data?.trust === true;
    const ref = fam(c.familyId).collection('questions').doc(qid);
    const q = await ref.get();
    if (!q.exists) throw new HttpsError('not-found', 'Không tìm thấy câu hỏi.');
    const v = q.get('video') as VideoItem;
    // Duyệt kênh trước, để lỡ quá số kênh tối đa thì câu hỏi vẫn chờ con trả lời
    if (trust) await trustChannel(c.familyId, v.channelId, []);
    await ref.update({ status: verdict, momUnseen: true, answeredAt: Date.now(), blockedChannel: block, trustedChannel: trust });
    if (block) await blockChannel(c.familyId, { id: v.channelId, title: v.channelTitle });
    return { ok: true };
  },

  /** Trang kênh: video mới của một kênh (mẹ bấm vào tên kênh) */
  async channelPage(req) {
    const c = await caller(req);
    const id = idOf(req.data?.channelId, 64);
    await limit(`chpage:${c.uid}`, 30, 10 * MINUTE, 'Mẹ mở nhiều kênh quá, đợi một chút nhé.');
    const src = getSource();
    const [ctx, chs] = await Promise.all([familyCtx(c.familyId), src.channels([id])]);
    const ch = chs.get(id);
    if (!ch) throw new HttpsError('not-found', 'Không tìm thấy kênh này.');
    const trusted = ctx.trusted.has(id) && !ctx.blocked.has(id);
    if (ctx.blocked.has(id)) return { channel: ch, trusted: false, blocked: true, videos: [], hiddenCount: 0 };
    const viewer = await viewerProfile(c);
    // Trẻ em: chỉ mở được kênh bố mẹ đã chọn cho bé
    if (viewer.mode === 'kid' && !(trusted && channelFitsViewer(ctx.trusted.get(id)?.categories, viewer))) {
      return { channel: ch, trusted, blocked: false, locked: true, videos: [], hiddenCount: 0 };
    }
    if (!trusted && ctx.family.settings?.trustedOnly === true) return { channel: ch, trusted, blocked: false, locked: true, videos: [], hiddenCount: 0 };
    const ids = await src.uploads(ch, 30);
    const videos = [...(await src.videos(ids)).values()].filter((v) => v.embeddable !== false && !isShort(v));
    const items = await assess(src, videos, ctx, !trusted);
    const visible = items.filter((v) => v.risk.level !== 'HIDE');
    const marked = markUnapproved(visible, '', enabledStrictTopics(ctx.family.settings))
      .sort((x, y) => Date.parse(y.publishedAt) - Date.parse(x.publishedAt));
    return { channel: ch, trusted, blocked: false, videos: marked.slice(0, 24), hiddenCount: items.length - visible.length };
  },

  /** Con dán @handle hoặc link kênh: xem trước kênh và vài video mới */
  async previewChannel(req) {
    const c = await caller(req, 'child');
    await limit(`preview:${c.uid}`, 20, 10 * MINUTE, 'Con thử nhiều kênh quá, đợi vài phút nhé.');
    const input = str(req.data?.input, 300);
    const src = getSource();
    const id = await src.resolveChannel(input);
    if (!id) throw new HttpsError('not-found', 'Không tìm thấy kênh này. Thử dán link kênh hoặc @tên kênh.');
    const ch = (await src.channels([id])).get(id);
    if (!ch) throw new HttpsError('not-found', 'Không tìm thấy kênh này.');
    const ids = await src.uploads(ch, 6);
    const ctx = await familyCtx(c.familyId);
    // Con duyệt kênh: cho AI xem qua vài video mới để phát hiện tà giáo, giật tít trước khi thêm
    const videos = await assess(src, [...(await src.videos(ids)).values()], ctx, true, true);
    return { channel: ch, videos };
  },

  async addTrusted(req) {
    const c = await caller(req, 'child');
    const id = idOf(req.data?.channelId, 64);
    await trustChannel(c.familyId, id, categoriesOf(req.data?.categories ?? req.data?.category));
    return { ok: true };
  },

  async block(req) {
    const c = await caller(req, 'child');
    const id = idOf(req.data?.channelId, 64);
    await limit('block:' + c.familyId, 30, DAY, 'Con chặn nhiều kênh quá hôm nay, mai thử lại nhé.');
    const ch = (await getSource().channels([id])).get(id);
    await blockChannel(c.familyId, ch ?? { id, title: String(req.data?.title ?? id).slice(0, 100) });
    return { ok: true };
  },

  async unblock(req) {
    const c = await caller(req, 'child');
    const id = idOf(req.data?.channelId, 64);
    await fam(c.familyId).collection('blocked').doc(id).delete();
    await db.collection('channelReports').doc(id).set({ families: FieldValue.arrayRemove(c.familyId) }, { merge: true });
    return { ok: true };
  },
};

async function runSearch(c: Caller, q: string) {
  await limit(`search:uid:${c.uid}`, 10, MINUTE, 'Mẹ tìm nhanh quá, đợi một chút rồi tìm tiếp nhé.');
  const src = getSource();
  const [ctx, viewer] = await Promise.all([familyCtx(c.familyId), viewerProfile(c)]);
  // Mẹ chỉ xem kênh con đã duyệt, hoặc máy của bé: chỉ tìm trong video mới của các kênh đã duyệt, không hỏi YouTube
  if (ctx.family.settings?.trustedOnly === true || viewer.mode === 'kid') {
    const list = await trustedVideos(src, ctx);
    return { videos: list.filter((v) => channelFitsViewer(v.categories, viewer) && matchesQuery(q, v)), hiddenCount: 0, demo: src.demo };
  }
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
  const ids = await src.search(q);
  const vmap = await src.videos(ids);
  const videos = ids.map((id) => vmap.get(id)).filter((v): v is VideoInfo => !!v && v.embeddable !== false && !isShort(v));
  const [items, fromTrusted] = await Promise.all([
    assess(src, videos, ctx, true),
    // Video mới của kênh con đã duyệt có khớp câu tìm: đưa lên đầu (YouTube hay không trả về kênh nhỏ)
    trustedVideos(src, ctx).then((list) => list.filter((v) => matchesQuery(q, v))).catch(() => [] as VideoItem[]),
  ]);
  const visible = items.filter((v) => v.risk.level !== 'HIDE');
  const seen = new Set(visible.map((v) => v.id));
  // Kênh chưa duyệt ở chủ đề nhạy cảm (đức tin, sức khỏe, thời sự): gắn dấu cảnh báo và xếp xuống dưới
  const marked = markUnapproved(visible, q, enabledStrictTopics(ctx.family.settings));
  const merged = rankForMom([...fromTrusted.filter((v) => !seen.has(v.id)), ...marked])
    .filter((v) => channelFitsViewer(v.categories, viewer)).slice(0, 40);
  return { videos: merged, hiddenCount: items.length - visible.length, demo: src.demo };
}

/** Video mới của các kênh con đã duyệt (trang chủ của mẹ). Thông tin kênh / video đều được đệm nên gọi lại rẻ. */
/** Video máy này đã xem gần đây (để đẩy xuống dưới trang chủ). Chỉ đọc vài chục bản ghi lịch sử, không tốn quota YouTube. */
async function watchedOn(c: Caller): Promise<string[]> {
  try {
    const s = await fam(c.familyId).collection('history').orderBy('watchedAt', 'desc').limit(100).get();
    return s.docs.filter((d) => (d.get('deviceId') ?? c.uid) === c.uid).map((d) => d.get('videoId') as string);
  } catch { return []; }
}

/** Số video mới lấy từ mỗi kênh. playlistItems tốn 1 đơn vị dù lấy 10 hay 20, kết quả được đệm 3 giờ. */
const UPLOADS_PER_CHANNEL = 20;

async function trustedVideos(src: Source, ctx: FamilyCtx): Promise<VideoItem[]> {
  const trustedIds = [...ctx.trusted.keys()].filter((id) => !ctx.blocked.has(id)).slice(0, MAX_TRUSTED_CHANNELS);
  const channels = await src.channels(trustedIds);
  const perChannel = await Promise.all([...channels.values()].map((ch) => src.uploads(ch, UPLOADS_PER_CHANNEL).catch(() => [] as string[])));
  const videos = [...(await src.videos(perChannel.flat())).values()].filter((v) => v.embeddable !== false && !isShort(v));
  const items = (await assess(src, videos, ctx, false)).filter((v) => v.risk.level !== 'HIDE');
  return items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

/** Hồ sơ và số giây bé đã xem hôm nay (0 nếu doc ghi ngày khác) của máy đang gọi */
async function kidState(c: Caller): Promise<{ viewer: ViewerProfile; usedSec: number }> {
  if (c.role !== 'mom') return { viewer: SENIOR, usedSec: 0 };
  const d = await fam(c.familyId).collection('devices').doc(c.uid).get();
  const kw = d.get('kidWatch') as KidWatch | undefined;
  return { viewer: viewerOf(d.get('profile')), usedSec: kw && kw.day === vnDay(Date.now()) && Number.isFinite(kw.sec) ? kw.sec : 0 };
}

async function runWatch(c: Caller, id: string) {
  // Bé hết giờ: không mở video, không ghi lịch sử (0 phút = không giới hạn)
  const kid = await kidState(c);
  if (kid.viewer.mode === 'kid' && kid.viewer.minutesPerDay && kid.usedSec >= kid.viewer.minutesPerDay * 60) {
    return { video: null, timeUp: true, kidUsedSec: kid.usedSec, kidDay: vnDay(Date.now()) };
  }
  const src = getSource();
  const [ctx, vmap] = await Promise.all([familyCtx(c.familyId), src.videos([id])]);
  const v = vmap.get(id);
  if (!v || v.embeddable === false) return { video: null };
  const [scored] = await assess(src, [v], ctx, true);
  const [marked] = markUnapproved([scored], '', enabledStrictTopics(ctx.family.settings));
  const viewer = kid.viewer;
  const item = viewer.mode === 'kid' ? kidLocked(marked)
    : ctx.family.settings?.trustedOnly === true ? notApproved(marked) : marked;
  if (c.role === 'mom' && item.risk.level !== 'HIDE') {
    const hist = fam(c.familyId).collection('history');
    const recent = await hist.where('videoId', '==', id).where('watchedAt', '>', Date.now() - 6 * 3_600_000).limit(5).get();
    if (!recent.docs.some((d) => (d.get('deviceId') ?? c.uid) === c.uid)) {
      await hist.add({ videoId: id, video: slim(item), watchedAt: Date.now(), deviceId: c.uid });
      if (item.risk.level === 'WARN' && ctx.family.settings?.notifyOnWarn !== false) {
        await notifyChild(c.familyId, { title: '⚠ Mẹ đang xem video bị cảnh báo', body: item.title, link: '/#/con/lich-su' });
      }
    }
  }
  return { video: item };
}

async function runAsk(c: Caller, id: string) {
  const qs = fam(c.familyId).collection('questions');
  const existing = await qs.where('videoId', '==', id).where('status', '==', 'pending').limit(1).get();
  if (!existing.empty) return { questionId: existing.docs[0].id, duplicate: true };
  await limit(`ask:${c.familyId}`, 20, HOUR_MS, 'Mẹ đã hỏi con nhiều video rồi. Đợi con trả lời rồi hỏi tiếp nhé.');
  const pending = await qs.where('status', '==', 'pending').count().get();
  if (pending.data().count >= MAX_PENDING_QUESTIONS) {
    throw new HttpsError('resource-exhausted', 'Mẹ đã hỏi con nhiều video rồi. Đợi con trả lời rồi hỏi tiếp nhé.');
  }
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
}

/** Thêm kênh vào danh sách tin cậy (bỏ chặn nếu đang chặn). Kênh đã có thì giữ nguyên chủ đề con đã chọn. */
async function trustChannel(fid: string, id: string, categories: string[]) {
  const ref = fam(fid).collection('trusted').doc(id);
  const [existing, count] = await Promise.all([ref.get(), fam(fid).collection('trusted').count().get()]);
  if (!existing.exists && count.data().count >= MAX_TRUSTED_CHANNELS) {
    throw new HttpsError('resource-exhausted', `Chỉ thêm được tối đa ${MAX_TRUSTED_CHANNELS} kênh tin cậy.`);
  }
  const ch = (await getSource().channels([id])).get(id);
  if (!ch) throw new HttpsError('not-found', 'Không tìm thấy kênh.');
  const batch = db.batch();
  batch.set(ref, {
    title: ch.title, handle: ch.handle, thumb: ch.thumb, addedAt: Date.now(),
    categories: existing.exists && !categories.length ? channelCategories(existing.data()!) : categories,
  });
  batch.delete(fam(fid).collection('blocked').doc(id));
  batch.set(db.collection('channelReports').doc(id), { families: FieldValue.arrayRemove(fid) }, { merge: true });
  await batch.commit();
}

/** Chặn kênh cho gia đình này và ghi vào danh sách báo xấu chung (≥3 gia đình thì ẩn với mọi nhà). */
async function blockChannel(fid: string, ch: Pick<ChannelInfo, 'id' | 'title' | 'handle' | 'thumb'>) {
  const batch = db.batch();
  batch.set(fam(fid).collection('blocked').doc(ch.id), { title: ch.title, handle: ch.handle, thumb: ch.thumb, blockedAt: Date.now() });
  batch.delete(fam(fid).collection('trusted').doc(ch.id));
  // Chỉ tính vào báo xấu chung khi gia đình "thật": đã nối ít nhất 1 máy và lập hơn 3 ngày
  // (chống dùng nhiều tài khoản ảo để bịt kênh của người khác). Gia đình cũ chưa có createdAt coi như đã đủ tuổi.
  const [famSnap, devs] = await Promise.all([fam(fid).get(), fam(fid).collection('devices').limit(1).get()]);
  const createdAt = famSnap.get('createdAt') as number | undefined;
  const oldEnough = createdAt == null || Date.now() - createdAt > 3 * DAY;
  if (!devs.empty && oldEnough) {
    batch.set(db.collection('channelReports').doc(ch.id), { title: ch.title, families: FieldValue.arrayUnion(fid), updatedAt: Date.now() }, { merge: true });
  }
  await batch.commit();
}

export const api = onCall(
  {
    region: REGION, secrets: [YOUTUBE_API_KEY, GEMINI_API_KEY], memory: '512MiB', timeoutSeconds: 60,
    // Chặn trần chi phí: tối đa 10 instance x 40 yêu cầu cùng lúc
    maxInstances: 10, concurrency: 40,
  },
  async (req) => {
    const name = String(req.data?.action ?? '');
    const action = Object.hasOwn(actions, name) ? actions[name] : undefined;
    if (!action) throw new HttpsError('invalid-argument', 'Không rõ yêu cầu.');
    // Mọi việc đều cần đăng nhập: từ chối sớm, trước khi đọc Firestore hay gọi YouTube
    const { uid } = requireAuth(req);
    return guarded(uid, clientIp(req), {}, () => action(req));
  },
);
