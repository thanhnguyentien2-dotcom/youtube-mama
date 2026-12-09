import { useEffect, useState } from 'preact/hooks';
import { crossFade, setNavDir } from './motion.ts';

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
    const f = () => {
      const r = parse();
      // Quay về trang chủ: trở lại đúng chỗ đang xem dở trong danh sách, không bắt kéo lại từ đầu
      const y = isHome(r.path) ? homeScroll : 0;
      // Trang cũ mờ đi, trang mới hiện lên (máy không hỗ trợ thì đổi ngay)
      crossFade(async () => {
        setR(r);
        window.scrollTo(0, 0);
        if (!y) return;
        // Chờ trang mới vẽ xong rồi mới cuộn về chỗ cũ
        await new Promise((ok) => setTimeout(ok, 0));
        window.scrollTo(0, y);
        requestAnimationFrame(() => requestAnimationFrame(() => { if (window.scrollY !== y) window.scrollTo(0, y); }));
      });
    };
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
/** Vị trí cuộn của trang chủ lúc mở video, để quay lại đúng chỗ. */
let homeScroll = 0;
const rememberHomeScroll = () => { if (isHome(parse().path)) homeScroll = window.scrollY; };

export function navigate(to: string) {
  if (isHome(to)) { goHome(); return; }
  rememberHomeScroll();
  setNavDir('push');
  // Nhớ trang nằm dưới (trang chủ hay trang quản lý) để biết lùi lại có về đúng trang chủ không
  if (depth() > 0) history.replaceState({ d: 1, base: history.state.base }, '', '#' + to);
  else history.pushState({ d: 1, base: parse().path }, '', '#' + to);
  dispatchEvent(new HashChangeEvent('hashchange'));
}
export const replace = (to: string) => { if (!isHome(to)) rememberHomeScroll(); history.replaceState({ d: isHome(to) ? 0 : depth() }, '', '#' + to); dispatchEvent(new HashChangeEvent('hashchange')); };

/**
 * Mở app thẳng vào một trang con (bấm link video, thông báo...) thì chưa có trang chủ phía sau,
 * bấm Back của điện thoại sẽ thoát app. Chèn trang chủ vào dưới để Back về trang chủ.
 * Trang quản lý của con (/con...) giữ nguyên như cũ.
 */
function ensureHomeBelow() {
  const path = parse().path;
  if (isHome(path) || path.startsWith('/con') || depth() > 0) return;
  const here = location.hash;
  history.replaceState({ d: 0 }, '', '#/');
  history.pushState({ d: 1, base: '/' }, '', here);
}
if (typeof window !== 'undefined') ensureHomeBelow();

/** Về thẳng trang chủ (trang chủ tự tải lại danh sách mỗi lần mở). */
export function goHome() {
  if (depth() > 0 && history.state?.base === '/') history.back();
  else replace('/');
}
