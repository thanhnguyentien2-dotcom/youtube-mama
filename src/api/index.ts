import type { Api } from './types.ts';

/**
 * Trên Firebase Hosting, địa chỉ /__/firebase/init.json tự trả về cấu hình web của project,
 * nên không cần sửa file cấu hình nào. Ở nơi khác (xem thử, máy cá nhân) app chạy bằng dữ liệu mẫu.
 * Thêm ?demo vào địa chỉ để luôn chạy bằng dữ liệu mẫu.
 */
export async function loadApi(): Promise<Api> {
  const forceDemo = new URLSearchParams(location.search).has('demo') || import.meta.env.MODE === 'demo';
  if (!forceDemo) {
    try {
      const r = await fetch('/__/firebase/init.json', { cache: 'no-cache' });
      const type = r.headers.get('content-type') || '';
      if (r.ok && type.includes('json')) {
        const config = await r.json();
        if (config?.apiKey && config?.projectId) {
          const { firebaseApi } = await import('./firebase.ts');
          return firebaseApi(config);
        }
      }
    } catch { /* không có Firebase: dùng dữ liệu mẫu */ }
  }
  const { demoApi } = await import('./demo.ts');
  return demoApi();
}
