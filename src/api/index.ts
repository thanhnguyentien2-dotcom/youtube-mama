import type { Api } from './types.ts';

const CONFIG_KEY = 'ytm-firebase-config';

/**
 * Trên Firebase Hosting, địa chỉ /__/firebase/init.json tự trả về cấu hình web của project,
 * nên không cần sửa file cấu hình nào. Ở nơi khác (xem thử, máy cá nhân) app chạy bằng dữ liệu mẫu.
 * Thêm ?demo vào địa chỉ để luôn chạy bằng dữ liệu mẫu.
 */
export async function loadApi(): Promise<Api> {
  const forceDemo = new URLSearchParams(location.search).has('demo') || import.meta.env.MODE === 'demo';
  if (!forceDemo) {
    let config: any = null;
    try {
      const r = await fetch('/__/firebase/init.json', { cache: 'no-cache' });
      const type = r.headers.get('content-type') || '';
      if (r.ok && type.includes('json')) {
        config = await r.json();
        if (config?.apiKey && config?.projectId) {
          try { localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); } catch { /* bỏ qua */ }
        }
      }
    } catch {
      // Mất mạng: dùng cấu hình đã nhớ từ lần mở trước (cấu hình web của Firebase là công khai, không phải mật khẩu).
      // Không có thì đây không phải bản trên Firebase: dùng dữ liệu mẫu.
      try { config = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null'); } catch { config = null; }
    }
    if (config?.apiKey && config?.projectId) {
      const { firebaseApi } = await import('./firebase.ts');
      return firebaseApi(config);
    }
  }
  const { demoApi } = await import('./demo.ts');
  return demoApi();
}
