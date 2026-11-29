// Kiểu dữ liệu dùng chung giữa app (trình duyệt) và Cloud Functions.

export type RiskLevel = 'TRUSTED' | 'NONE' | 'WARN' | 'HIDE';

export interface Risk {
  level: RiskLevel;
  score: number;
  /** Lý do bằng tiếng Việt dễ hiểu, luôn dùng "có dấu hiệu", không khẳng định chắc chắn. */
  reasons: string[];
}

export interface ChannelInfo {
  id: string;
  title: string;
  handle?: string;
  thumb?: string;
  /** ISO time kênh được lập */
  publishedAt?: string;
  videoCount?: number;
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
  createdAt: number;
  answeredAt?: number;
}

export interface HistoryEntry {
  id: string;
  video: VideoItem;
  watchedAt: number;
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
}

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
}

export const DEFAULT_KEYWORDS = [
  'bác sĩ tiết lộ', 'bỏ thuốc', 'không cần thuốc', 'chữa khỏi', 'khỏi hẳn', 'thần dược',
  'bài thuốc gia truyền', 'sự thật bị che giấu', 'chấn động', 'tin khẩn', 'hiệu quả 100%',
  'chỉ cần uống', 'lá này', 'nước này', 'đừng tin bác sĩ',
];

export const DEFAULT_CATEGORIES = ['Thời sự', 'Nấu ăn', 'Sức khỏe', 'Ca nhạc'];

export const DEFAULT_SETTINGS: FamilySettings = { notifyOnWarn: true, notifyOnAsk: true };
