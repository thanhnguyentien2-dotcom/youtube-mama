import { signal } from './signal.ts';

/** Máy có mạng không (4G hay chập chờn): hiện băng báo và tự tải lại khi có mạng. */
export const online = signal(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
if (typeof window !== 'undefined') {
  addEventListener('online', () => online.set(true));
  addEventListener('offline', () => online.set(false));
}

/** Gọi f mỗi lần máy có mạng trở lại. */
export function onReconnect(f: () => void): () => void {
  addEventListener('online', f);
  return () => removeEventListener('online', f);
}

export const OFFLINE_MSG = 'Máy đang mất mạng. Kiểm tra Wi-Fi hoặc 4G rồi bấm Thử lại nhé.';
const SLOW_MSG = 'Mạng đang chậm nên chưa tải được. Bấm Thử lại nhé.';
const GENERIC_MSG = 'Chưa tải được. Bấm Thử lại nhé.';
/** Có dấu tiếng Việt: lời báo do app tự viết, giữ nguyên. */
const VIET = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i;

/** Đổi lỗi kỹ thuật (tiếng Anh, mã lỗi) thành câu dễ hiểu cho người lớn tuổi. */
export function friendlyError(e: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return OFFLINE_MSG;
  const err = e as { message?: string; code?: string } | null;
  const code = String(err?.code ?? '');
  const msg = String(err?.message ?? '');
  if (/deadline|unavailable|timeout|network|fetch/i.test(code + ' ' + msg)) return SLOW_MSG;
  return VIET.test(msg) ? msg : GENERIC_MSG;
}
