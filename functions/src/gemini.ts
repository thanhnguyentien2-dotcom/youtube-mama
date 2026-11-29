// Phân tích rủi ro nội dung tiếng Việt bằng Gemini. Gom nhiều video vào một lần gọi.
import * as logger from 'firebase-functions/logger';
import type { LlmVerdict, VideoInfo } from '../../shared/types.ts';
import { cachedMany, HOUR } from './cache.ts';
import { DAY, tryConsume } from './guard.ts';

/** Trần số lần gọi Gemini mỗi ngày cho cả hệ thống (mỗi lần tối đa 25 video) để chặn hoá đơn bất ngờ. */
const MAX_GEMINI_CALLS_PER_DAY = Number(process.env.MAX_GEMINI_CALLS_PER_DAY) || 1000;

export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const PROMPT = `Bạn giúp một người con bảo vệ cha mẹ lớn tuổi ở Việt Nam khỏi video YouTube lừa đảo hoặc làm bằng AI.
Với MỖI video dưới đây (chỉ có tiêu đề và mô tả), hãy đánh giá:
- health_misinfo: có dấu hiệu thông tin sức khỏe sai lệch (khuyên bỏ thuốc, chữa khỏi bệnh mãn tính, thần dược, chống lại bác sĩ...)
- sales_scam: có dấu hiệu lừa bán hàng, dụ chuyển tiền, để số điện thoại/Zalo để mua thuốc
- sensational_fake_news: có dấu hiệu tin giật gân, câu view, tin giả về thời sự, tiền bạc, người nổi tiếng
- ai_generated: có dấu hiệu là video làm hàng loạt bằng AI (giọng đọc máy, ảnh AI, kịch bản rập khuôn, "giáo sư/bác sĩ" vô danh)
- heresy: gia đình theo đạo Tin Lành. Đánh dấu true nếu video tôn giáo có dấu hiệu giáo lý lạ hoặc tà giáo: nhóm "Hội Thánh của Đức Chúa Trời Mẹ" (Ahn Sahng Hong), Tân Thiên Địa (Shincheonji), người tự xưng là Chúa / Đấng Christ tái lâm, tiên tri ngày tận thế cụ thể, đòi dâng tiền để được phép lạ / chữa lành / giàu có, chê bai Hội Thánh để lôi kéo vào nhóm kín, Kinh Thánh "mới" thay Kinh Thánh. Bài giảng Tin Lành bình thường, thánh ca, Công giáo chính thống, video tôn giáo khác giới thiệu bình thường: false.
- junk_drama: nội dung giải trí rác làm hàng loạt: phim ngắn "tổng tài", hào môn, xuyên không; tóm tắt / review phim Trung Quốc; truyện ngôn tình; "truyện đời", "chuyện xưa", drama gia đình (mẹ chồng nàng dâu, ngoại tình, con riêng, ngược đãi, bị hắt hủi rồi đổi đời) kể bằng giọng đọc máy, ảnh AI, tiêu đề dài bỏ lửng kiểu "…nào ngờ", "…khiến cả làng…". Phim, ca nhạc, chương trình truyền hình chính thống của đài / hãng phim: false.
- clickbait: tiêu đề câu view, giật tít, phóng đại ("SỐC", "NÓNG", "sự thật kinh hoàng", nhiều dấu chấm than, hứa hẹn quá đà) dù nội dung có thể không lừa đảo
- reason_vi: MỘT câu ngắn tiếng Việt thật dễ hiểu cho người lớn tuổi, giải thích lý do. Luôn dùng "có dấu hiệu", KHÔNG BAO GIỜ nói "chắc chắn". Để trống nếu không có gì đáng ngờ.
Video bình thường (tin tức chính thống, bài giảng Tin Lành, thánh ca, nấu ăn, ca nhạc, tập thể dục nhẹ) thì để tất cả là false.
Chỉ trả về JSON đúng schema, giữ nguyên id.`;

const SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'STRING' },
      health_misinfo: { type: 'BOOLEAN' },
      sales_scam: { type: 'BOOLEAN' },
      sensational_fake_news: { type: 'BOOLEAN' },
      ai_generated: { type: 'BOOLEAN' },
      heresy: { type: 'BOOLEAN' },
      clickbait: { type: 'BOOLEAN' },
      junk_drama: { type: 'BOOLEAN' },
      reason_vi: { type: 'STRING' },
    },
    required: ['id', 'health_misinfo', 'sales_scam', 'sensational_fake_news', 'ai_generated', 'heresy', 'clickbait', 'junk_drama', 'reason_vi'],
  },
};

const soften = (s: string) => s.replace(/chắc chắn( là)?/gi, 'có dấu hiệu').slice(0, 200);

async function callGemini(videos: VideoInfo[], key: string): Promise<Map<string, LlmVerdict>> {
  const input = videos.map((v) => ({ id: v.id, kenh: v.channelTitle, tieu_de: v.title, mo_ta: v.description.slice(0, 600), phut: v.durationSec ? Math.round(v.durationSec / 60) : undefined }));
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: PROMPT + '\n\nDanh sách video:\n' + JSON.stringify(input) }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: SCHEMA },
    }),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const d: any = await r.json();
  const text = d.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '[]';
  const arr = JSON.parse(text) as (LlmVerdict & { id: string })[];
  const out = new Map<string, LlmVerdict>();
  for (const a of arr) {
    if (!a?.id) continue;
    out.set(a.id, {
      health_misinfo: !!a.health_misinfo,
      sales_scam: !!a.sales_scam,
      sensational_fake_news: !!a.sensational_fake_news,
      ai_generated: !!a.ai_generated,
      heresy: !!a.heresy,
      clickbait: !!a.clickbait,
      junk_drama: !!a.junk_drama,
      reason_vi: soften(String(a.reason_vi ?? '')),
    });
  }
  return out;
}

/** Kết quả AI cho từng video, đệm 30 ngày. Lỗi AI thì bỏ qua, chỉ chấm theo quy tắc. */
export async function analyze(videos: VideoInfo[], key: string | undefined): Promise<Map<string, LlmVerdict>> {
  if (!key || !videos.length) return new Map();
  const byId = new Map(videos.map((v) => [v.id, v]));
  try {
    return await cachedMany('llm4', [...byId.keys()], 30 * 24 * HOUR, async (missing) => {
      const out = new Map<string, LlmVerdict>();
      for (let i = 0; i < missing.length; i += 25) {
        const part = missing.slice(i, i + 25).map((id) => byId.get(id)!);
        if (!(await tryConsume('gemini:global', MAX_GEMINI_CALLS_PER_DAY, DAY))) {
          logger.warn('Gemini daily budget reached, using rules only');
          throw new Error('Gemini daily budget reached');
        }
        try {
          for (const [k, v] of await callGemini(part, key)) out.set(k, v);
        } catch (e) {
          logger.warn('Gemini failed', { error: String(e) });
          // Không lưu đệm khi lỗi: ném lỗi để lần sau thử lại
          throw e;
        }
      }
      return out;
    });
  } catch {
    return new Map();
  }
}
