// Kiểu dữ liệu dùng chung giữa app (trình duyệt) và Cloud Functions.

export type RiskLevel = 'TRUSTED' | 'NONE' | 'WARN' | 'HIDE';

export interface Risk {
  level: RiskLevel;
  score: number;
  /** Lý do bằng tiếng Việt dễ hiểu, luôn dùng "có dấu hiệu", không khẳng định chắc chắn. */
  reasons: string[];
  /** Bị ẩn vì thuộc chủ đề nhạy cảm (đức tin / sức khỏe / thời sự) mà kênh con chưa duyệt */
  topic?: string;
  /** Bị ẩn vì con bật "mẹ chỉ xem kênh con đã duyệt" mà kênh này chưa duyệt */
  notApproved?: boolean;
  /** Bị khoá vì máy này ở chế độ Trẻ em */
  kid?: boolean;
}

export interface ChannelInfo {
  id: string;
  title: string;
  handle?: string;
  thumb?: string;
  /** ISO time kênh được lập */
  publishedAt?: string;
  videoCount?: number;
  /** Số người đăng ký (YouTube làm tròn); không có nếu kênh ẩn */
  subscriberCount?: number;
  uploadsPlaylistId?: string;
}

export interface VideoInfo {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumb: string;
  embeddable?: boolean;
  /** Thời lượng (giây), nếu biết */
  durationSec?: number;
  /** YouTube xác nhận đây là video Shorts */
  short?: boolean;
  /** Nhãn "nội dung đã chỉnh sửa hoặc tổng hợp" của YouTube, nếu API trả về */
  synthetic?: boolean;
}

/** Video gửi xuống app, đã kèm mức rủi ro. */
export interface VideoItem extends VideoInfo {
  /** Các chủ đề của kênh (một kênh có thể thuộc nhiều chủ đề) */
  categories?: string[];
  risk: Risk;
}

export interface LlmVerdict {
  health_misinfo: boolean;
  sales_scam: boolean;
  sensational_fake_news: boolean;
  ai_generated: boolean;
  /** Có dấu hiệu giáo lý lạ, tà giáo, tiên tri giả, dâng tiền đổi phép lạ */
  heresy?: boolean;
  /** Tiêu đề / ảnh câu view, giật tít */
  clickbait?: boolean;
  /** Phim ngắn "tổng tài", tóm tắt phim Tàu đọc bằng AI, truyện giật tít */
  junk_drama?: boolean;
  reason_vi: string;
}

export type QuestionStatus = 'pending' | 'safe' | 'unsafe';

export interface Question {
  id: string;
  video: VideoItem;
  status: QuestionStatus;
  /** true khi con đã trả lời mà mẹ chưa bấm "Mẹ biết rồi" */
  momUnseen: boolean;
  blockedChannel?: boolean;
  /** Con trả lời an toàn và duyệt luôn kênh này */
  trustedChannel?: boolean;
  createdAt: number;
  answeredAt?: number;
}

export interface HistoryEntry {
  id: string;
  video: VideoItem;
  watchedAt: number;
  /** Máy đã xem (mã máy trong devices) */
  deviceId?: string;
}

export interface TrustedChannel {
  id: string;
  title: string;
  handle?: string;
  thumb?: string;
  /** Một kênh có thể thuộc nhiều chủ đề, ví dụ vừa "Sức khỏe" vừa "Nấu ăn" */
  categories: string[];
  /** Dữ liệu cũ (trước khi có nhiều chủ đề); đọc qua channelCategories() */
  category?: string;
  addedAt: number;
}

/** Tối đa số chủ đề cho một kênh */
export const MAX_CATEGORIES_PER_CHANNEL = 8;

/** Chủ đề của một kênh tin cậy, đọc được cả dữ liệu cũ chỉ có một chủ đề. */
export function channelCategories(t: { categories?: unknown; category?: unknown }): string[] {
  const list = Array.isArray(t.categories) ? t.categories : typeof t.category === 'string' && t.category ? [t.category] : [];
  return [...new Set(list.filter((c): c is string => typeof c === 'string').map((c) => c.trim()).filter(Boolean))]
    .slice(0, MAX_CATEGORIES_PER_CHANNEL);
}

export interface BlockedChannel {
  id: string;
  title: string;
  handle?: string;
  thumb?: string;
  blockedAt: number;
}

export interface FamilySettings {
  notifyOnWarn: boolean;
  notifyOnAsk: boolean;
  /** Chủ đề nhạy cảm chỉ xem từ kênh con đã duyệt: 'faith' | 'health' | 'news' */
  strictTopics?: string[];
  /** Mẹ chỉ xem kênh con đã duyệt: ẩn ô tìm kiếm, không mở video / kênh khác */
  trustedOnly?: boolean;
  /** Cỡ chữ trên máy của mẹ */
  textSize?: TextSize;
}

export type TextSize = 'normal' | 'large' | 'xlarge';
export const TEXT_SIZES: { key: TextSize; label: string; zoom: number }[] = [
  { key: 'normal', label: 'Vừa', zoom: 1 },
  { key: 'large', label: 'To', zoom: 1.12 },
  { key: 'xlarge', label: 'Rất to', zoom: 1.25 },
];
export const textSizeOf = (v: unknown): TextSize => (TEXT_SIZES.some((t) => t.key === v) ? (v as TextSize) : 'normal');

export interface Family {
  id: string;
  childUid: string;
  childName: string;
  categories: string[];
  keywords: string[];
  settings: FamilySettings;
  createdAt: number;
}

