import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickIp } from './ip.ts';

test('bỏ qua mục bên trái do máy khách giả', () => {
  assert.equal(pickIp('1.1.1.1, 2.2.2.2, 203.0.113.9', undefined), '203.0.113.9');
});
test('bỏ qua IP của Google Load Balancer ở bên phải', () => {
  assert.equal(pickIp('6.6.6.6, 203.0.113.9, 35.191.1.2', undefined), '203.0.113.9');
  assert.equal(pickIp('203.0.113.9, 130.211.0.5', undefined), '203.0.113.9');
  assert.equal(pickIp('130.211.4.5', undefined), '130.211.4.5');
});
test('bỏ qua IP nội bộ', () => {
  assert.equal(pickIp('203.0.113.9, 10.0.0.1, 192.168.1.5, 172.20.0.1, 127.0.0.1, 169.254.1.1', undefined), '203.0.113.9');
  assert.equal(pickIp('8.8.8.8, ::1, fd00::1, fe80::1', undefined), '8.8.8.8');
  assert.equal(pickIp('172.32.0.1', undefined), '172.32.0.1');
});
test('IPv6 gom về /64', () => {
  assert.equal(pickIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd', undefined), '2001:db8:1:2::/64');
  assert.equal(pickIp('2001:db8::1', undefined), '2001:db8:0:0::/64');
  assert.equal(pickIp('2001:db8:1:2::5', undefined), '2001:db8:1:2::/64');
  assert.equal(pickIp('2001:db8:1:2:3:4:5:6', undefined), pickIp('2001:db8:1:2:ffff::1', undefined));
});
test('rỗng / không có thì dùng fallback hoặc unknown', () => {
  assert.equal(pickIp(undefined, '9.9.9.9'), '9.9.9.9');
  assert.equal(pickIp('', undefined), 'unknown');
  assert.equal(pickIp('garbage, 10.0.0.1', undefined), 'unknown');
  assert.equal(pickIp('10.0.0.1', '8.8.4.4'), '8.8.4.4');
});
test('header dạng mảng', () => {
  assert.equal(pickIp(['1.1.1.1', '2.2.2.2, 203.0.113.9'], undefined), '203.0.113.9');
});
