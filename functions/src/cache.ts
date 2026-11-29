// Bộ nhớ đệm trên Firestore để tiết kiệm quota YouTube (search = 100 đơn vị, các lệnh khác = 1).
// Mỗi bản ghi có trường expireAt, bật TTL policy cho collection "cache" để Firestore tự dọn.
import { createHash } from 'node:crypto';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { singleFlight } from './guard.ts';

export const HOUR = 3_600_000;
const db = () => getFirestore();
const docId = (ns: string, key: string) => `${ns}_${createHash('sha1').update(key).digest('hex')}`;

/** Bộ nhớ trong RAM của instance, tránh đọc Firestore lặp lại trong vài phút. */
const mem = new Map<string, { exp: number; val: unknown }>();
const MEM_TTL = 5 * 60_000;

function memGet<T>(id: string): T | undefined {
  const hit = mem.get(id);
  if (hit && hit.exp > Date.now()) return hit.val as T;
  mem.delete(id);
  return undefined;
}
function memSet(id: string, val: unknown, ttl: number) {
  if (mem.size > 2000) mem.clear();
  mem.set(id, { exp: Date.now() + Math.min(ttl, MEM_TTL), val });
}

export async function cached<T>(ns: string, key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const id = docId(ns, key);
  const m = memGet<T>(id);
  if (m !== undefined) return m;
  // Nhiều yêu cầu cùng lúc hỏi cùng một thứ: chỉ gọi YouTube một lần
  return singleFlight('cache:' + id, () => fill(id, ns, ttlMs, fn));
}

async function fill<T>(id: string, ns: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const ref = db().collection('cache').doc(id);
  const snap = await ref.get();
  const d = snap.data();
  if (d && d.expireAt.toMillis() > Date.now()) {
    const val = JSON.parse(d.json) as T;
    memSet(id, val, d.expireAt.toMillis() - Date.now());
    return val;
  }
  const val = await fn();
  await ref.set({ ns, json: JSON.stringify(val), expireAt: Timestamp.fromMillis(Date.now() + ttlMs) });
  memSet(id, val, ttlMs);
  return val;
}

/** Đệm theo từng id (kênh, video): chỉ gọi API cho những id chưa có hoặc đã hết hạn. */
export async function cachedMany<T>(
  ns: string,
  ids: string[],
  ttlMs: number,
  fetchMissing: (missing: string[]) => Promise<Map<string, T>>,
): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  const need: string[] = [];
  for (const id of new Set(ids)) {
    const m = memGet<T>(docId(ns, id));
    if (m !== undefined) out.set(id, m);
    else need.push(id);
  }
  if (!need.length) return out;
  const refs = need.map((id) => db().collection('cache').doc(docId(ns, id)));
  const snaps = await db().getAll(...refs);
  const missing: string[] = [];
  snaps.forEach((s, i) => {
    const d = s.data();
    if (d && d.expireAt.toMillis() > Date.now()) {
      const val = JSON.parse(d.json) as T;
      out.set(need[i], val);
      memSet(docId(ns, need[i]), val, d.expireAt.toMillis() - Date.now());
    } else missing.push(need[i]);
  });
  if (!missing.length) return out;
  const fresh = await fetchMissing(missing);
  const batch = db().batch();
  const expireAt = Timestamp.fromMillis(Date.now() + ttlMs);
  for (const id of missing) {
    // Lưu cả kết quả "không có" (null) để không hỏi lại YouTube liên tục.
    const val = fresh.has(id) ? fresh.get(id)! : null;
    batch.set(db().collection('cache').doc(docId(ns, id)), { ns, json: JSON.stringify(val), expireAt });
    memSet(docId(ns, id), val, ttlMs);
    if (val !== null) out.set(id, val);
  }
  await batch.commit();
  for (const [k, v] of out) if (v === null) out.delete(k);
  return out;
}