export interface LinkedDevice {
  id: string;
  name: string;
  linkedAt: number;
  lastSeenAt?: number;
  /** Bản app máy này đang chạy (mã build), ghi mỗi lần máy tải trang chủ */
  appVersion?: string;
  /** Ai xem trên máy này: người lớn tuổi (mặc định) hay trẻ em */
  profile?: ViewerProfile;
  /** Máy của bé: số giây đã xem trong ngày (giờ Việt Nam), máy chủ cộng dồn */
  kidWatch?: { day: string; sec: number; lastAt: number };
}

/** Kết quả mở một video. timeUp: máy của bé đã hết giờ xem hôm nay. */
export interface WatchResult { video: VideoItem | null; timeUp?: boolean; kidUsedSec?: number; kidDay?: string }

// ---------- Hồ sơ người xem: mỗi máy đã nối là một người xem ----------

/** senior: người lớn tuổi (như trước nay). kid: trẻ nhỏ, chỉ xem kênh Thiếu nhi, không tìm kiếm, có giới hạn giờ. */
export type ViewerMode = 'senior' | 'kid';

export interface ViewerProfile {
  mode: ViewerMode;
  /** Trẻ em: số phút được xem mỗi ngày, 0 = không giới hạn */
  minutesPerDay?: number;
  /** Người lớn tuổi: app gọi người xem là gì. Không có = 'mẹ'. */
  call?: ViewerCall;
}

export const VIEWER_CALLS = ['mẹ', 'bố', 'bà', 'ông', 'ông bà'] as const;
export type ViewerCall = (typeof VIEWER_CALLS)[number];

/** Chủ đề dành cho trẻ em. Máy ở chế độ Trẻ em chỉ thấy kênh có chủ đề này. */
export const KIDS_CATEGORY = 'Thiếu nhi';
export const KID_MINUTE_CHOICES = [30, 45, 60, 90, 0];
export const DEFAULT_KID_MINUTES = 45;
export const SENIOR: ViewerProfile = { mode: 'senior' };

/** Đọc hồ sơ người xem từ dữ liệu bất kỳ (dữ liệu cũ không có hồ sơ = người lớn tuổi). */
export function viewerOf(v: unknown): ViewerProfile {
  const p = (v && typeof v === 'object' ? v : {}) as { mode?: unknown; minutesPerDay?: unknown; call?: unknown };
  if (p.mode !== 'kid') {
    const call = VIEWER_CALLS.find((c) => c === p.call);
    return call ? { mode: 'senior', call } : SENIOR;
  }
  const m = Number(p.minutesPerDay);
  return { mode: 'kid', minutesPerDay: KID_MINUTE_CHOICES.includes(m) ? m : DEFAULT_KID_MINUTES };
}

/** Kênh này hợp với người xem không: trẻ em chỉ kênh Thiếu nhi; người lớn tuổi thì không thấy kênh chỉ dành cho trẻ em. */
export function channelFitsViewer(categories: string[] | undefined, p: ViewerProfile): boolean {
  const cats = categories ?? [];
  if (p.mode === 'kid') return cats.includes(KIDS_CATEGORY);
  return !(cats.length > 0 && cats.every((c) => c === KIDS_CATEGORY));
}

/** Trẻ em mở video ngoài danh sách bố mẹ chọn: khoá lại. */
export function kidLocked<T extends { risk: Risk; categories?: string[] }>(v: T): T {
  if (v.risk.level === 'TRUSTED' && channelFitsViewer(v.categories, { mode: 'kid' })) return v;
  return { ...v, risk: { level: 'HIDE', score: v.risk.score, reasons: ['Video này chưa được chọn cho bé.'], notApproved: true, kid: true } };
}

export const DEFAULT_KEYWORDS = [
  'bác sĩ tiết lộ', 'bỏ thuốc', 'không cần thuốc', 'chữa khỏi', 'khỏi hẳn', 'thần dược',
  'bài thuốc gia truyền', 'sự thật bị che giấu', 'chấn động', 'tin khẩn', 'hiệu quả 100%',
  'chỉ cần uống', 'lá này', 'nước này', 'đừng tin bác sĩ',
  // Câu view, giật tít
  'cực sốc', 'sốc nặng', 'sự thật kinh hoàng', 'rúng động', 'không thể tin nổi', 'xem ngay kẻo', 'bị xóa ngay',
  // Giáo lý lạ, tà giáo (Hội Thánh Tin Lành Việt Nam đã cảnh báo)
  'đức chúa trời mẹ', 'hội thánh của đức chúa trời', 'ahn sahng hong', 'an sang hồng', 'tân thiên địa', 'shincheonji',
  'ngày tận thế là', 'dâng tiền để', 'gieo hạt giống tài chính', 'nhận phép lạ ngay', 'chữa lành 100%',
];

export const DEFAULT_CATEGORIES = ['Bài giảng', 'Thánh ca', 'Sức khỏe', 'Thời sự', 'Nấu ăn'];

export const DEFAULT_SETTINGS: FamilySettings = { notifyOnWarn: true, notifyOnAsk: true, strictTopics: ['faith', 'health', 'news'] };

/** Video Shorts thật (YouTube xác nhận), không hiện cho mẹ. Video ngắn thường (bài hát thiếu nhi 2 phút...) vẫn hiện. */
export function isShort(v: { short?: boolean }): boolean {
  return v.short === true;
}

/** Chế độ "mẹ chỉ xem kênh con đã duyệt": video kênh chưa duyệt bị ẩn với mẹ. */
export function notApproved<T extends { risk: Risk }>(v: T): T {
  if (v.risk.level === 'TRUSTED' || v.risk.level === 'HIDE') return v;
  return { ...v, risk: { level: 'HIDE', score: v.risk.score, reasons: ['Kênh này con chưa duyệt.'], notApproved: true } };
}
