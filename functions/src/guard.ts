// Lớp bảo vệ chống gửi dồn dập / đồng thời quá nhiều yêu cầu.
//  - Trong RAM (miễn phí, chặn ngay): giới hạn số yêu cầu chạy cùng lúc và số yêu cầu trong 10 giây
//    cho mỗi tài khoản và mỗi địa chỉ IP.
//  - Trên Firestore (dùng chung mọi instance): giới hạn theo phút/giờ/ngày cho các việc tốn tiền
//    (tìm YouTube, gọi Gemini, tạo/nhập mã nối máy...).
//  - Gộp các yêu cầu giống hệt nhau đang chạy (bấm 2 lần, mạng chập chờn gửi lại) thành một.
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { pickIp } from './ip.ts';

const db = () => getFirestore();

// ---------- Lấy IP người gọi ----------
let ipLogged = false;
export function clientIp(req: CallableRequest): string {
  const xff = req.rawRequest?.headers?.['x-forwarded-for'];
  const ip = pickIp(xff, req.rawRequest?.ip);
  if (!ipLogged) {
    // Ghi một lần mỗi instance (không ghi địa chỉ) để xác nhận trên môi trường thật cách lấy IP có đúng không
    ipLogged = true;
    const n = (Array.isArray(xff) ? xff.join(',') : xff ?? '').split(',').filter((s) => s.trim()).length;
    logger.info('Nguồn IP người gọi', { xffEntries: n, source: n && ip !== (req.rawRequest?.ip || 'unknown').slice(0, 64) ? 'x-forwarded-for' : 'fallback' });
  }
  return ip;
}

// ---------- Giới hạn trong RAM của instance ----------
const BURST_WINDOW = 10_000;
// Trình giả lập: mọi yêu cầu của bài kiểm thử đến từ một IP nên nới giới hạn theo IP trong RAM (giới hạn Firestore giữ nguyên)
const IP_BURST_FACTOR = process.env.FUNCTIONS_EMULATOR === 'true' ? 5 : 1;
const hits = new Map<string, number[]>();
const running = new Map<string, number>();

function burst(key: string, max: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => t > now - BURST_WINDOW);
  if (arr.length >= max) { hits.set(key, arr); return false; }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) {
    // Dọn các khoá cũ để không phình bộ nhớ
    for (const [k, v] of hits) if (!v.length || v[v.length - 1] < now - BURST_WINDOW) hits.delete(k);
  }
  return true;
}

export interface GuardOptions {
  /** Số yêu cầu chạy cùng lúc tối đa cho một tài khoản */
  maxConcurrentPerUser?: number;
  /** Số yêu cầu tối đa trong 10 giây cho một tài khoản */
  maxBurstPerUser?: number;
  /** Số yêu cầu tối đa trong 10 giây cho một IP (tài khoản ẩn danh tạo được vô hạn nên cần chặn theo IP) */
  maxBurstPerIp?: number;
}

const TOO_FAST = 'Mẹ bấm nhanh quá, đợi vài giây rồi thử lại nhé.';

/** Bọc một yêu cầu: từ chối khi một tài khoản/IP gửi quá nhiều hoặc quá nhiều yêu cầu cùng lúc. */
export async function guarded<T>(uid: string, ip: string, opts: GuardOptions, fn: () => Promise<T>): Promise<T> {
  const { maxConcurrentPerUser = 4, maxBurstPerUser = 20, maxBurstPerIp = 60 } = opts;
  if (!burst('ip:' + ip, maxBurstPerIp * IP_BURST_FACTOR) || !burst('u:' + uid, maxBurstPerUser)) {
    logger.warn('Rate limited (burst)', { uid, ip });
    throw new HttpsError('resource-exhausted', TOO_FAST);
  }
  const n = running.get(uid) ?? 0;
  if (n >= maxConcurrentPerUser) {
    logger.warn('Rate limited (concurrency)', { uid, ip, running: n });
    throw new HttpsError('resource-exhausted', TOO_FAST);
  }
  running.set(uid, n + 1);
  try {
    return await fn();
  } finally {
    const left = (running.get(uid) ?? 1) - 1;
    if (left <= 0) running.delete(uid); else running.set(uid, left);
  }
}

// ---------- Gộp yêu cầu giống hệt nhau đang chạy ----------
const flights = new Map<string, Promise<unknown>>();

/** Nếu đã có một yêu cầu cùng `key` đang chạy thì dùng chung kết quả, không làm lại. */
export function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = flights.get(key);
  if (existing) return existing as Promise<T>;
  const p = fn().finally(() => flights.delete(key));
  flights.set(key, p);
  return p;
}

// ---------- Giới hạn dùng chung qua Firestore ----------
const safeId = (s: string) => s.replace(/[\/.#$\[\]]/g, '_').slice(0, 300);

/**
 * Đếm một lượt trong cửa sổ thời gian cố định. Trả về false nếu đã đủ `max` lượt.
 * Bản ghi nằm ở collection `rateLimits` có trường expireAt (bật TTL để Firestore tự dọn).
 */
export async function tryConsume(key: string, max: number, windowMs: number, cost = 1): Promise<boolean> {
  const win = Math.floor(Date.now() / windowMs);
  const ref = db().collection('rateLimits').doc(safeId(`${key}@${windowMs}@${win}`));
  try {
    return await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const count = (s.get('n') as number | undefined) ?? 0;
      if (count + cost > max) return false;
      tx.set(ref, { n: count + cost, expireAt: Timestamp.fromMillis((win + 1) * windowMs + 60_000) });
      return true;
    }, { maxAttempts: 3 });
  } catch (e) {
    // Tranh chấp quá nhiều = đang bị gửi dồn dập: từ chối cho an toàn
    logger.warn('Rate limit transaction failed', { key, error: String(e) });
    return false;
  }
}

/** Như tryConsume nhưng ném lỗi thân thiện khi vượt giới hạn. */
export async function limit(key: string, max: number, windowMs: number, message: string): Promise<void> {
  if (!(await tryConsume(key, max, windowMs))) {
    logger.warn('Rate limited', { key, max, windowMs });
    throw new HttpsError('resource-exhausted', message);
  }
}

/** Đọc số lượt đã dùng (không tăng). */
export async function used(key: string, windowMs: number): Promise<number> {
  const win = Math.floor(Date.now() / windowMs);
  const s = await db().collection('rateLimits').doc(safeId(`${key}@${windowMs}@${win}`)).get();
  return (s.get('n') as number | undefined) ?? 0;
}

export const MINUTE = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY = 86_400_000;
