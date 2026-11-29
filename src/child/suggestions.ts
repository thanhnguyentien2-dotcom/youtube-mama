import type { Suggestion } from './ChannelPicker.tsx';

// Tên để TÌM, không phải danh sách đã kiểm chứng: con xem trước và tự xác nhận đúng kênh chính chủ.
export const CHANNEL_SUGGESTIONS: Suggestion[] = [
  { group: 'Bài giảng, thánh ca Tin Lành', names: ['Hội Thánh Tin Lành Việt Nam', 'Hội Thánh Lời Sự Sống', 'Giảng Luận Kinh Thánh', 'Oneway Radio', 'Thiếu Nhi Tin Lành'] },
  { group: 'Sức khỏe (cơ quan y tế)', names: ['Bộ Y tế', 'Sức khỏe & Đời sống', 'Bệnh viện Bạch Mai', 'Bệnh viện Chợ Rẫy'] },
  { group: 'Tin tức (báo, đài chính thống)', names: ['VTC Now', 'Báo Tuổi Trẻ', 'VTV24', 'Báo Thanh Niên', 'VnExpress'] },
];
