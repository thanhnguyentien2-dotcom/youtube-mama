import type {
  TextSize, ViewerProfile, BlockedChannel, ChannelInfo, Family, HistoryEntry, LinkedDevice, Question, TrustedChannel, VideoItem, WatchResult,
} from '../../shared/types.ts';

export type Role = 'none' | 'mom' | 'child';
export interface Session { role: Role; familyId?: string; displayName?: string; email?: string }
export type Unsub = () => void;
export type PushState = 'on' | 'off' | 'denied' | 'unsupported' | 'need-install';

export interface Feed {
  videos: VideoItem[]; categories: string[]; childName: string;
  /** Con bật "mẹ chỉ xem kênh con đã duyệt": ẩn ô tìm kiếm */
  trustedOnly?: boolean;
  textSize?: TextSize;
  /** Hồ sơ người xem của máy này (người lớn tuổi / trẻ em) */
  viewer?: ViewerProfile;
  /** Máy của bé: số giây đã xem hôm nay theo máy chủ */
  kidUsedSec?: number;
  /** Ngày (giờ Việt Nam, YYYY-MM-DD) của kidUsedSec */
  kidDay?: string;
}
export interface SearchResult {
  videos: VideoItem[];
  /** Video bị ẩn vì có dấu hiệu lừa đảo / tà giáo */
  hiddenCount: number;
}
export interface ChannelPreview { channel: ChannelInfo; videos: VideoItem[] }
export interface ChannelPage {
  channel: ChannelInfo; trusted: boolean; blocked: boolean; videos: VideoItem[]; hiddenCount: number;
  /** Con bật "mẹ chỉ xem kênh con đã duyệt" và kênh này chưa duyệt */
  locked?: boolean;
}

export interface Api {
  demo: boolean;
  session(): Promise<Session>;
  signInChild(): Promise<Session>;
  linkMom(code: string): Promise<Session>;
  signOut(): Promise<void>;

  // Màn hình của mẹ
  /** round: đổi mỗi lần mở app để danh sách được xáo khác đi (recent: video vừa đứng đầu lần trước); giữ nguyên thì thứ tự giữ nguyên */
  homeFeed(round?: { seed: number; recent?: string[] }): Promise<Feed>;
  search(q: string): Promise<SearchResult>;
  watch(videoId: string): Promise<WatchResult>;
  /** Máy của bé báo số giây vừa xem; trả về tổng hôm nay theo máy chủ */
  kidTick(sec: number): Promise<{ usedSec: number; day: string; minutesPerDay: number }>;
  channelPage(channelId: string): Promise<ChannelPage>;
  ask(videoId: string): Promise<void>;
  onAnswers(cb: (qs: Question[]) => void): Unsub;
  ackAnswer(questionId: string): Promise<void>;

  // Màn hình của con
  onFamily(cb: (f: Family) => void): Unsub;
  onQuestions(cb: (qs: Question[]) => void): Unsub;
  onHistory(cb: (h: HistoryEntry[]) => void): Unsub;
  onTrusted(cb: (t: TrustedChannel[]) => void): Unsub;
  onBlocked(cb: (b: BlockedChannel[]) => void): Unsub;
  onDevices(cb: (d: LinkedDevice[]) => void): Unsub;
  /** trust: an toàn và duyệt luôn kênh (mẹ thấy video kênh này ở trang chủ) */
  answer(questionId: string, verdict: 'safe' | 'unsafe', block: boolean, trust?: boolean): Promise<void>;
  previewChannel(input: string): Promise<ChannelPreview>;
  addTrusted(channelId: string, categories: string[]): Promise<void>;
  setTrustedCategories(channelId: string, categories: string[]): Promise<void>;
  removeTrusted(channelId: string): Promise<void>;
  block(channelId: string): Promise<void>;
  unblock(channelId: string): Promise<void>;
  updateFamily(patch: Partial<Pick<Family, 'childName' | 'categories' | 'keywords' | 'settings'>>): Promise<void>;
  /** profile: máy sắp nối dành cho ai */
  createLinkCode(profile?: ViewerProfile): Promise<{ code: string; expiresAt: number }>;
  setDeviceProfile(deviceId: string, patch: { name?: string; profile?: ViewerProfile }): Promise<void>;
  unlinkDevice(deviceId: string): Promise<void>;
  pushState(): Promise<PushState>;
  enablePush(): Promise<PushState>;
}
