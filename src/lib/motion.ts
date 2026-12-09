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

const EASE = 'cubic-bezier(.22, .8, .3, 1)';

/** Đang có chuyển cảnh mờ dần (View Transitions) cho lần đổi trang này: trang mới không tự mờ thêm lần nữa */
let crossFading = false;

/**
 * Đổi trang bằng chuyển cảnh mờ dần của trình duyệt: trang cũ mờ đi, trang mới hiện lên cùng lúc,
 * không có khoảng trắng hay nháy giữa hai trang (Chrome / Android, Safari 18+).
 * Máy cũ hoặc bật "Giảm chuyển động" thì đổi ngay như trước.
 */
export function crossFade(update: () => void | Promise<void>): void {
  const doc = typeof document !== 'undefined' ? document : null;
  if (!doc || typeof doc.startViewTransition !== 'function' || reducedMotion() || doc.visibilityState !== 'visible') {
    void update();
    return;
  }
  crossFading = true;
  try {
    const t = doc.startViewTransition(async () => { await update(); });
    t.finished.finally(() => { crossFading = false; });
  } catch {
    crossFading = false;
    void update();
  }
}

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
  // Trình duyệt đã làm mờ dần cả trang thì thôi, chỉ thêm cái nhích nhẹ bên dưới
  if (!crossFading) page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: push ? 200 : 160, easing: 'ease-out' });
  if (!push) return;
  // Nhích lên 8px thôi: đủ thấy trang mới mở, không làm chóng mặt
  page.querySelectorAll<HTMLElement>('.wrap > :not(.actbar):not(.refreshing), .awrap').forEach((el, i) => {
    if (i > 3) return;
    el.animate([{ transform: 'translateY(8px)' }, { transform: 'none' }], { duration: 260, delay: i * 30, easing: EASE, fill: 'backwards' });
  });
  page.querySelectorAll<HTMLElement>('.actbar').forEach((el) =>
    el.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 260, delay: 40, easing: EASE, fill: 'backwards' }));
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
      el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
        { duration: 260, delay: Math.min(batch++, 4) * 45, easing: EASE, fill: 'backwards' });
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
