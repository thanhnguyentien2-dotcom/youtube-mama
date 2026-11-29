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

export const navigate = (to: string) => { location.hash = to; };
export const replace = (to: string) => { history.replaceState(null, '', '#' + to); dispatchEvent(new HashChangeEvent('hashchange')); };

/** Quay lại trang trước, nếu không có thì về trang chủ. */
export function goBack(fallback = '/') {
  if (history.length > 1 && sessionStorage.getItem('ytm-nav') === '1') history.back();
  else replace(fallback);
}
addEventListener('hashchange', () => { try { sessionStorage.setItem('ytm-nav', '1'); } catch { /* */ } });
