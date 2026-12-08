import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelFitsViewer, kidLocked, viewerOf, KIDS_CATEGORY, type Risk } from './types.ts';

test('viewerOf: dữ liệu cũ hoặc lạ là người lớn tuổi; trẻ em có giới hạn hợp lệ', () => {
  assert.deepEqual(viewerOf(undefined), { mode: 'senior' });
  assert.deepEqual(viewerOf({ mode: 'admin' }), { mode: 'senior' });
  assert.deepEqual(viewerOf({ mode: 'kid' }), { mode: 'kid', minutesPerDay: 45 });
  assert.deepEqual(viewerOf({ mode: 'kid', minutesPerDay: 0 }), { mode: 'kid', minutesPerDay: 0 });
  assert.deepEqual(viewerOf({ mode: 'kid', minutesPerDay: 9999 }), { mode: 'kid', minutesPerDay: 45 });
});

test('channelFitsViewer: bé chỉ thấy Thiếu nhi; mẹ không thấy kênh chỉ dành cho bé', () => {
  const kid = { mode: 'kid' as const }, senior = { mode: 'senior' as const };
  assert.equal(channelFitsViewer([KIDS_CATEGORY], kid), true);
  assert.equal(channelFitsViewer(['Sức khỏe'], kid), false);
  assert.equal(channelFitsViewer(undefined, kid), false);
  assert.equal(channelFitsViewer([KIDS_CATEGORY], senior), false);
  assert.equal(channelFitsViewer([KIDS_CATEGORY, 'Thánh ca'], senior), true);
  assert.equal(channelFitsViewer([], senior), true);
});

test('kidLocked: chỉ video kênh đã duyệt có chủ đề Thiếu nhi mới mở được', () => {
  const v = (level: Risk['level'], categories?: string[]) => ({ risk: { level, score: 0, reasons: [] } as Risk, categories });
  assert.equal(kidLocked(v('TRUSTED', [KIDS_CATEGORY])).risk.level, 'TRUSTED');
  assert.equal(kidLocked(v('TRUSTED', ['Thời sự'])).risk.kid, true);
  assert.equal(kidLocked(v('NONE', [KIDS_CATEGORY])).risk.level, 'HIDE');
  assert.equal(kidLocked(v('WARN')).risk.level, 'HIDE');
});

test('viewerOf: cách gọi người xem hợp lệ được giữ, giá trị lạ bị bỏ', () => {
  assert.deepEqual(viewerOf({ mode: 'senior', call: 'ông' }), { mode: 'senior', call: 'ông' });
  assert.deepEqual(viewerOf({ mode: 'senior', call: 'ông bà' }), { mode: 'senior', call: 'ông bà' });
  assert.deepEqual(viewerOf({ mode: 'senior', call: 'chú' }), { mode: 'senior' });
  assert.deepEqual(viewerOf({ mode: 'kid', minutesPerDay: 30, call: 'ông' }), { mode: 'kid', minutesPerDay: 30 });
});
