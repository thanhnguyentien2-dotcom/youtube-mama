import { test } from 'node:test';
import assert from 'node:assert/strict';
import { junkDrama, scoreVideo, uppercaseRatio } from './risk.ts';
import { demoData } from './demo.ts';
import { enabledStrictTopics, markUnapproved, matchesQuery, rankForMom, strictTopicFor, topicsOf } from './topics.ts';
import { channelCategories, DEFAULT_KEYWORDS, isShort, MAX_CATEGORIES_PER_CHANNEL } from './types.ts';

const now = Date.parse('2026-11-29T00:00:00Z');
const { channels, videos } = demoData(now);
const ch = (id: string) => channels.find((c) => c.id === id);
const ctx = (over = {}) => ({ trusted: new Set(['demoA', 'demoB', 'demoC', 'demoD']), blocked: new Set<string>(), keywords: DEFAULT_KEYWORDS, reportCount: 0, now, ...over });
const v = (id: string) => videos.find((x) => x.id === id)!;

test('trusted channel', () => {
  assert.equal(scoreVideo(v('demo01'), ch('demoA'), ctx()).level, 'TRUSTED');
});
test('blocked wins over trusted', () => {
  assert.equal(scoreVideo(v('demo01'), ch('demoA'), ctx({ blocked: new Set(['demoA']) })).level, 'HIDE');
});
test('shared reports >= 3 hide', () => {
  assert.equal(scoreVideo(v('demo14'), ch('demoZ'), ctx({ reportCount: 3 })).level, 'HIDE');
});
test('trusted wins over many shared reports', () => {
  assert.equal(scoreVideo(v('demo01'), ch('demoA'), ctx({ reportCount: 5 })).level, 'TRUSTED');
});
test('untrusted with 3 reports is hidden', () => {
  assert.equal(scoreVideo(v('demo01'), ch('demoA'), ctx({ trusted: new Set<string>(), reportCount: 3 })).level, 'HIDE');
});
test('blocked + trusted is hidden', () => {
  const r = scoreVideo(v('demo01'), ch('demoA'), ctx({ blocked: new Set(['demoA']), reportCount: 0 }));
  assert.equal(r.level, 'HIDE');
  assert.deepEqual(r.reasons, ['Kênh này con đã chặn']);
});
test('obvious scam is hidden', () => {
  const r = scoreVideo(v('demo11'), ch('demoX'), ctx());
  assert.equal(r.level, 'HIDE');
  assert.ok(r.score >= 5);
});
test('new channel with 1 keyword warns', () => {
  const r = scoreVideo(v('demo15'), ch('demoW'), ctx());
  assert.equal(r.level, 'WARN', JSON.stringify(r));
});
test('old channel, clean title = none', () => {
  assert.equal(scoreVideo(v('demo16'), ch('demoZ'), ctx()).level, 'NONE');
});
test('llm adds max 4', () => {
  const llm = { health_misinfo: true, sales_scam: true, sensational_fake_news: true, ai_generated: true, reason_vi: 'x' };
  const base = scoreVideo(v('demo16'), ch('demoZ'), ctx());
  const r = scoreVideo(v('demo16'), ch('demoZ'), ctx(), llm);
  assert.equal(r.score - base.score, 4);
  assert.equal(r.level, 'WARN');
});
test('uppercase', () => {
  assert.ok(uppercaseRatio('BÁC SĨ TIẾT LỘ BÍ MẬT') > 0.6);
  assert.ok(uppercaseRatio('Bản tin tối nay') < 0.6);
  assert.equal(uppercaseRatio('NGẮN'), 0);
});
test('never says certain', () => {
  for (const x of videos) {
    const r = scoreVideo(x, ch(x.channelId), ctx());
    for (const reason of r.reasons) assert.ok(!/chắc chắn/i.test(reason));
  }
});

test('kênh có nhiều chủ đề, đọc được cả dữ liệu cũ một chủ đề', () => {
  assert.deepEqual(channelCategories({ category: 'Nấu ăn' }), ['Nấu ăn']);
  assert.deepEqual(channelCategories({ categories: ['Nấu ăn', ' Sức khỏe ', 'Nấu ăn', ''], category: 'Cũ' }), ['Nấu ăn', 'Sức khỏe']);
  assert.deepEqual(channelCategories({}), []);
  assert.equal(channelCategories({ categories: Array.from({ length: 20 }, (_, i) => 'c' + i) }).length, MAX_CATEGORIES_PER_CHANNEL);
});

