/* ═══════════════════════════════════════════════════════════════
   여러 앱이 함께 쓰는 로그인 서버. 준비 방법은 auth/SETUP.md
   · api   : 브라우저가 부르는 유일한 입구. {op, token, args} → {ok, result} 또는 {ok:false, code, msg}
   · daily : 매일 새벽 보유 기간이 지난 기록을 지운다
   ═══════════════════════════════════════════════════════════════ */
'use strict';
const zlib = require('node:zlib');
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { createService } = require('./lib/service.js');
const { firestoreStore } = require('./lib/store-firestore.js');
const { createLocator } = require('./lib/geo.js');
const { cleanup } = require('./lib/cleanup.js');

const REGION = 'asia-northeast3', SITE = 'https://comdoctor76-droid.github.io', LOCAL = process.env.FUNCTIONS_EMULATOR === 'true';
const LAST4_KEY = defineSecret('LAST4_KEY'), SETUP_CODE = defineSecret('SETUP_CODE');
const store = firestoreStore();
let service, places = null;
try { places = require('./data/kr-geo.json'); } catch (_) { console.warn('지역 자료가 없어 접속 지역을 비워 둡니다. scripts/build-geo.js 참고'); }
function svc() {
  if (!service) {
    const last4Key = LAST4_KEY.value(); if (!last4Key) throw new Error('LAST4_KEY 가 없습니다.');
    service = createService({ store, now: Date.now, last4Key, setupCode: SETUP_CODE.value(), locate: createLocator(places) });
  }
  return service;
}
function allowed(o) { return o === SITE || (LOCAL && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(o || '')); }
/* 맨 끝 주소는 Google 이 붙인 실제 접속 주소다. 앞쪽은 보낸 사람이 꾸밀 수 있어 쓰지 않는다 */
function ipOf(req) { return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').pop().trim().replace(/^::ffff:/, ''); }
function send(req, res, status, body) {
  const s = JSON.stringify(body); res.status(status).set('Content-Type', 'application/json; charset=utf-8').set('Cache-Control', 'no-store');
  if (s.length > 2000 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { res.set('Content-Encoding', 'gzip'); res.end(zlib.gzipSync(s)); } else res.end(s);
}

exports.api = onRequest({ region: REGION, secrets: [LAST4_KEY, SETUP_CODE], memory: '512MiB', timeoutSeconds: 120, maxInstances: 10, invoker: 'public', cors: false }, async (req, res) => {
  const origin = req.headers.origin; res.set('Vary', 'Origin');
  if (!allowed(origin)) return send(req, res, 403, { ok: false, code: 'forbidden', msg: '허용되지 않은 주소입니다.' });
  res.set('Access-Control-Allow-Origin', origin);
  if (req.method === 'OPTIONS') { res.set('Access-Control-Allow-Methods', 'POST').set('Access-Control-Allow-Headers', 'Content-Type').set('Access-Control-Max-Age', '3600'); return res.status(204).end(); }
  if (req.method !== 'POST') return send(req, res, 405, { ok: false, code: 'bad', msg: '없는 기능입니다.' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = null; } }   /* 화면은 text/plain 으로 보낸다 */
  if (!b || typeof b !== 'object' || (req.rawBody && req.rawBody.length > 2 * 1024 * 1024)) return send(req, res, 400, { ok: false, code: 'bad', msg: '보낸 내용이 너무 크거나 형식이 맞지 않습니다.' });
  try { send(req, res, 200, { ok: true, result: await svc().call(b.op, b.token, b.args, { ip: ipOf(req), origin }) }); }
  catch (e) {
    if (e.userMsg) return send(req, res, 200, { ok: false, code: e.code, msg: e.userMsg });
    console.error('api 오류', String(b.op).slice(0, 30), e.code || '', e.stack ? e.stack.split('\n').slice(1, 4).join(' ') : '');   /* 사번과 입력값은 남기지 않는다 */
    send(req, res, 500, { ok: false, code: 'server', msg: '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  }
});

exports.daily = onSchedule({ region: REGION, schedule: '10 4 * * *', timeZone: 'Asia/Seoul', memory: '512MiB', timeoutSeconds: 1800, retryCount: 2 }, () => cleanup(store, Date.now()));
