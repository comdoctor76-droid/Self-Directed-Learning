/* IP → 시·도, 시·군·구. 자료는 scripts/build-geo.js 가 만든 data/kr-geo.json (IP Geolocation by DB-IP, CC BY 4.0) */
'use strict';
const net = require('node:net');
function v4(ip) { return ip.split('.').reduce((n, x) => n * 256 + Number(x), 0); }
function v6(ip) {                                     /* 32자리 16진수로 펼친다 */
  const m = ip.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/); if (m) { const n = v4(m[2]); ip = m[1] + Math.floor(n / 65536).toString(16) + ':' + (n % 65536).toString(16); }
  const [a, b] = ip.toLowerCase().split('::'), A = a ? a.split(':') : [], B = b ? b.split(':') : [];
  return A.concat(b === undefined ? [] : Array(8 - A.length - B.length).fill('0'), B).map(x => x.padStart(4, '0')).join('');
}
function find(list, x) { let a = 0, b = list.length - 1; while (a <= b) { const m = (a + b) >> 1, r = list[m]; if (x < r[0]) b = m - 1; else if (x > r[1]) a = m + 1; else return r[2]; } return -1; }
/* ranges = {places: [[시·도, 시·군·구]], v4: [[처음, 끝, 번호]], v6: [[처음, 끝, 번호]]} 처음 순서로 정렬 */
function createLocator(ranges) {
  const none = () => ({ sd: '', sgg: '' });
  return ip => {
    ip = String(ip || '').replace(/^::ffff:(?=\d+\.)/i, ''); const kind = net.isIP(ip);
    if (!ranges || !kind || ip.includes('%')) return none();
    const p = ranges.places[kind === 4 ? find(ranges.v4, v4(ip)) : find(ranges.v6, v6(ip))];
    return p ? { sd: p[0], sgg: p[1] } : none();
  };
}
module.exports = { createLocator, v4, v6 };
