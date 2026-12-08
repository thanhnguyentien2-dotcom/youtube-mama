import type { Suggestion } from './ChannelPicker.tsx';

// Tên để TÌM, không phải danh sách đã kiểm chứng: con xem trước và tự xác nhận đúng kênh chính chủ.
export const KIDS_SUGGESTION_GROUP = 'Thiếu nhi (cho máy của bé)';
export const CHANNEL_SUGGESTIONS: Suggestion[] = [
  { group: KIDS_SUGGESTION_GROUP, names: ['VTV7', 'HTV3', 'Sesame Street', 'National Geographic Kids', 'Bé học tiếng Việt VTV7'] },
  { group: 'Bài giảng, thánh ca Tin Lành', names: ['Hội Thánh Tin Lành Việt Nam', 'Hội Thánh Lời Sự Sống', 'Giảng Luận Kinh Thánh', 'Oneway Radio', 'Thiếu Nhi Tin Lành'] },
  { group: 'Sức khỏe (cơ quan y tế)', names: ['Bộ Y tế', 'Sức khỏe & Đời sống', 'Bệnh viện Bạch Mai', 'Bệnh viện Chợ Rẫy'] },
  { group: 'Tin tức (báo, đài chính thống)', names: ['VTC Now', 'Báo Tuổi Trẻ', 'VTV24', 'Báo Thanh Niên', 'VnExpress'] },
];
