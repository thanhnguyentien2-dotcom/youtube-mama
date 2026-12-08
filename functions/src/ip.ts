// Chọn địa chỉ IP người gọi từ header X-Forwarded-For. Hàm thuần (không import firebase) để test được.
// Phần bên TRÁI của X-Forwarded-For do máy khách tự điền nên giả được; chỉ tin các mục thêm bởi
// hạ tầng Google ở bên PHẢI: duyệt từ phải sang trái, bỏ qua IP không hợp lệ / nội bộ / máy chủ Google.
import { isIP } from 'node:net';

/** Mở rộng IPv6 (xử lý '::') thành 8 nhóm 16 bit; null nếu không hợp lệ. */
function groups6(ip: string): number[] | null {
  let s = ip;
  const v4 = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const p = v4[2].split('.').map(Number);
    s = v4[1] + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  let all: string[];
  if (halves.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    all = [...head, ...Array<string>(fill).fill('0'), ...tail];
  } else all = head;
  if (all.length !== 8) return null;
  const nums = all.map((h) => parseInt(h, 16));
  return nums.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff) ? null : nums;
}

function ipv4Skip(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 169 && b === 254)
    || (a === 35 && b === 191)                       // 35.191.0.0/16 (Google LB)
    || (a === 130 && b === 211 && Number(ip.split('.')[2]) < 4); // 130.211.0.0/22 (Google LB)
}

/** Trả về IP đã chuẩn hoá (IPv6 gom về /64) hoặc null nếu cần bỏ qua. */
function normalize(raw: string): string | null {
  const ip = raw.trim();
  const kind = isIP(ip);
  if (!kind) return null;
  if (kind === 4) return ipv4Skip(ip) ? null : ip;
  const g = groups6(ip);
  if (!g) return null;
  // IPv4-mapped (::ffff:a.b.c.d): xử lý như IPv4
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    const v4 = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
    return ipv4Skip(v4) ? null : v4;
  }
  if (g.slice(0, 7).every((x) => x === 0) && (g[7] === 1 || g[7] === 0)) return null; // ::1, ::
  if ((g[0] & 0xfe00) === 0xfc00) return null; // fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return null; // fe80::/10
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64`;
}

/**
 * CẢNH BÁO: cách này dựa vào việc Cloud Functions/Cloud Run chỉ có hạ tầng Google thêm vào bên phải X-Forwarded-For.
 * Nếu đặt thêm một lớp phía trước (load balancer, tên miền riêng, rewrite của Firebase Hosting...) thì mục ngoài cùng
 * bên phải có thể trở thành IP của proxy đó, khiến mọi người dùng chung MỘT bucket giới hạn theo IP và bị chặn lẫn nhau.
 * Khi đổi hạ tầng hãy kiểm tra lại (xem log 'Nguồn IP người gọi' trong guard.ts).
 */
export function pickIp(xff: string | string[] | undefined, fallback: string | undefined): string {
  const header = Array.isArray(xff) ? xff.join(',') : xff ?? '';
  const parts = header.split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const ip = normalize(parts[i]);
    if (ip) return ip.slice(0, 64);
  }
  return (fallback || 'unknown').slice(0, 64);
}
