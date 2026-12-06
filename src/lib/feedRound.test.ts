import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOP_PER_OPEN, mixSaved, recordTop, startRound } from './feedRound.ts';

const DAY = 86_400_000, now = Date.now();
// 8 kênh, mỗi kênh 20 video; kênh tin tức đăng dày
const pool = Array.from({ length: 8 }, (_, c) => Array.from({ length: 20 }, (_, i) => ({
  id: `c${c}v${i}`, channelId: `c${c}`, publishedAt: new Date(now - i * DAY * [0.2, 0.3, 0.5, 1, 1, 2, 3, 7][c]).toISOString(),
}))).flat();
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const top = (r: ReturnType<typeof startRound>) => mixSaved(pool, r).slice(0, TOP_PER_OPEN).map((v) => v.id);

test('mở app hai lần liên tiếp: danh sách đầu trang khác nhau rõ rệt', () => {
  const store = mem();
  let worstOverlap = 0;
  let prev: string[] | null = null;
  for (let open = 0; open < 30; open++) {
    const round = startRound(store);          // mỗi lần mở app = một lượt mới (mở nguội)
    const t = top(round);
    recordTop(round, t.map((id) => ({ id })), store);
    if (prev) worstOverlap = Math.max(worstOverlap, t.filter((id) => prev!.includes(id)).length);
    prev = t;
  }
  // Máy chủ cũng gửi đúng danh sách "vừa đứng đầu" nên lần sau không lặp lại
  assert.ok(worstOverlap <= 2, `trùng tối đa ${worstOverlap}/${TOP_PER_OPEN} video đầu giữa hai lần mở`);
});

test('trong một lượt (xem video rồi quay lại) thứ tự giữ nguyên', () => {
  const round = startRound(mem());
  assert.deepEqual(top(round), top(round));
});

test('hai lần mở nguội cho hai thứ tự khác nhau', () => {
  const store = mem();
  const a = startRound(store); recordTop(a, mixSaved(pool, a), store);
  const b = startRound(store);
  assert.notDeepEqual(mixSaved(pool, a).map((v) => v.id), mixSaved(pool, b).map((v) => v.id));
  assert.notDeepEqual(top(a), top(b));
});
