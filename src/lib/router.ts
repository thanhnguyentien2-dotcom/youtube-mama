import { useEffect, useState } from 'preact/hooks';

export interface Route { path: string; parts: string[]; query: URLSearchParams }

function parse(): Route {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [p, qs = ''] = raw.split('?');
  const path = p.startsWith('/') ? p : '/' + p;
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(qs) };
}

export function useRoute(): Route {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const f = () => { setR(parse()); window.scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

/**
 * Lịch sử chỉ có tối đa 2 bậc: trang chủ → trang đang xem.
 * Mở trang mới từ một trang con thì thay chỗ trang con đó, nên nút "Quay lại" trong app
 * và nút "Back" của điện thoại luôn đưa về thẳng trang chủ.
 */
const depth = (): number => (typeof history.state?.d === 'number' ? history.state.d : 0);
const isHome = (to: string) => to === '/' || to === '';

export function navigate(to: string) {
  if (isHome(to)) { goHome(); return; }
  // Nhớ trang nằm dưới (trang chủ hay trang quản lý) để biết lùi lại có về đúng trang chủ không
  if (depth() > 0) history.replaceState({ d: 1, base: history.state.base }, '', '#' + to);
  else history.pushState({ d: 1, base: parse().path }, '', '#' + to);
  dispatchEvent(new HashChangeEvent('hashchange'));
}
export const replace = (to: string) => { history.replaceState({ d: isHome(to) ? 0 : depth() }, '', '#' + to); dispatchEvent(new HashChangeEvent('hashchange')); };

/** Về thẳng trang chủ (trang chủ tự tải lại danh sách mỗi lần mở). */
export function goHome() {
  if (depth() > 0 && history.state?.base === '/') history.back();
  else replace('/');
}
