// Chấm điểm rủi ro video. Hàm thuần, chạy được cả trên máy chủ lẫn ở chế độ demo.
import type { ChannelInfo, LlmVerdict, Risk, VideoInfo } from './types.ts';

const DAY = 86_400_000;

export interface RiskContext {
  trusted: Set<string>;
  blocked: Set<string>;
  keywords: string[];
  /** số gia đình đã báo xấu kênh này */
  reportCount: number;
  now?: number;
}

const norm = (s: string) => (s || '').normalize('NFC').toLowerCase();

const PHONE = /(?:\+?84|\b0)[\s.\-]?[235789](?:[\s.\-]?\d){8}\b/;

export function uppercaseRatio(title: string): number {
  const letters = title.match(/\p{L}/gu) || [];
  if (letters.length < 10) return 0;
  const upper = letters.filter((c) => c !== c.toLowerCase() && c === c.toUpperCase()).length;
  return upper / letters.length;
}

const JUNK = [
  'tổng tài', 'xuyên không', 'trọng sinh', 'hào môn', 'thiếu gia', 'nữ cường', 'cô vợ bé nhỏ', 'vợ yêu của',
  'cưới trước yêu sau', 'ngược luyến', 'sủng ngọt', 'đoản văn', 'review phim', 'tóm tắt phim', 'tóm tắt truyện',
  'phim ngắn trung quốc', 'phim tàu', 'phim ngắn hay', 'truyện ngôn tình', 'ngôn tình', 'full bộ', 'trọn bộ phim ngắn',
];

/** Chữ đầu tiên khớp danh sách phim ngắn / tóm tắt phim giật tít, nếu có. */
export function junkDrama(text: string): string | undefined {
  const t = norm(text);
  return JUNK.find((k) => t.includes(k));
}

/** Điểm từ các quy tắc (chưa có AI). Trả null nếu đã quyết định TRUSTED/HIDE theo danh sách. */
export function scoreVideo(
  v: VideoInfo,
  ch: ChannelInfo | undefined,
  ctx: RiskContext,
  llm?: LlmVerdict | null,
): Risk {
  if (ctx.blocked.has(v.channelId)) {
    return { level: 'HIDE', score: 99, reasons: ['Kênh này con đã chặn'] };
  }
  if (ctx.reportCount >= 3) {
    return { level: 'HIDE', score: 99, reasons: [`Kênh này đã bị ${ctx.reportCount} gia đình khác báo là đáng ngờ`] };
  }
  if (ctx.trusted.has(v.channelId)) {
    return { level: 'TRUSTED', score: 0, reasons: ['Kênh này con đã chọn'] };
  }

  // Phim ngắn "tổng tài", tóm tắt phim Tàu đọc bằng AI, truyện giật tít: ẩn hẳn
  const junk = junkDrama(`${v.title}\n${v.description.slice(0, 300)}`);
  if (junk || llm?.junk_drama) {
    return { level: 'HIDE', score: 99, reasons: ['Phim ngắn kiểu "tổng tài", tóm tắt phim / truyện giật tít, thường làm bằng AI' + (junk ? ` (có chữ "${junk}")` : '')] };
  }

  const now = ctx.now ?? Date.now();
  const reasons: string[] = [];
  let score = 0;

  if (ch?.publishedAt) {
    const ageDays = Math.max(1, (now - Date.parse(ch.publishedAt)) / DAY);
    if (ageDays < 180) {
      score += 2;
      const months = Math.round(ageDays / 30);
      reasons.push(months < 1 ? 'Kênh mới lập chưa tới 1 tháng' : `Kênh mới lập khoảng ${months} tháng`);
    }
    if (ch.videoCount != null && ch.videoCount / ageDays > 3) {
      score += 2;
      reasons.push(`Đăng khoảng ${Math.round(ch.videoCount / ageDays)} video mỗi ngày, có dấu hiệu làm hàng loạt bằng máy`);
    }
  }

  const text = norm(`${v.title}\n${v.description}`);
  const hits = [...new Set(ctx.keywords.map(norm).map((k) => k.trim()).filter(Boolean))]
    .filter((k) => text.includes(k))
    .slice(0, 3);
  if (hits.length) {
    score += hits.length;
    reasons.push('Có cụm từ hay gặp ở video lừa đảo: ' + hits.map((h) => `"${h}"`).join(', '));
  }

  const desc = norm(v.description);
  if (PHONE.test(desc) || desc.includes('zalo') || desc.includes('đặt hàng')) {
    score += 1;
    reasons.push('Phần mô tả có số điện thoại, Zalo hoặc lời mời đặt hàng');
  }

  if (uppercaseRatio(v.title) > 0.6) {
    score += 1;
    reasons.push('Tiêu đề viết hoa gần hết, kiểu giật gân');
  } else if (/!{2,}|\?!|[🔥😱⚠️‼❗🆘]/u.test(v.title)) {
    score += 1;
    reasons.push('Tiêu đề kiểu câu view, giật tít');
  }

  if (llm) {
    let ai = 0;
    const add = (flag: boolean | undefined, text: string, pts = 2) => {
      if (flag && ai < 4) { ai += pts; reasons.push(text); }
    };
    add(llm.health_misinfo, 'AI kiểm tra thấy có dấu hiệu thông tin sức khỏe sai lệch');
    add(llm.sales_scam, 'AI kiểm tra thấy có dấu hiệu lừa bán hàng');
    add(llm.sensational_fake_news, 'AI kiểm tra thấy có dấu hiệu tin giật gân, tin giả');
    add(llm.ai_generated, 'Có dấu hiệu giọng đọc hoặc hình ảnh làm bằng AI');
    add(llm.clickbait, 'AI kiểm tra thấy tiêu đề có dấu hiệu câu view, giật tít', 1);
    score += ai;
    // Tà giáo nặng nhất, tính riêng ngoài trần 4 điểm: riêng dấu hiệu này đã cảnh báo, thêm một dấu hiệu nữa là ẩn
    if (llm.heresy) {
      score += 4;
      reasons.push('AI kiểm tra thấy có dấu hiệu giáo lý lạ, không theo Kinh Thánh (có thể là tà giáo)');
    }
    if ((ai > 0 || llm.heresy) && llm.reason_vi) reasons.push(`Nhận xét: ${llm.reason_vi.trim()}`);
  }

  if (v.synthetic) {
    score += 1;
    reasons.push('YouTube ghi chú video có nội dung đã chỉnh sửa hoặc tổng hợp');
  }

  const level = score >= 5 ? 'HIDE' : score >= 2 ? 'WARN' : 'NONE';
  return { level, score, reasons };
}

/** Có nên tốn một lượt gọi AI cho video này không. */
export function needsLlm(r: Risk): boolean {
  return r.level !== 'TRUSTED' && r.level !== 'HIDE';
}
