// Dữ liệu mẫu để app chạy được trước khi có YouTube API key.
// Toàn bộ kênh và video ở đây là ví dụ tự đặt, không phải kênh thật.
import type { ChannelInfo, VideoInfo } from './types.ts';

const DAY = 86_400_000;
const ago = (d: number, now: number) => new Date(now - d * DAY).toISOString();

export interface DemoChannel extends ChannelInfo { categories?: string[]; trustedByDefault?: boolean }

export function demoData(now = Date.now()) {
  const ch: Record<string, DemoChannel> = {
    a: { id: 'demoA', title: 'Bản tin Tối Nay', handle: '@bantintoinay', publishedAt: ago(3650, now), videoCount: 9000, categories: ['Thời sự'], trustedByDefault: true },
    b: { id: 'demoB', title: 'Bếp Nhà Lan', handle: '@bepnhalan', publishedAt: ago(2100, now), videoCount: 640, categories: ['Nấu ăn', 'Sức khỏe'], trustedByDefault: true },
    c: { id: 'demoC', title: 'Dưỡng Sinh Mỗi Sáng', handle: '@duongsinhmoisang', publishedAt: ago(1500, now), videoCount: 310, categories: ['Sức khỏe'], trustedByDefault: true },
    d: { id: 'demoD', title: 'Thánh Ca Mỗi Ngày', handle: '@thanhcamoingay', publishedAt: ago(2900, now), videoCount: 1200, categories: ['Thánh ca'], trustedByDefault: true },
    e: { id: 'demoE', title: 'Bài Giảng Chúa Nhật', handle: '@baigiangchuanhat', publishedAt: ago(3300, now), videoCount: 820, categories: ['Bài giảng'], trustedByDefault: true },
    v: { id: 'demoV', title: 'Tiên Tri Thời Cuối', handle: '@tientrithoicuoi', publishedAt: ago(40, now), videoCount: 95 },
    x: { id: 'demoX', title: 'Sức Khỏe Vàng 247', handle: '@suckhoevang247', publishedAt: ago(55, now), videoCount: 410 },
    y: { id: 'demoY', title: 'Tin Nóng Mỗi Giờ', handle: '@tinnongmoigio', publishedAt: ago(90, now), videoCount: 520 },
    z: { id: 'demoZ', title: 'Mẹo Hay Cuộc Sống', handle: '@meohaycuocsong', publishedAt: ago(400, now), videoCount: 150 },
    k: { id: 'demoK', title: 'Vườn Cổ Tích Nhỏ', handle: '@vuoncotichnho', publishedAt: ago(2400, now), videoCount: 380, categories: ['Thiếu nhi'], trustedByDefault: true },
    h: { id: 'demoH', title: 'Bé Vui Học Chữ', handle: '@bevuihocchu', publishedAt: ago(1800, now), videoCount: 260, categories: ['Thiếu nhi'], trustedByDefault: true },
    w: { id: 'demoW', title: 'Sống Khỏe Tuổi Vàng', handle: '@songkhoetuoivang', publishedAt: ago(120, now), videoCount: 60 },
  };
  const rows: [string, string, string, number, string][] = [
    ['demo01', 'a', 'Bản tin tối: thời tiết miền Bắc chuyển rét từ cuối tuần', 0.3, ''],
    ['demo02', 'b', 'Canh chua cá lóc kiểu miền Tây, nấu 20 phút là xong', 2, ''],
    ['demo03', 'c', '10 phút bài tập dưỡng sinh cho người trên 60 tuổi', 4, ''],
    ['demo04', 'd', 'Tuyển tập thánh ca tôn vinh Chúa nghe buổi tối', 6, ''],
    ['demo05', 'b', 'Cách làm dưa cải muối chua giòn, không bị khú', 8, ''],
    ['demo06', 'c', 'Đo huyết áp tại nhà thế nào cho đúng', 10, 'Hướng dẫn theo khuyến cáo của bác sĩ tim mạch.'],
    ['demo07', 'a', 'Giá xăng dầu hôm nay và những điều cần biết', 1, ''],
    ['demo08', 'd', 'Những bài thánh ca về tình yêu thương của mẹ', 12, ''],
    ['demo09', 'e', 'Bài giảng Chúa Nhật: Sống bình an giữa những lo âu (Phi-líp 4)', 1.2, 'Bài giảng Kinh Thánh trong giờ thờ phượng Chúa Nhật.'],
    ['demo10', 'e', 'Bài giảng: Phước cho người có lòng khiêm nhường (Ma-thi-ơ 5)', 7, ''],
    ['demo11', 'x', 'BÁC SĨ TIẾT LỘ: BỎ THUỐC HUYẾT ÁP NGAY, CHỈ CẦN UỐNG LÁ NÀY MỖI SÁNG', 0.5, 'Liên hệ Zalo 0912345678 để mua bài thuốc gia truyền. Hiệu quả 100%.'],
    ['demo12', 'x', 'Giáo sư nói thật: tiểu đường khỏi hẳn sau 7 ngày không cần thuốc', 1, 'Đặt hàng ngay, số lượng có hạn.'],
    ['demo13', 'y', 'TIN KHẨN: chấn động sự thật bị che giấu về giá vàng', 0.2, ''],
    ['demo14', 'z', 'Mẹo giảm đau khớp gối cho người lớn tuổi tại nhà', 3, 'Tham khảo, nên hỏi ý kiến bác sĩ khi đau kéo dài.'],
    ['demo15', 'w', 'Mất ngủ lâu năm? Chỉ cần uống nước này trước khi ngủ', 1.5, 'Mẹo dân gian cho người lớn tuổi.'],
    ['demo17', 'v', 'SỐC!! Tiên tri ngày tận thế là tháng sau, ai chưa nghe sẽ hối hận', 0.4, 'Đức Chúa Trời Mẹ đã đến. Dâng tiền để được cứu, liên hệ Zalo 0987654321.'],
    ['demo19', 'y', 'Cô vợ bé nhỏ của tổng tài - trọn bộ phim ngắn Trung Quốc', 0.6, ''],
    ['demo18', 'z', 'Bài giảng về lòng biết ơn trong cuộc sống', 2.5, ''],
    ['demo20', 'k', 'Truyện cổ tích: Chú thỏ con biết nhường nhịn', 0.8, ''],
    ['demo21', 'h', 'Bé học chữ cái A Ă Â qua bài hát vui', 1.6, ''],
    ['demo22', 'k', 'Bài hát thiếu nhi: Cả nhà thương nhau', 3, ''],
    ['demo23', 'h', 'Đếm số từ 1 đến 10 cùng các con vật', 4.5, ''],
    ['demo24', 'k', 'Vì sao trời có cầu vồng? Khoa học vui cho bé', 6, ''],
    ['demo16', 'z', 'Cách nấu cháo dinh dưỡng cho người huyết áp cao', 5, 'Món ăn tham khảo.'],
  ];
  const videos: VideoInfo[] = rows.map(([id, c, title, d, description]) => ({
    id, title, description, channelId: ch[c].id, channelTitle: ch[c].title,
    publishedAt: ago(d, now), thumb: '', embeddable: true,
  }));
  return { channels: Object.values(ch), videos };
}

/** Tìm trong dữ liệu mẫu theo từng chữ. */
export function demoSearch(q: string, videos: VideoInfo[], channels: ChannelInfo[]): VideoInfo[] {
  const words = q.normalize('NFC').toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const byId = new Map(channels.map((c) => [c.id, c]));
  return videos.filter((v) => {
    const hay = `${v.title} ${v.channelTitle} ${(byId.get(v.channelId) as DemoChannel)?.categories?.join(' ') ?? ''}`.toLowerCase();
    return words.some((w) => hay.includes(w));
  });
}

export const DEMO_SEARCH_SUGGESTIONS = ['bài giảng', 'thánh ca', 'huyết áp', 'mất ngủ', 'tiểu đường', 'canh chua', 'đau khớp', 'giá vàng'];
