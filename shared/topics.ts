// Chủ đề nhạy cảm: đức tin, sức khỏe, thời sự.
// Với các chủ đề này, video từ kênh con CHƯA duyệt sẽ bị ẩn khi mẹ tìm kiếm (con bật / tắt từng chủ đề).

export type StrictTopic = 'faith' | 'health' | 'news';

export const STRICT_TOPICS: { key: StrictTopic; label: string; hint: string }[] = [
  { key: 'faith', label: 'Đức tin', hint: 'Bài giảng, Kinh Thánh, thánh ca, cầu nguyện' },
  { key: 'health', label: 'Sức khỏe', hint: 'Bệnh, thuốc, chữa trị, dinh dưỡng' },
  { key: 'news', label: 'Thời sự', hint: 'Tin tức, chính trị, kinh tế, giá vàng' },
];

export const DEFAULT_STRICT_TOPICS: StrictTopic[] = ['faith', 'health', 'news'];

const WORDS: Record<StrictTopic, string[]> = {
  faith: [
    'chúa', 'giê-xu', 'giêxu', 'jesus', 'đức chúa trời', 'thiên chúa', 'thượng đế', 'thánh linh', 'đức thánh linh',
    'kinh thánh', 'thánh kinh', 'tin lành', 'phúc âm', 'bài giảng', 'giảng đạo', 'giảng luận', 'mục sư', 'truyền đạo',
    'hội thánh', 'nhà thờ', 'thánh ca', 'thánh nhạc', 'tôn vinh', 'cầu nguyện', 'lời chúa', 'sứ đồ', 'tiên tri',
    'cơ đốc', 'tín hữu', 'báp-têm', 'báp têm', 'thờ phượng', 'ân điển', 'cứu rỗi', 'thiên đàng', 'tận thế', 'phép lạ',
    'sermon', 'worship', 'bible', 'gospel',
  ],
  health: [
    'sức khỏe', 'sức khoẻ', 'bệnh', 'thuốc', 'bác sĩ', 'chữa', 'điều trị', 'huyết áp', 'tiểu đường', 'đường huyết',
    'mỡ máu', 'tim mạch', 'đột quỵ', 'ung thư', 'xương khớp', 'đau khớp', 'gout', 'gút', 'gan', 'thận', 'dạ dày',
    'mất ngủ', 'tai biến', 'dinh dưỡng', 'thực phẩm chức năng', 'vitamin', 'giảm cân', 'trường thọ', 'đông y', 'thảo dược',
  ],
  news: [
    'thời sự', 'tin tức', 'bản tin', 'tin nóng', 'tin mới', 'chính phủ', 'quốc hội', 'thủ tướng', 'chủ tịch', 'bộ trưởng',
    'chiến tranh', 'biển đông', 'giá vàng', 'giá xăng', 'chứng khoán', 'kinh tế', 'lương hưu', 'bảo hiểm xã hội',
    'thời tiết', 'bão', 'lũ', 'vụ án', 'bắt giữ', 'khởi tố',
  ],
};

const norm = (s: string) => ` ${(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, ' ')} `;

/** Những chủ đề nhạy cảm mà đoạn chữ (câu tìm, tiêu đề video) nhắc tới. So khớp theo nguyên chữ. */
export function topicsOf(text: string): StrictTopic[] {
  const t = norm(text);
  return (Object.keys(WORDS) as StrictTopic[]).filter((k) => WORDS[k].some((w) => t.includes(` ${w} `)));
}

export const topicLabel = (k: StrictTopic) => STRICT_TOPICS.find((t) => t.key === k)?.label ?? k;

/** Chủ đề nhạy cảm đang bật mà video này (hoặc câu mẹ tìm) thuộc về, nếu có. */
export function strictTopicFor(query: string, video: { title: string; description?: string }, enabled: StrictTopic[]): StrictTopic | undefined {
  if (!enabled.length) return undefined;
  const hits = new Set([...topicsOf(query), ...topicsOf(`${video.title} ${(video.description ?? '').slice(0, 300)}`)]);
  return enabled.find((k) => hits.has(k));
}

/** Các chủ đề đang bật trong cài đặt; chưa cài thì bật cả ba. */
export function enabledStrictTopics(settings: { strictTopics?: unknown } | undefined): StrictTopic[] {
  const v = settings?.strictTopics;
  if (!Array.isArray(v)) return DEFAULT_STRICT_TOPICS;
  return DEFAULT_STRICT_TOPICS.filter((k) => v.includes(k));
}

/** Video của kênh con đã duyệt có khớp với câu mẹ tìm không. */
export function matchesQuery(q: string, video: { title: string; channelTitle?: string; categories?: string[] }): boolean {
  const words = norm(q).trim().split(' ').filter((w) => w.length > 1);
  if (!words.length) return false;
  const hay = norm(`${video.title} ${video.channelTitle ?? ''} ${(video.categories ?? []).join(' ')}`);
  const hit = words.filter((w) => hay.includes(` ${w} `)).length;
  // Câu ngắn: phải có đủ mọi chữ ("bài giảng" không khớp "bài tập"); câu dài: ít nhất 3/4 số chữ
  return words.length <= 3 ? hit === words.length : hit >= Math.ceil(words.length * 0.75);
}

interface Rankable { title: string; description?: string; risk: { level: string; topic?: string; reasons: string[] } }

/**
 * Video kênh chưa duyệt thuộc chủ đề nhạy cảm: KHÔNG ẩn, chỉ gắn dấu cảnh báo "Kênh con chưa duyệt".
 * Mẹ vẫn xem được, có thể bấm "Hỏi con".
 */
export function markUnapproved<T extends Rankable>(items: T[], query: string, enabled: StrictTopic[]): T[] {
  return items.map((v) => {
    if (v.risk.level !== 'NONE' && v.risk.level !== 'WARN') return v;
    const t = strictTopicFor(query, v, enabled);
    if (!t) return v;
    const label = topicLabel(t);
    return { ...v, risk: { ...v.risk, topic: label, reasons: [`Video về ${label.toLowerCase()} từ kênh con chưa duyệt`, ...v.risk.reasons] } };
  });
}

/** Thứ tự cho mẹ: kênh con duyệt trước, rồi video bình thường, kênh chưa duyệt, cuối cùng video bị cảnh báo. */
export function rankForMom<T extends Rankable>(items: T[]): T[] {
  const p = (v: T) => (v.risk.level === 'TRUSTED' ? 0 : v.risk.level === 'WARN' ? 3 : v.risk.topic ? 2 : 1);
  return items.map((v, i) => [v, i] as const).sort((a, b) => p(a[0]) - p(b[0]) || a[1] - b[1]).map(([v]) => v);
}
