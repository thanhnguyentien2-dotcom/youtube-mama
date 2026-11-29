import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreVideo, uppercaseRatio } from './risk.ts';
import { demoData } from './demo.ts';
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
