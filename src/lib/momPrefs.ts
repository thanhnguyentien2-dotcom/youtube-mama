import { signal } from './signal.ts';
import { TEXT_SIZES, textSizeOf, viewerOf, type TextSize, type ViewerProfile } from '../../shared/types.ts';

/** Những gì con chỉnh cho máy của mẹ (chỉ xem kênh đã duyệt, cỡ chữ). Nhớ lại trên máy để mở app không bị nháy. */
export interface MomPrefs { trustedOnly: boolean; textSize: TextSize; viewer: ViewerProfile }

const KEY = 'ytm-mom-prefs';
const read = (): MomPrefs => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { trustedOnly: p.trustedOnly === true, textSize: textSizeOf(p.textSize), viewer: viewerOf(p.viewer) };
  } catch { return { trustedOnly: false, textSize: 'normal', viewer: viewerOf(null) }; }
};

export const momPrefs = signal<MomPrefs>(read());

function apply(p: MomPrefs) {
  document.documentElement.classList.toggle('kid-mode', p.viewer.mode === 'kid');
  const zoom = TEXT_SIZES.find((t) => t.key === p.textSize)?.zoom ?? 1;
  document.documentElement.style.setProperty('--mom-zoom', String(zoom));
}
apply(momPrefs.get());

export function setMomPrefs(p: Partial<MomPrefs>) {
  const next = { ...momPrefs.get(), ...p };
  next.textSize = textSizeOf(next.textSize);
  next.trustedOnly = next.trustedOnly === true;
  next.viewer = viewerOf(next.viewer);
  const cur = momPrefs.get();
  if (cur.trustedOnly === next.trustedOnly && cur.viewer.call === next.viewer.call && cur.textSize === next.textSize
    && cur.viewer.mode === next.viewer.mode && cur.viewer.minutesPerDay === next.viewer.minutesPerDay) return;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* bộ nhớ bị chặn: vẫn dùng trong phiên này */ }
  apply(next);
  momPrefs.set(next);
}

/** Máy này đang ở chế độ Trẻ em */
export const isKid = (p: MomPrefs = momPrefs.get()) => p.viewer.mode === 'kid';
