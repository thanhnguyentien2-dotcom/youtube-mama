import { useLayoutEffect } from 'preact/hooks';
import { signal } from './signal.ts';

/**
 * Chuyển động nhẹ cho app mượt như YouTube: chuyển trang, thẻ video hiện dần, thanh tải trên cùng.
 * Chỉ dùng Web Animations / CSS có sẵn của trình duyệt (không thêm thư viện).
 * Máy bật "Giảm chuyển động" thì bỏ hết.
 */
export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const canAnimate = (el: Element | null): el is HTMLElement =>
  !!el && typeof (el as HTMLElement).animate === 'function' && !reducedMotion();

const EASE = 'cubic-bezier(.2, .8, .2, 1)';

/** Hướng chuyển trang gần nhất: mở trang mới (đi tới) hay quay lại */
let navDir: 'push' | 'pop' = 'pop';
export const setNavDir = (d: 'push' | 'pop') => { navDir = d; };

/**
 * Trang mới hiện ra: mờ dần vào; mở trang mới thì nội dung trượt nhẹ từ dưới lên (như mở video trên YouTube).
 * Thanh nút dưới cùng trượt lên như một tấm bảng. Phần tử "position: fixed" không bị dịch theo.
 */
export function pageEnter(page: HTMLElement | null): void {
  if (!canAnimate(page)) return;
  const push = navDir === 'push';
  navDir = 'pop';
  page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: push ? 240 : 180, easing: 'ease-out' });
  if (!push) return;
  page.querySelectorAll<HTMLElement>('.wrap > :not(.actbar):not(.refreshing), .awrap').forEach((el, i) => {
    if (i > 5) return;
    el.animate([{ transform: 'translateY(18px)' }, { transform: 'none' }], { duration: 320, delay: i * 30, easing: EASE, fill: 'backwards' });
  });
  page.querySelectorAll<HTMLElement>('.actbar').forEach((el) =>
    el.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 300, delay: 60, easing: EASE, fill: 'backwards' }));
}

/** Video đã hiện một lần trong phiên này thì không làm hiệu ứng lại (quay về trang chủ không bị nháy) */
const seen = new Set<string>();
/** Kéo để làm mới: cho các thẻ hiện dần lại từ đầu */
export const resetReveal = () => seen.clear();

/**
 * Thẻ video hiện dần lần lượt khi cuộn tới (staggered fade-in).
 * Thẻ đang trong màn hình hiện lần lượt ngay; thẻ phía dưới chờ cuộn tới mới hiện.
 */
export function useReveal(ref: { current: HTMLElement | null }, deps: unknown[]): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || !canAnimate(box) || typeof IntersectionObserver !== 'function') return;
    const fresh = Array.from(box.querySelectorAll<HTMLElement>(':scope > [data-vid]'))
      .filter((el) => !seen.has(el.dataset.vid!));
    if (!fresh.length) return;
    let batch = 0;
    let batchTimer: ReturnType<typeof setTimeout> | undefined;
    const show = (el: HTMLElement) => {
      el.classList.remove('pre');
      el.animate([{ opacity: 0, transform: 'translateY(22px) scale(.98)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, delay: Math.min(batch++, 6) * 60, easing: EASE, fill: 'backwards' });
      clearTimeout(batchTimer);
      batchTimer = setTimeout(() => { batch = 0; }, 120);
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        show(e.target as HTMLElement);
      });
    }, { rootMargin: '0px 0px 40px 0px' });
    fresh.forEach((el) => { seen.add(el.dataset.vid!); el.classList.add('pre'); io.observe(el); });
    return () => { io.disconnect(); clearTimeout(batchTimer); fresh.forEach((el) => el.classList.remove('pre')); };
  }, deps);
}

/** Số việc đang tải (mở video, tìm, trang kênh): > 0 thì hiện thanh đỏ chạy trên cùng như YouTube */
export const loadingCount = signal(0);
export function track<T>(p: Promise<T>): Promise<T> {
  loadingCount.set(loadingCount.get() + 1);
  const done = () => loadingCount.set(Math.max(0, loadingCount.get() - 1));
  p.then(done, done);
  return p;
}

/** iOS chỉ hiện trạng thái ":active" (nút lún xuống khi chạm) nếu trang có nghe "touchstart" */
export function enableTouchActive(): void {
  if (typeof document !== 'undefined') document.addEventListener('touchstart', () => {}, { passive: true });
}
