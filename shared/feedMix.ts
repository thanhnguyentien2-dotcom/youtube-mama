// Xáo trộn trang chủ cho giống app YouTube: mỗi lần mở app một thứ tự khác,
// nhưng vẫn chỉ gồm video từ các kênh đã chọn (việc lọc làm trước khi gọi hàm này).
//  - Video mới được ưu tiên hơn video cũ, nhưng video cũ vẫn có cơ hội lên đầu.
//  - Video máy này đã xem, và video vừa đứng đầu ở lần mở trước, bị đẩy xuống dưới.
//  - Không để một kênh chiếm nhiều ô liền nhau.
//  - Cùng một "hạt giống" (seed) thì ra cùng thứ tự: mẹ xem xong video, quay lại trang chủ vẫn thấy danh sách quen.

export interface Mixable { id: string; channelId: string; publishedAt: string }

export interface MixOptions {
  /** Số bất kỳ; mỗi lần mở app nên dùng một số mới */
  seed: number;
  /** id các video máy này đã xem */
  watched?: Iterable<string>;
  /** id các video vừa đứng đầu danh sách ở mấy lần mở app trước: đẩy xuống để lần này thấy video khác */
  recent?: Iterable<string>;
  now?: number;
  limit?: number;
}

const DAY = 86_400_000;
/** Sau chừng này ngày thì độ "mới" giảm còn khoảng một nửa */
const HALF_LIFE_DAYS = 5;
/** Phần ai cũng có, để video cũ vẫn thỉnh thoảng được lên đầu */
const BASE_WEIGHT = 0.2;
/** Video đã xem chỉ còn chừng này phần cơ hội lên đầu */
const WATCHED_FACTOR = 0.1;
/** Video vừa đứng đầu ở lần mở trước chỉ còn chừng này phần cơ hội lên đầu lần này */
const RECENT_FACTOR = 0.2;

/** Bộ sinh số ngẫu nhiên nhỏ gọn có seed (mulberry32), cho kết quả giống nhau trên máy chủ và trình duyệt */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Băm id video thành số, để mỗi video có số ngẫu nhiên riêng không phụ thuộc vị trí trong danh sách */
function hash(s: string, seed: number): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return rng(h)();
}

export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function mixFeed<T extends Mixable>(items: T[], opts: MixOptions): T[] {
  const now = opts.now ?? Date.now();
  const watched = new Set(opts.watched ?? []);
  const recent = new Set(opts.recent ?? []);
  // Bốc ngẫu nhiên có trọng số (Efraimidis–Spirakis): khóa = u^(1/w), khóa lớn đứng trước.
  // Số u gắn với id video nên khi một video vừa được xem thì chỉ video đó tụt xuống, các video khác giữ nguyên thứ tự.
  const keyed = items.map((v) => {
    const age = Math.max(0, (now - (Date.parse(v.publishedAt) || 0)) / DAY);
    let w = BASE_WEIGHT + Math.pow(0.5, age / HALF_LIFE_DAYS);
    if (watched.has(v.id)) w *= WATCHED_FACTOR;
    if (recent.has(v.id)) w *= RECENT_FACTOR;
    const u = Math.max(hash(v.id, opts.seed), 1e-12);
    return { v, key: Math.log(u) / w };
  });
  keyed.sort((a, b) => b.key - a.key);
  return spreadChannels(keyed.map((k) => k.v), opts.limit ?? items.length);
}

/** Lấy lần lượt theo thứ tự đã xáo, nhưng tránh kênh vừa xuất hiện ở 2 ô trước (nếu còn kênh khác để chọn). */
function spreadChannels<T extends Mixable>(list: T[], limit: number): T[] {
  const left = [...list];
  const out: T[] = [];
  while (left.length && out.length < limit) {
    const recent = out.slice(-2).map((v) => v.channelId);
    let i = left.findIndex((v) => !recent.includes(v.channelId));
    if (i < 0) i = left.findIndex((v) => v.channelId !== recent[recent.length - 1]);
    if (i < 0) i = 0;
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}
