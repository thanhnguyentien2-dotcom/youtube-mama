import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeServer } from './kidDay.ts';

const T = '2026-12-08';

test('chưa có số trên máy: nhận số máy chủ', () => {
  assert.deepEqual(mergeServer(undefined, 120, T, T), { day: T, sec: 120 });
});
test('cùng ngày: lấy số lớn hơn', () => {
  assert.deepEqual(mergeServer({ day: T, sec: 100 }, 200, T, T), { day: T, sec: 200 });
  assert.equal(mergeServer({ day: T, sec: 300 }, 200, T, T), null);
});
test('máy chủ sang ngày mới: ghi đè dù nhỏ hơn', () => {
  assert.deepEqual(mergeServer({ day: '2026-12-07', sec: 3000 }, 30, T, T), { day: T, sec: 30 });
});
test('máy chủ báo ngày cũ hơn: bỏ qua', () => {
  assert.equal(mergeServer({ day: T, sec: 10 }, 3000, '2026-12-07', T), null);
});
test('thiếu day: coi như hôm nay, giữ số lớn hơn', () => {
  assert.deepEqual(mergeServer({ day: T, sec: 10 }, 50, undefined, T), { day: T, sec: 50 });
  assert.equal(mergeServer({ day: T, sec: 90 }, 50, undefined, T), null);
  assert.deepEqual(mergeServer({ day: '2026-12-07', sec: 90 }, 5, undefined, T), { day: T, sec: 5 });
});
test('số không hợp lệ: bỏ qua', () => {
  assert.equal(mergeServer(undefined, NaN, T, T), null);
  assert.equal(mergeServer(undefined, -1, T, T), null);
});

test('ngày lưu kiểu cũ không đệm số 0: coi như chưa có, nhận số máy chủ', () => {
  assert.deepEqual(mergeServer({ day: '2026-12-8', sec: 9999 }, 120, T, T), { day: T, sec: 120 });
});
