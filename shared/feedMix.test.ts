import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixFeed } from './feedMix.ts';

const DAY = 86_400_000, now = Date.parse('2026-12-06T00:00:00Z');
const vid = (id: string, ch: string, days: number) => ({ id, channelId: ch, publishedAt: new Date(now - days * DAY).toISOString() });
// 3 kênh × 15 video, kênh A đăng dày nhất
const pool = ['A', 'B', 'C'].flatMap((ch, ci) => Array.from({ length: 15 }, (_, i) => vid(`${ch}${i}`, ch, i * (ci + 1) * 0.7)));

test('mixFeed: giữ đủ video, không thêm bớt', () => {
  const out = mixFeed(pool, { seed: 1, now });
  assert.equal(out.length, pool.length);
  assert.deepEqual(new Set(out.map((v) => v.id)), new Set(pool.map((v) => v.id)));
});

test('mixFeed: cùng seed cùng thứ tự, khác seed khác thứ tự', () => {
  const a = mixFeed(pool, { seed: 7, now }).map((v) => v.id);
  assert.deepEqual(mixFeed(pool, { seed: 7, now }).map((v) => v.id), a);
  const firsts = new Set(Array.from({ length: 20 }, (_, s) => mixFeed(pool, { seed: s, now, limit: 6 }).map((v) => v.id).join()));
  assert.ok(firsts.size >= 18, 'mỗi lần mở nên thấy đầu danh sách khác nhau');
});

test('mixFeed: không có 2 video cùng kênh liền nhau khi còn kênh khác', () => {
  for (let s = 0; s < 30; s++) {
    const out = mixFeed(pool, { seed: s, now, limit: 30 });
    for (let i = 1; i < out.length; i++) assert.notEqual(out[i].channelId, out[i - 1].channelId, `seed ${s} ô ${i}`);
  }
});

test('mixFeed: video mới thường đứng trên, video đã xem tụt xuống', () => {
  let newTop = 0, oldTop = 0, watchedRank = 0, unwatchedRank = 0;
  for (let s = 0; s < 300; s++) {
    const out = mixFeed(pool, { seed: s, now, watched: ['A0'] }).map((v) => v.id);
    if (out.slice(0, 10).includes('B0')) newTop++;
    if (out.slice(0, 10).includes('C14')) oldTop++;
    watchedRank += out.indexOf('A0');
    unwatchedRank += mixFeed(pool, { seed: s, now }).map((v) => v.id).indexOf('A0');
  }
  assert.ok(newTop > oldTop * 2, `mới ${newTop} / cũ ${oldTop}`);
  assert.ok(oldTop > 0, 'video cũ thỉnh thoảng vẫn lên đầu');
  assert.ok(watchedRank > unwatchedRank * 2, `đã xem ${watchedRank} / chưa xem ${unwatchedRank}`);
});

test('mixFeed: đánh dấu đã xem không làm xáo lại các video khác', () => {
  const before = mixFeed(pool, { seed: 3, now }).map((v) => v.id).filter((id) => id !== 'B2');
  const after = mixFeed(pool, { seed: 3, now, watched: ['B2'] }).map((v) => v.id).filter((id) => id !== 'B2');
  // Thứ tự gốc không đổi; chỉ phần dàn kênh có thể đổi chỗ vài ô gần nhau
  const moved = before.filter((id, i) => Math.abs(after.indexOf(id) - i) > 2).length;
  assert.ok(moved <= 3, `có ${moved} video bị dời xa`);
});

test('mixFeed: chỉ một kênh thì vẫn trả đủ', () => {
  const one = pool.filter((v) => v.channelId === 'A');
  assert.equal(mixFeed(one, { seed: 2, now, limit: 5 }).length, 5);
});

test('mixFeed: video vừa đứng đầu lần trước bị đẩy xuống', () => {
  const first = mixFeed(pool, { seed: 3, now, limit: 6 }).map((v) => v.id);
  const next = mixFeed(pool, { seed: 4, now, limit: 6, recent: first }).map((v) => v.id);
  assert.ok(next.filter((id) => first.includes(id)).length <= 1);
});
