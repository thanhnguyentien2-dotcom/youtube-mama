import { momPrefs } from './momPrefs.ts';
import type { ViewerCall } from '../../shared/types.ts';

/** Cách gọi người xem trên máy này (mặc định "mẹ"). Dùng cho mọi câu chữ, cả câu đọc to. */
const call = (): ViewerCall => momPrefs.get().viewer.call ?? 'mẹ';

/** "mẹ" / "bố" / "bà" / "ông" / "ông bà" (viết thường, đứng giữa câu) */
export const who = (): string => call();

/** Viết hoa chữ đầu, đứng đầu câu: "Mẹ", "Ông bà" */
export const Who = (): string => { const w = call(); return w.charAt(0).toUpperCase() + w.slice(1); };

/** Người xem tự xưng với người quản lý: mẹ/bố gọi "con", ông/bà gọi "con cháu" */
export const kin = (): string => { const c = call(); return c === 'mẹ' || c === 'bố' ? 'con' : 'con cháu'; };

/** "Con" / "Con cháu" đứng đầu câu */
export const Kin = (): string => { const k = kin(); return k.charAt(0).toUpperCase() + k.slice(1); };
