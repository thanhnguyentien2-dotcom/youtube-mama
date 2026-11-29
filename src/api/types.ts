import type {
  BlockedChannel, ChannelInfo, Family, HistoryEntry, LinkedDevice, Question, TrustedChannel, VideoItem,
} from '../../shared/types.ts';

export type Role = 'none' | 'mom' | 'child';
export interface Session { role: Role; familyId?: string; displayName?: string; email?: string }
export type Unsub = () => void;
export type PushState = 'on' | 'off' | 'denied' | 'unsupported' | 'need-install';

export interface Feed { videos: VideoItem[]; categories: string[]; childName: string }
export interface SearchResult {
  videos: VideoItem[];
  /** Video bị ẩn vì có dấu hiệu lừa đảo / tà giáo */
  hiddenCount: number;
  /** Video về đức tin / sức khỏe / thời sự từ kênh con chưa duyệt, đã ẩn */
  unapprovedCount?: number;
  unapprovedTopics?: string[];
}
export interface ChannelPreview { channel: ChannelInfo; videos: VideoItem[] }

export interface Api {
  demo: boolean;
  session(): Promise<Session>;
  signInChild(): Promise<Session>;
  linkMom(code: string): Promise<Session>;
  signOut(): Promise<void>;

  // Màn hình của mẹ
  homeFeed(): Promise<Feed>;
  search(q: string): Promise<SearchResult>;
  watch(videoId: string): Promise<VideoItem | null>;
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
  answer(questionId: string, verdict: 'safe' | 'unsafe', block: boolean): Promise<void>;
  previewChannel(input: string): Promise<ChannelPreview>;
  addTrusted(channelId: string, categories: string[]): Promise<void>;
  setTrustedCategories(channelId: string, categories: string[]): Promise<void>;
  removeTrusted(channelId: string): Promise<void>;
  block(channelId: string): Promise<void>;
  unblock(channelId: string): Promise<void>;
  updateFamily(patch: Partial<Pick<Family, 'childName' | 'categories' | 'keywords' | 'settings'>>): Promise<void>;
  createLinkCode(): Promise<{ code: string; expiresAt: number }>;
  unlinkDevice(deviceId: string): Promise<void>;
  pushState(): Promise<PushState>;
  enablePush(): Promise<PushState>;
}
