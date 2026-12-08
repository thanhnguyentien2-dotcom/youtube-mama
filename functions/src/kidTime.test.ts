import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTick, vnDay } from './kidTime.ts';

const t0 = Date.parse('2026-12-08T03:00:00Z'); // 10:00 giờ Việt Nam

test('vnDay: sang ngày lúc 17:00 UTC', () => {
  assert.equal(vnDay(Date.parse('2026-12-08T16:59:59Z')), '2026-12-08');
  assert.equal(vnDay(Date.parse('2026-12-08T17:00:00Z')), '2026-12-09');
  assert.equal(vnDay(Date.parse('2026-12-31T17:00:00Z')), '2027-01-01');
});

test('applyTick: cộng bình thường', () => {
  const s = applyTick({ day: '2026-12-08', sec: 100, lastAt: t0 }, t0 + 30_000, 30);
  assert.deepEqual(s, { day: '2026-12-08', sec: 130, lastAt: t0 + 30_000 });
});

test('applyTick: sang ngày mới thì về 0 rồi mới cộng', () => {
  const last = Date.parse('2026-12-08T16:59:40Z');
  const now = Date.parse('2026-12-08T17:00:10Z');
  const s = applyTick({ day: '2026-12-08', sec: 3000, lastAt: last }, now, 30);
  assert.equal(s.day, '2026-12-09');
  assert.equal(s.sec, 30);
});

test('applyTick: gửi số giây phóng đại bị cắt theo khoảng thời gian đã trôi qua', () => {
  const s = applyTick({ day: '2026-12-08', sec: 0, lastAt: t0 }, t0 + 30_000, 100_000);
  assert.equal(s.sec, 40); // 30 giây trôi qua + 10
});

test('applyTick: không quá 120 giây một lần dù đã lâu', () => {
  const s = applyTick({ day: '2026-12-08', sec: 0, lastAt: t0 }, t0 + 3_600_000, 5000);
  assert.equal(s.sec, 120);
});

test('applyTick: số âm, NaN, Infinity thành 0', () => {
  const st = { day: '2026-12-08', sec: 50, lastAt: t0 };
  assert.equal(applyTick(st, t0 + 30_000, -20).sec, 50);
  assert.equal(applyTick(st, t0 + 30_000, NaN).sec, 50);
  assert.equal(applyTick(st, t0 + 30_000, Infinity).sec, 50);
});

test('applyTick: lần đầu tối đa 40 giây', () => {
  assert.equal(applyTick(undefined, t0, 500).sec, 40);
  assert.equal(applyTick(undefined, t0, 25).sec, 25);
  assert.equal(applyTick({ day: '2026-12-08', sec: 10, lastAt: NaN }, t0, 500).sec, 50);
});

test('applyTick: gửi dồn liên tục không cộng nhanh hơn thời gian thật', () => {
  let s = applyTick(undefined, t0, 40);
  for (let i = 1; i <= 5; i++) s = applyTick(s, t0 + i * 1000, 120);
  assert.equal(s.sec, 40 + 5 * 11); // mỗi giây trôi qua chỉ cho thêm 1 + 10
});

test('applyTick: giờ máy chủ lùi thì chỉ cho thêm 10 giây', () => {
  assert.equal(applyTick({ day: '2026-12-08', sec: 0, lastAt: t0 }, t0 - 5000, 100).sec, 10);
});
