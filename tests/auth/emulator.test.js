/* Firestore·함수 모의 서버 시험. 실행: npm test (firebase/functions 폴더) */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) test('모의 서버 시험', { skip: '모의 서버에서만 돈다' }, () => {});
else {
  const PROJECT = process.env.GCLOUD_PROJECT || 'demo-login', DOCS = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
  const { firestoreStore } = require('../../firebase/functions/lib/store-firestore.js');
  const wipe = () => fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const store = firestoreStore(PROJECT);
  require('./service-cases.js')('Firestore', async () => { await wipe(); return store; });

  test('브라우저 직접 접근 거절', async () => {
    for (const c of ['members', 'creds', 'sessions', 'fails', 'tickets', 'requests', 'days', 'totals', 'meta']) {
      await store.set(c, 'z00079', { a: 1 });
      assert.equal((await fetch(`${DOCS}/${c}/z00079`)).status, 403, c + ' 읽기');
      assert.equal((await fetch(`${DOCS}/${c}?documentId=new`, { method: 'POST', body: '{"fields":{}}' })).status, 403, c + ' 쓰기');
    }
  });

  const API = `http://127.0.0.1:5001/${PROJECT}/asia-northeast3/api`, SITE = 'https://comdoctor76-droid.github.io';
  const post = (body, origin = SITE, h) => fetch(API, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, origin ? { Origin: origin } : {}, h), body: typeof body === 'string' ? body : JSON.stringify(body) });
  test('HTTP 입구: 허용한 주소만', async () => {
    await wipe();
    const ok = await post({ op: 'me' });
    assert.equal(ok.status, 200); assert.equal(ok.headers.get('access-control-allow-origin'), SITE); assert.deepEqual(await ok.json(), { ok: true, result: null });
    for (const o of ['https://example.com', 'https://comdoctor76-droid.github.io.evil.com', '']) assert.equal((await post({ op: 'me' }, o)).status, 403, o);
    const pre = await fetch(API, { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST' } });
    assert.equal(pre.status, 204); assert.match(pre.headers.get('access-control-allow-headers'), /content-type/i);
    assert.equal((await fetch(API, { headers: { Origin: SITE } })).status, 405);
  });
  test('HTTP 입구: 오류 응답과 전체 흐름', async () => {
    await wipe();
    assert.deepEqual(await (await post({ op: 'nope' })).json(), { ok: false, code: 'bad', msg: '없는 기능입니다.' });
    assert.equal((await post('{깨진')).status, 400);
    const call = async (op, args, token) => { const r = await (await post({ op, args, token })).json(); assert.ok(r.ok, JSON.stringify(r)); return r.result; };
    await call('bootstrapAdmin', { code: 'local-setup-code', id: 'z99999', name: '시험관리자', last4: '0000' });
    const { ticket } = await call('verifyFirst', { id: 'z99999', last4: '0000' });
    const { token } = await call('activate', { ticket, pw: 'study2027', learn: false, ver: 'v1' });
    const rows = Array.from({ length: 1000 }, (_, i) => ({ emp_id: 'y' + String(10000 + i), name: '시험' + i, region: '시험지역단', team: '', branch: '', team_code: '', month: '1', last4: '1234' }));
    await call('importRoster', { rows, block: [] }, token);
    const d = await call('data', { from: '2027-01-01', to: '2027-01-02' }, token);
    assert.equal(d.members.length, 1001);
  });
}
