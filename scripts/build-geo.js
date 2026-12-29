/* ═══════════════════════════════════════════════════════════════
   build-geo.js — DB-IP City Lite 에서 국내 대역만 뽑아 firebase/functions/data/kr-geo.json 을 만든다.
   실행: node scripts/build-geo.js <dbip-city-lite-YYYY-MM.csv.gz> [파일 더]
   · 받는 곳: https://db-ip.com/db/download/ip-to-city-lite (CSV) 또는 npm 의 @ip-location-db/dbip-city
   · 자료의 영문 지명은 표기가 제각각이라 쓰지 않는다. 위도·경도를 auth/kr-map.js 의 경계에 대입한다.
   · 국내 대역의 5% 이상이 몰린 좌표는 통신사 본사 위치이므로 뺀다.
   ═══════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), readline = require('node:readline');
const { v4, v6 } = require('../firebase/functions/lib/geo.js');
const RAD = Math.PI / 180, SCALE = 443.5, NEAR = 12;           /* 지도 좌표: 횡축 메르카토르, 중앙 경선 127.5도 */
function project(la, lo) {
  const l = (lo - 127.5) * RAD, p = la * RAD, c = Math.cos(p);
  return [1008 + SCALE * c * l * (1 + c * c * l * l / 6 * (1 - Math.tan(p) ** 2)) / RAD, 1161 - SCALE * (la - 36 + Math.sin(p) * c * l * l / 2 / RAD)];
}
function rings(d) { let x, y; return d.split('z').filter(Boolean).map(s => { const r = []; s.replace(/([Ml])(-?[\d.]+),(-?[\d.]+)/g, (_, c, a, b) => { if (c === 'M') { x = +a; y = +b; } else { x += +a; y += +b; } r.push([x, y]); }); return r; }); }
function inside(rs, x, y) { let i = false; for (const r of rs) for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [p, q] = r[a], [u, v] = r[b]; if ((q > y) !== (v > y) && x < (u - p) * (y - q) / (v - q) + p) i = !i; } return i; }
function mapper(M) {
  const S = []; for (const a in M.sgg) for (const b in M.sgg[a]) S.push({ n: [a, b], r: rings(M.sgg[a][b].d) });
  return (la, lo) => {
    const [x, y] = project(la, lo); let hit = S.find(s => inside(s.r, x, y)), best = NEAR;
    if (!hit) for (const s of S) for (const r of s.r) for (const [p, q] of r) { const d = Math.hypot(p - x, q - y); if (d < best) { best = d; hit = s; } }   /* 해안선 바로 밖 */
    return hit ? hit.n : null;
  };
}
function csv(line) { const o = []; line.replace(/("([^"]|"")*"|[^,]*)(,|$)/g, (m, c, _, e) => { o.push(c[0] === '"' ? c.slice(1, -1).replace(/""/g, '"') : c); return ''; }); return o; }
function parse(line) {
  if (!/\bKR\b/.test(line)) return null; const f = csv(line.trim());
  const at = f[2] === 'KR' ? 7 : f[3] === 'KR' ? 6 : 0;           /* 앞은 npm 배포본, 뒤는 db-ip.com 원본 */
  return at && f[at] !== '' && isFinite(f[at]) && isFinite(f[at + 1]) ? { a: f[0], b: f[1], la: +f[at], lo: +f[at + 1] } : null;
}
function build(lines, M) {
  const rows = lines.map(parse).filter(Boolean), n = {}, key = r => r.la + ',' + r.lo, where = mapper(M), memo = {}, places = [], idx = {}, out = { v4: [], v6: [] };
  rows.forEach(r => { n[key(r)] = (n[key(r)] || 0) + 1; });
  rows.forEach(r => {
    const k = key(r); if (rows.length >= 20 && n[k] > rows.length * 0.05) return;
    if (!(k in memo)) memo[k] = where(r.la, r.lo);
    const p = memo[k]; if (!p) return;
    const name = p.join(' '); if (!(name in idx)) { idx[name] = places.length; places.push(p); }
    r.a.includes(':') ? out.v6.push([v6(r.a), v6(r.b), idx[name]]) : out.v4.push([v4(r.a), v4(r.b), idx[name]]);
  });
  const next = { v4: x => x + 1, v6: x => (BigInt('0x' + x) + 1n).toString(16).padStart(32, '0') };
  for (const t of ['v4', 'v6']) {
    out[t].sort((x, y) => x[0] < y[0] ? -1 : 1);
    out[t] = out[t].reduce((o, r) => { const l = o[o.length - 1]; if (l && l[2] === r[2] && next[t](l[1]) === r[0]) l[1] = r[1]; else o.push(r); return o; }, []);
  }
  return { source: 'IP Geolocation by DB-IP (https://db-ip.com), CC BY 4.0', places, v4: out.v4, v6: out.v6 };
}
async function main(files) {
  if (!files.length) { console.error('자료 파일을 함께 적어 주세요. 예: node scripts/build-geo.js dbip-city-lite-2027-01.csv.gz'); process.exit(1); }
  global.window = {}; require('../auth/kr-map.js'); const lines = [];
  for (const f of files) { const s = fs.createReadStream(f); for await (const l of readline.createInterface({ input: f.endsWith('.gz') ? s.pipe(zlib.createGunzip()) : s })) if (/\bKR\b/.test(l)) lines.push(l); }
  const d = build(lines, global.window.KR_MAP), to = path.join(__dirname, '../firebase/functions/data/kr-geo.json');
  if (!d.v4.length) { console.error('국내 대역을 찾지 못했습니다. 파일 형식을 확인해 주세요.'); process.exit(1); }
  fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, JSON.stringify(d));
  console.log(`지역 ${d.places.length}곳, IPv4 ${d.v4.length}줄, IPv6 ${d.v6.length}줄 → ${path.relative(process.cwd(), to)}`);
}
module.exports = { build };
if (require.main === module) main(process.argv.slice(2));
