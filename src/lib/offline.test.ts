import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SAVED_VIDEOS, videosToKeep } from './offline.ts';

const vid = (id: string, level: string, categories: string[], kid = false) =>
  ({ id, title: id, channelId: 'c', channelTitle: 'c', thumb: '', publishedAt: '', categories, risk: { level, score: 0, reasons: [], kid } }) as any;

test('máy của bé chỉ lưu video Thiếu nhi đã duyệt', () => {
  const feed: any = {
    viewer: { mode: 'kid', minutesPerDay: 30 }, categories: [], childName: 'Con',
    videos: [vid('a', 'TRUSTED', ['Thiếu nhi']), vid('b', 'TRUSTED', ['Sức khỏe']), vid('c', 'NONE', ['Thiếu nhi']), vid('d', 'TRUSTED', ['Thiếu nhi'], true)],
  };
  assert.deepEqual(videosToKeep(feed).map((v) => v.id), ['a']);
});

test('máy người lớn lưu cả danh sách nhưng có giới hạn', () => {
  const videos = Array.from({ length: 150 }, (_, i) => vid('v' + i, 'TRUSTED', ['Sức khỏe']));
  const kept = videosToKeep({ viewer: { mode: 'senior' }, videos, categories: [], childName: '' } as any);
  assert.equal(kept.length, MAX_SAVED_VIDEOS);
  assert.equal(kept[0].id, 'v0');
});
