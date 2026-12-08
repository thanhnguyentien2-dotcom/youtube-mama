import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearSpot, clock, getSpot, KEEP_MS, saveSpot, startFor } from './resume.ts';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };

test('nhớ chỗ xem dở và phát tiếp đúng video', () => {
  const s = mem();
  saveSpot({ id: 'a', t: 205.7, title: 'A', left: true }, 1000, s);
  assert.equal(startFor('a', 2000, s), 205);
  assert.equal(startFor('b', 2000, s), 0);
  assert.equal(getSpot(2000, s)?.left, true);
});

test('mới xem vài giây thì không ghi', () => {
  const s = mem();
  saveSpot({ id: 'a', t: 5, title: 'A' }, 1000, s);
  assert.equal(getSpot(1000, s), null);
});

test('xem gần hết thì xoá, lần sau xem từ đầu', () => {
  const s = mem();
  saveSpot({ id: 'a', t: 100, title: 'A' }, 1000, s);
  saveSpot({ id: 'a', t: 590, title: 'A', duration: 600 }, 2000, s);
  assert.equal(getSpot(2000, s), null);
});

test('để quá lâu thì quên', () => {
  const s = mem();
  saveSpot({ id: 'a', t: 100, title: 'A' }, 0, s);
  assert.equal(getSpot(KEEP_MS + 1, s), null);
});

test('xoá đúng video', () => {
  const s = mem();
  saveSpot({ id: 'a', t: 100, title: 'A' }, 0, s);
  clearSpot('b', s);
  assert.ok(getSpot(1, s));
  clearSpot('a', s);
  assert.equal(getSpot(1, s), null);
});

test('đồng hồ', () => {
  assert.equal(clock(205), '3:25');
  assert.equal(clock(3723), '1:02:03');
  assert.equal(clock(9), '0:09');
});
