import { test } from 'node:test';
import assert from 'node:assert/strict';
import { junkDrama, scoreVideo, uppercaseRatio } from './risk.ts';
import { demoData } from './demo.ts';
import { enabledStrictTopics, matchesQuery, strictTopicFor, topicsOf } from './topics.ts';
import { channelCategories, DEFAULT_KEYWORDS, MAX_CATEGORIES_PER_CHANNEL } from './types.ts';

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