test('nhận ra chủ đề nhạy cảm theo nguyên chữ', () => {
  assert.deepEqual(topicsOf('Bài giảng Chúa Nhật'), ['faith']);
  assert.deepEqual(topicsOf('cách nấu cháo cho người huyết áp cao'), ['health']);
  assert.deepEqual(topicsOf('Giá vàng hôm nay'), ['news']);
  assert.deepEqual(topicsOf('Canh chua cá lóc'), []);
  assert.deepEqual(topicsOf('chúa ơi'), ['faith']);
  assert.deepEqual(topicsOf('chuachua'), []);
});
test('chủ đề nhạy cảm chỉ áp dụng khi con bật', () => {
  const video = { title: 'Bài giảng về lòng biết ơn' };
  assert.equal(strictTopicFor('lòng biết ơn', video, ['faith']), 'faith');
  assert.equal(strictTopicFor('lòng biết ơn', video, ['health']), undefined);
  assert.deepEqual(enabledStrictTopics(undefined), ['faith', 'health', 'news']);
  assert.deepEqual(enabledStrictTopics({ strictTopics: ['news'] }), ['news']);
  assert.deepEqual(enabledStrictTopics({ strictTopics: [] }), []);
});
test('tìm trong video kênh đã duyệt', () => {
  assert.ok(matchesQuery('bài giảng', { title: 'Bài giảng Chúa Nhật: sống bình an' }));
  assert.ok(!matchesQuery('huyết áp', { title: 'Bài giảng Chúa Nhật' }));
});
test('dấu hiệu tà giáo: cảnh báo, thêm dấu hiệu khác thì ẩn', () => {
  const clean = { health_misinfo: false, sales_scam: false, sensational_fake_news: false, ai_generated: false, reason_vi: '' };
  const r1 = scoreVideo(v('demo18'), ch('demoZ'), ctx(), { ...clean, heresy: true });
  assert.equal(r1.level, 'WARN');
  const r2 = scoreVideo(v('demo18'), ch('demoZ'), ctx(), { ...clean, heresy: true, clickbait: true });
  assert.equal(r2.level, 'HIDE');
});
test('video tà giáo mẫu bị ẩn chỉ bằng quy tắc', () => {
  assert.equal(scoreVideo(v('demo17'), ch('demoV'), ctx()).level, 'HIDE');
});
test('"bài giảng" không khớp "bài tập"', () => {
  assert.ok(!matchesQuery('bài giảng', { title: '10 phút bài tập dưỡng sinh' }));
});
test('phim tổng tài bị ẩn hẳn, kể cả khi chỉ AI nhận ra', () => {
  const r = scoreVideo(v('demo19'), ch('demoY'), ctx());
  assert.equal(r.level, 'HIDE');
  const clean = { health_misinfo: false, sales_scam: false, sensational_fake_news: false, ai_generated: false, reason_vi: '' };
  assert.equal(scoreVideo(v('demo16'), ch('demoZ'), ctx(), { ...clean, junk_drama: true }).level, 'HIDE');
  assert.equal(junkDrama('Canh chua cá lóc'), undefined);
});
test('các tiêu đề phim drama AI trong ảnh của anh Thanh bị ẩn', () => {
  for (const t of ['Em gái cướp chồng rồi đẩy chị về quê, nào ngờ chị lấy được ông', 'Bé gái 3 tuổi dạt vào làng chài tìm mẹ, nào ngờ vừa mở miệng',
    'Cô Gái Mổ Lợn Làm Mẹ Kế, Cả Hào Môn Khiếp Vía', 'TRỌN BỘ | CÔ DÂU BÀ NỘI CHỌN | Tổng tài bị bà ép cưới cô gái']) {
    assert.ok(junkDrama(t), t);
  }
  assert.equal(junkDrama('Bài giảng Chúa Nhật: sống bình an'), undefined);
});
test('kênh chưa duyệt ở chủ đề nhạy cảm: không ẩn, gắn dấu, xếp sau', () => {
  const mk = (title: string, level: string) => ({ title, risk: { level, reasons: [] as string[] } as { level: string; reasons: string[]; topic?: string } });
  const list = markUnapproved([mk('Bài giảng lạ', 'NONE'), mk('Canh chua', 'NONE'), mk('Bài giảng nhà mình', 'TRUSTED')], '', ['faith']);
  assert.equal(list[0].risk.topic, 'Đức tin');
  assert.deepEqual(rankForMom(list).map((x) => x.title), ['Bài giảng nhà mình', 'Canh chua', 'Bài giảng lạ']);
});
test('cả thể loại truyện đời / drama AI, không chỉ mấy tiêu đề mẫu', () => {
  const cases: [string, string, number][] = [
    ['Mẹ Đẻ Và Cha Dượng Ngược Đãi, Cậu Bé Được Mẹ Kế Giành Lại', 'Tiểu Tâm Review', 8666],
    ['CÔ VỢ BẤT NGỜ SINH RA ĐỨA CON THÂN RẾT, CẢ VIỆN HỐT HOẢNG', 'Tử Vi Luận Giải', 10840],
    ['Chăm Chồng Bại Liệt Suốt 8 Năm, Gần Đây Sáng Nào Thức Dậy Tôi Cũng Thấy Anh', 'Lặng Nhìn Đời', 7564],
    ['Năm 1982 Tôi Cứu 2 Người Đàn Ông Vượt Tù, Khi Họ Rời Đi Tôi Có Thai. Cả Làng Hắt Hủi', 'Đi Qua Nửa Đời Người', 8469],
    ['Đi Công Tác Về Thấy Vợ Ở Cữ Sốt 39 Độ Hầu Hạ Cả Nhà, Chồng Bật Khóc', 'Tiểu Tâm Review and Bân Xiển Review', 2442],
  ];
  for (const [t, c, d] of cases) assert.ok(junkDrama(t, c, d), t);
  // Không ẩn nhầm video bình thường
  assert.equal(junkDrama('Bài giảng: Phước cho người có lòng khiêm nhường', 'Bài Giảng Chúa Nhật', 2700), undefined);
  assert.equal(junkDrama('Canh chua cá lóc kiểu miền Tây, nấu 20 phút là xong', 'Bếp Nhà Lan', 600), undefined);
  assert.equal(junkDrama('Bản tin tối: mưa lớn khiến nhiều tuyến phố ngập', 'Bản tin Tối Nay', 1800), undefined);
});
test('chỉ ẩn Shorts thật, không ẩn video ngắn thường', () => {
  assert.ok(isShort({ short: true }));
  assert.ok(!isShort({}));
  assert.ok(!isShort({ short: false }));
});
