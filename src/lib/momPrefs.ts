import { signal } from './signal.ts';
import { TEXT_SIZES, textSizeOf, type TextSize } from '../../shared/types.ts';

/** Những gì con chỉnh cho máy của mẹ (chỉ xem kênh đã duyệt, cỡ chữ). Nhớ lại trên máy để mở app không bị nháy. */
export interface MomPrefs { trustedOnly: boolean; textSize: TextSize }

const KEY = 'ytm-mom-prefs';
const read = (): MomPrefs => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { trustedOnly: p.trustedOnly === true, textSize: textSizeOf(p.textSize) };
  } catch { return { trustedOnly: false, textSize: 'normal' }; }
};

export const momPrefs = signal<MomPrefs>(read());

function apply(p: MomPrefs) {
  const zoom = TEXT_SIZES.find((t) => t.key === p.textSize)?.zoom ?? 1;
  document.documentElement.style.setProperty('--mom-zoom', String(zoom));
}
apply(momPrefs.get());

export function setMomPrefs(p: Partial<MomPrefs>) {
  const next = { ...momPrefs.get(), ...p };
  next.textSize = textSizeOf(next.textSize);
  next.trustedOnly = next.trustedOnly === true;
  const cur = momPrefs.get();
  if (cur.trustedOnly === next.trustedOnly && cur.textSize === next.textSize) return;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* bộ nhớ bị chặn: vẫn dùng trong phiên này */ }
  apply(next);
  momPrefs.set(next);
}
