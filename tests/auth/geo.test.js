'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { createLocator } = require('../../firebase/functions/lib/geo.js'), { build } = require('../../scripts/build-geo.js');
global.window = {}; require('../../auth/kr-map.js'); const M = global.window.KR_MAP;
const none = { sd: '', sgg: '' }, gj = { sd: '전남광주', sgg: '서구' };
const D = { places: [['전남광주', '서구'], ['서울', '']], v4: [[3221225984, 3221226239, 0], [3325256704, 3325256959, 1]], v6: [['20010db8000000000000000000000000', '20010db800ffffffffffffffffffffff', 0]] };
test('대역의 처음·끝·바로 밖', () => {
  const f = createLocator(D);
  for (const ip of ['192.0.2.0', '192.0.2.77', '192.0.2.255', '::ffff:192.0.2.1']) assert.deepEqual(f(ip), gj, ip);
  for (const ip of ['192.0.1.255', '192.0.3.0', '0.0.0.0', '255.255.255.255']) assert.deepEqual(f(ip), none, ip);
  assert.deepEqual(f('198.51.100.9'), { sd: '서울', sgg: '' });
});
test('IPv6', () => { const f = createLocator(D); assert.deepEqual(f('2001:db8::1'), gj); assert.deepEqual(f('2001:DB8:ff:ffff:ffff:ffff:ffff:ffff'), gj); assert.deepEqual(f('2001:db9::1'), none); assert.deepEqual(f('::1'), none); });
test('이상한 값과 사설 IP, 자료가 없을 때는 빈 값', () => {
  const f = createLocator(D), g = createLocator(null);
  for (const ip of ['', null, undefined, 'abc', '1.2.3', '1.2.3.999', '10.0.0.1', '1:2:3', ':::', '2001:db8::g']) assert.deepEqual(f(ip), none, String(ip));
  assert.deepEqual(g('192.0.2.1'), none);
});
const R = (a, b, city, la, lo) => [a, b, 'KR', 'x', '', city, '', la, lo, ''].join(',');
test('자료 만들기: 위경도를 지도에 대입하고, 국외와 본사 위치는 뺀다', () => {
  const rows = [R('192.0.2.0', '192.0.2.127', 'Mokpo', 34.811, 126.40), R('192.0.2.128', '192.0.2.255', 'Mokpo', 34.812, 126.41), R('198.51.100.0', '198.51.100.255', 'Jeonju-si', 35.82, 127.13), '203.0.113.0,203.0.113.255,JP,Tokyo,,Tokyo,,35.6,139.7,',
    '"2001:db8::","2001:db8::ffff","AS","KR","Jeju-do","Jeju City (Ido 2(i)-dong, x)","33.489","126.53"'];                /* db-ip.com 형식 */
  for (let i = 0; i < 40; i++) rows.push(R(`192.0.0.${i}`, `192.0.0.${i}`, 'Seongnam-si (Buljeong-ro)', 37.3654, 127.122));
  const d = build(rows, M), f = createLocator(d);
  assert.deepEqual(f('192.0.2.200'), { sd: '전남광주', sgg: '목포시' }); assert.deepEqual(f('198.51.100.1'), { sd: '전북', sgg: '전주시' }); assert.deepEqual(f('2001:db8::5'), { sd: '제주', sgg: '제주시' });
  assert.deepEqual(f('203.0.113.5'), none); assert.deepEqual(f('192.0.0.3'), none);
  assert.equal(d.v4.length, 2);                      /* 이어진 같은 지역은 한 줄로 합친다 */
});
test('실린 자료의 지역 이름은 모두 지도에 있다', () => {
  const d = require('../../firebase/functions/data/kr-geo.json');
  assert.ok(d.places.length > 150); d.places.forEach(([a, b]) => assert.ok(M.sgg[a] && M.sgg[a][b], a + ' ' + b));
  for (let i = 1; i < d.v4.length; i++) assert.ok(d.v4[i][0] > d.v4[i - 1][1]);
});
