/* 로그인 규칙 시험. 메모리 저장소와 Firestore 모의 서버에서 똑같이 돌린다. 모두 가상 사번이다. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createService } = require('../../firebase/functions/lib/service.js');
const { cleanup } = require('../../firebase/functions/lib/cleanup.js');
const MIN = 60000, HOUR = 60 * MIN, T0 = Date.parse('2027-03-02T01:00:00Z');   /* 한국 시각 오전 10시 */
const ID = 'z00079', NAME = '시험플래너', FIRST = 'welcome-2027', PW = 'study2027', VER = 'v1', ADMIN = 'z99999', CODE = 'setup-code-for-tests';
const row = (id, x) => Object.assign({ emp_id: id, name: NAME, region: '시험1지역단', team: '빛고을교육팀', branch: '무등지점', team_code: 'T111', month: '3' }, x);
/* 시험용 인증기: 휴대폰의 지문·얼굴 인증이 만드는 것과 같은 모양의 자료를 만든다 */
const SITE = 'https://comdoctor76-droid.github.io', RP = 'comdoctor76-droid.github.io', b64 = b => Buffer.from(b).toString('base64url');
function phone(alg = -7) {
  const k = alg === -7 ? crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }) : crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const credId = b64(crypto.randomBytes(16));
  const authData = (rp, flags) => Buffer.concat([crypto.createHash('sha256').update(rp).digest(), Buffer.from([flags, 0, 0, 0, 0])]);
  const client = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin }));
  return {
    add: (challenge, o = {}) => ({ challenge, credId, alg, publicKey: b64(k.publicKey.export({ type: 'spki', format: 'der' })), clientData: b64(client('webauthn.create', challenge, o.origin || SITE)), authData: b64(authData(o.rp || RP, o.flags === undefined ? 0x45 : o.flags)) }),
    get: (challenge, o = {}) => { const a = authData(o.rp || RP, o.flags === undefined ? 0x05 : o.flags), c = client(o.type || 'webauthn.get', o.signed || challenge, o.origin || SITE);
      return { challenge, id: o.id || ID, credId, authData: b64(a), clientData: b64(c), signature: b64(crypto.sign('sha256', Buffer.concat([a, crypto.createHash('sha256').update(c).digest()]), k.privateKey)), pw: o.pw || 'brandnew2027' }; }
  };
}
const AT = { origin: SITE };
const who = (id, x) => Object.assign({ id, name: id === 'z99999' ? '시험관리자' : NAME, code: FIRST }, x);

async function world(makeStore) {
  const w = { t: T0, store: await makeStore() };
  w.svc = createService({ store: w.store, now: () => w.t, last4Key: 'test-key', setupCode: CODE, locate: () => ({ sd: '전남광주', sgg: '서구' }) });
  w.seen = [];
  w.call = async (op, token, args, ctx) => { const r = await w.svc.call(op, token, args || {}, Object.assign({ ip: '192.0.2.7' }, ctx)); w.seen.push(r); return r; };
  w.fails = async (op, token, args, code, ctx) => { let e; try { await w.call(op, token, args, ctx); } catch (x) { e = x; } assert.ok(e, op + ' 이(가) 거절되어야 한다'); assert.ok(e.userMsg, String(e.stack)); if (code) assert.equal(e.code, code); return e; };
  w.join = async (id, learn = true, pw = PW) => { const { ticket } = await w.call('verifyFirst', null, who(id)); return w.call('activate', null, { ticket, pw, learn, ver: VER, app: 'self-learning', device: '아이폰' }); };
  const boot = await w.call('bootstrapAdmin', null, { code: CODE, id: ADMIN, name: '시험관리자' });
  w.admin = (await w.call('activate', null, { ticket: boot.ticket, pw: PW, learn: false, ver: VER })).token;
  await w.call('setFirstCode', w.admin, { code: FIRST });
  await w.call('importRoster', w.admin, { rows: [row(ID), row('z00089')], block: [] });
  return w;
}

module.exports = function run(label, makeStore) {
  const it = (name, fn) => test(label + ': ' + name, async () => fn(await world(makeStore)));

  it('첫 로그인', async w => {
    const s = await w.join(ID);
    assert.equal(s.exp, T0 + 24 * HOUR);
    assert.equal((await w.call('me', s.token)).emp_id, ID);
    const again = await w.call('login', null, { id: ' Z00079 ', pw: PW });
    assert.equal(again.member.name, '시험플래너');
    await w.fails('verifyFirst', null, who(ID));          /* 이미 시작한 계정은 첫 접속 코드로 못 연다 */
  });
  it('확인 표는 한 번만, 10분 안에만 쓴다', async w => {
    const { ticket } = await w.call('verifyFirst', null, who(ID));
    w.t += 10 * MIN + 1000;
    await w.fails('activate', null, { ticket, pw: PW, learn: false, ver: VER }, 'ticket');
    const a = (await w.call('verifyFirst', null, who(ID))).ticket, b = (await w.call('verifyFirst', null, who(ID))).ticket;
    await w.call('activate', null, { ticket: a, pw: PW, learn: false, ver: VER });
    await w.fails('activate', null, { ticket: a, pw: 'other2027', learn: false, ver: VER }, 'ticket');
    await w.fails('activate', null, { ticket: b, pw: 'other2027', learn: false, ver: VER }, 'ticket');
  });
  it('약한 비밀번호와 동의 없는 가입은 거절', async w => {
    const { ticket } = await w.call('verifyFirst', null, who(ID));
    for (const pw of ['short1', 'onlyletters', '1234567890', 'az00079bc', 'a1'.repeat(101)]) await w.fails('activate', null, { ticket, pw, learn: false, ver: VER }, 'bad');
    await w.fails('activate', null, { ticket, pw: PW, learn: false }, 'bad');
    await w.call('activate', null, { ticket, pw: PW, learn: false, ver: VER });
  });
  it('틀린 코드와 없는 사번은 같은 문구', async w => {
    const a = await w.fails('verifyFirst', null, who(ID, { code: 'wrong-code' })), b = await w.fails('verifyFirst', null, who('z77777'));
    assert.equal(a.userMsg, b.userMsg);
    const c = await w.fails('login', null, { id: ID, pw: 'x' }), d = await w.fails('login', null, { id: 'z77777', pw: 'x' });
    assert.equal(c.userMsg, d.userMsg);
  });
  it('5회 틀리면 15분 잠금', async w => {
    await w.join(ID);
    for (let i = 0; i < 4; i++) assert.notEqual((await w.fails('login', null, { id: ID, pw: 'wrong' })).code, 'locked');
    await w.fails('login', null, { id: ID, pw: 'wrong' }, 'locked');
    await w.fails('login', null, { id: ID, pw: PW }, 'locked');
    w.t += 15 * MIN + 1000;
    assert.ok((await w.call('login', null, { id: ID, pw: PW })).token);
  });
  it('다섯 번째에 맞히면 들어간다', async w => {
    await w.join(ID);
    for (let i = 0; i < 4; i++) await w.fails('login', null, { id: ID, pw: 'wrong' });
    await w.call('login', null, { id: ID, pw: PW });
    assert.notEqual((await w.fails('login', null, { id: ID, pw: 'wrong' })).code, 'locked');
  });
  it('동시에 10번 틀려도 5회에서 잠김', async w => {
    await w.join(ID);
    const r = await Promise.allSettled(Array.from({ length: 10 }, () => w.svc.call('login', null, { id: ID, pw: 'wrong' }, {})));
    assert.deepEqual(r.map(x => x.reason.code).sort(), ['bad', 'bad', 'bad', 'bad'].concat(Array(6).fill('locked')));
    await w.fails('login', null, { id: ID, pw: PW }, 'locked');
  });
  it('첫 확인 누적 15회면 관리자 해제 전까지 잠금', async w => {
    for (let k = 0; k < 3; k++) { for (let i = 0; i < 5; i++) await w.fails('verifyFirst', null, who(ID, { code: 'wrong-code' })); w.t += 16 * MIN; }
    w.t += 7 * HOUR;
    assert.match((await w.fails('verifyFirst', null, who(ID), 'locked')).userMsg, /관리자/);
    w.t += 10 * HOUR;
    await w.fails('verifyFirst', null, who(ID), 'locked');
    await w.call('resetMember', w.admin, { id: ID });
    assert.ok((await w.call('verifyFirst', null, who(ID))).ticket);
  });
  it('한 곳에서 여러 사번을 100번 틀리면 한 시간 막힌다', async w => {
    for (let i = 0; i < 100; i++) await w.fails('verifyFirst', null, who('y' + String(10000 + i)), null, { ip: '203.0.113.9' });
    await w.fails('verifyFirst', null, who(ID), 'locked', { ip: '203.0.113.9' });
    assert.ok((await w.call('verifyFirst', null, who(ID), { ip: '203.0.113.10' })).ticket);
    w.t += HOUR + 1000;
    assert.ok((await w.call('verifyFirst', null, who(ID), { ip: '203.0.113.9' })).ticket);
  });
  it('24시간 뒤 만료, 로그아웃하면 바로 끝', async w => {
    const a = (await w.join(ID)).token, b = (await w.call('login', null, { id: ID, pw: PW })).token;
    await w.call('logout', b);
    assert.equal(await w.call('me', b), null);
    assert.ok(await w.call('me', a));
    w.t += 24 * HOUR + 1000;
    assert.equal(await w.call('me', a), null);
    await w.fails('visit', a, {}, 'auth');
  });
  it('차단·초기화·비밀번호 변경은 다른 기기도 로그아웃', async w => {
    const two = async () => [(await w.call('login', null, { id: ID, pw: PW })).token, (await w.call('login', null, { id: ID, pw: PW })).token];
    await w.join(ID);
    let [a, b] = await two();
    await w.call('changePassword', a, { cur: PW, pw: 'newer2027' });
    assert.ok(await w.call('me', a)); assert.equal(await w.call('me', b), null);
    await w.call('changePassword', a, { cur: 'newer2027', pw: PW });
    [a, b] = await two();
    await w.call('setBlocked', w.admin, { id: ID, on: true });
    assert.equal(await w.call('me', a), null); assert.equal(await w.call('me', b), null);
    await w.fails('login', null, { id: ID, pw: PW });
    await w.call('setBlocked', w.admin, { id: ID, on: false });
    assert.equal(await w.call('me', a), null);
    [a, b] = await two();
    await w.call('resetMember', w.admin, { id: ID });
    assert.equal(await w.call('me', a), null); assert.equal(await w.call('me', b), null);
    await w.fails('login', null, { id: ID, pw: PW });
    await w.join(ID);
  });
  it('일반 사용자는 관리자 op 거절', async w => {
    const { token } = await w.join(ID);
    for (const op of ['setFirstCode', 'firstCodeInfo', 'data', 'listRequests', 'dropRequest', 'importRoster', 'updateMember', 'setBlocked', 'resetMember']) {
      await w.fails(op, token, { id: ID }, 'forbidden'); await w.fails(op, null, { id: ID }, 'auth');
    }
    await w.fails('constructor', token, {}, 'bad');
  });
  it('자기 역할은 못 바꾼다', async w => {
    await w.call('importRoster', w.admin, { rows: [row(ID, { role: 'admin' })], block: [] });
    await w.call('updateMember', w.admin, { id: ID, patch: { role: 'admin', active: true, branch: '상무지점' } });
    const m = (await w.call('data', w.admin, { from: '2027-03-01', to: '2027-03-02' })).members.find(x => x.emp_id === ID);
    assert.equal(m.role, 'member'); assert.equal(m.active, false); assert.equal(m.branch, '상무지점');
  });
  it('명단 다시 올리기는 계정을 지키고, 빠진 사람을 막는다', async w => {
    const s = await w.join(ID);
    await w.call('importRoster', w.admin, { rows: [row(ID, { branch: '상무지점' })], block: ['z00089', ADMIN] });
    const m = await w.call('me', s.token); assert.equal(m.branch, '상무지점'); assert.equal(m.learn, true);
    const all = (await w.call('data', w.admin, { from: '2027-03-01', to: '2027-03-02' })).members;
    assert.equal(all.find(x => x.emp_id === 'z00089').blocked, true); assert.equal(all.find(x => x.emp_id === ADMIN).blocked, false);
    await w.fails('importRoster', w.admin, { rows: [row('z00099'), row('bad')], block: [] }, 'bad');
    assert.equal((await w.call('data', w.admin, { from: '2027-03-01', to: '2027-03-02' })).members.length, 3);   /* 하나라도 잘못되면 아무것도 저장하지 않는다 */
  });
  it('사번, 성명, 지역단만 있는 명단: 없는 항목은 비우거나 그대로 둔다', async w => {
    await w.call('importRoster', w.admin, { rows: [{ emp_id: '312345', name: '시험직원', region: '전남지역단' }, { emp_id: ID, name: NAME, region: '새지역단' }], block: [] });
    const all = (await w.call('data', w.admin, { from: '2027-03-01', to: '2027-03-02' })).members, n = all.find(x => x.emp_id === '312345'), old = all.find(x => x.emp_id === ID);
    assert.deepEqual([n.region, n.team, n.branch, n.team_code, n.month, n.role], ['전남지역단', '', '', '', '', 'member']);
    assert.deepEqual([old.region, old.branch], ['새지역단', '무등지점']);
    assert.ok((await w.call('verifyFirst', null, { id: '312345', name: ' 시험 직원 ', code: FIRST })).ticket);
  });
  it('첫 접속 코드: 성명과 코드가 모두 맞아야 하고, 바꾸면 예전 코드는 못 쓴다', async w => {
    const a = await w.fails('verifyFirst', null, who(ID, { name: '다른사람' })), b = await w.fails('verifyFirst', null, who(ID, { code: 'wrong-code' }));
    assert.equal(a.userMsg, b.userMsg);
    await w.fails('setFirstCode', w.admin, { code: '123' }, 'bad');
    await w.call('setFirstCode', w.admin, { code: 'changed-2027' });
    await w.fails('verifyFirst', null, who(ID));
    assert.ok((await w.call('verifyFirst', null, who(ID, { code: 'changed-2027' }))).ticket);
    assert.equal((await w.call('firstCodeInfo', w.admin)).at, new Date(w.t).toISOString());
    assert.ok(!JSON.stringify(await w.store.list('meta')).includes('changed-2027'));
  });
  it('첫 접속 코드를 정하기 전에는 처음 로그인을 할 수 없다', async w => {
    await w.store.del('meta', 'firstcode');
    await w.fails('verifyFirst', null, who(ID));
    await w.fails('verifyFirst', null, who(ID, { code: '' }));
    assert.equal(await w.call('firstCodeInfo', w.admin), null);
  });
  it('방문과 학습 기록, 동의 철회', async w => {
    const { token } = await w.join(ID), at = new Date(T0).toISOString(), ev = { app: 'heart-chop', kind: 'card', page: 'a.html', title: '카드', at };
    await w.call('visit', token, { app: 'heart-chop', device: 'Windows PC' });
    await w.call('log', token, { events: [ev] });
    let d = await w.call('data', w.admin, { from: '2027-03-02', to: '2027-03-02' });
    const mine = d.visits.filter(v => v.emp_id === ID);
    assert.deepEqual(mine.map(v => [v.app, v.device, v.ip, v.sgg]), [['self-learning', '아이폰', '192.0.2.7', '서구'], ['heart-chop', 'Windows PC', '192.0.2.7', '서구']]);
    assert.deepEqual(d.activity, [Object.assign({ emp_id: ID }, ev)]);
    assert.equal(d.visits.find(v => v.emp_id === ADMIN).sgg, '');           /* 동의하지 않은 사람은 지역을 남기지 않는다 */
    await w.call('setLearn', token, { on: false });
    await w.call('log', token, { events: [ev] });
    d = await w.call('data', w.admin, { from: '2027-03-02', to: '2027-03-02' });
    assert.deepEqual(d.activity, []); assert.ok(d.visits.every(v => v.sd === '' && v.sgg === ''));
    await w.call('consent', token, { learn: true, ver: 'v2' });
    const m = await w.call('me', token); assert.equal(m.learn, true); assert.equal(m.consent_ver, 'v2');
  });
  it('log 제한', async w => {
    const { token } = await w.join(ID), at = new Date(T0).toISOString(), e = x => Object.assign({ app: 'self-learning', kind: 'card', page: 'a.html', title: 't', at }, x);
    await w.call('log', token, { events: [e({ kind: 'evil' }), e({ at: new Date(T0 - 25 * HOUR).toISOString() }), e({ at: 'x' }), e({ at: new Date(T0 + HOUR).toISOString() }), null, e({ title: '가'.repeat(300) })] });
    let a = (await w.call('data', w.admin, { from: '2027-03-01', to: '2027-03-03' })).activity;
    assert.equal(a.length, 1); assert.equal(a[0].title.length, 200);
    for (let i = 0; i < 6; i++) await w.call('log', token, { events: Array.from({ length: 100 }, () => e()) });
    a = (await w.call('data', w.admin, { from: '2027-03-02', to: '2027-03-02' })).activity;
    assert.equal(a.length, 500);
  });
  it('초기화 요청', async w => {
    await w.call('requestReset', null, { id: ID, name: '시험플래너' });
    assert.equal(await w.call('requestReset', null, { id: 'z77777', name: '없는사람' }), await w.call('requestReset', null, { id: 'z00089', name: '둘째' }));
    const q = await w.call('listRequests', w.admin); assert.deepEqual(q.map(x => x.emp_id).sort(), [ID, 'z00089']);
    await w.call('dropRequest', w.admin, { id: 'z00089' });
    await w.call('resetMember', w.admin, { id: ID });
    assert.deepEqual(await w.call('listRequests', w.admin), []);
  });
  it('관리자 계정은 막거나 초기화할 수 없다', async w => {
    await w.fails('setBlocked', w.admin, { id: ADMIN, on: true }, 'bad'); await w.fails('resetMember', w.admin, { id: ADMIN }, 'bad');
    await w.fails('setBlocked', w.admin, { id: 'z77777', on: true }, 'bad'); await w.fails('updateMember', w.admin, { id: 'z77777', patch: {} }, 'bad');
  });
  it('bootstrapAdmin 은 한 번만', async w => {
    await w.fails('bootstrapAdmin', null, { code: CODE, id: 'z11111', name: '둘째' }, 'forbidden');
    await w.store.del('meta', 'bootstrap');
    await w.fails('bootstrapAdmin', null, { code: 'wrong', id: 'z11111', name: '둘째' }, 'forbidden');
    const off = createService({ store: w.store, now: () => w.t, last4Key: 'k', setupCode: '', locate: () => ({ sd: '', sgg: '' }) });
    await assert.rejects(off.call('bootstrapAdmin', null, { code: '', id: 'z11111', name: '둘째' }, {}), e => e.code === 'forbidden');
  });
  it('비밀값이 응답에 없다', async w => {
    const { token } = await w.join(ID);
    await w.call('me', token); await w.call('data', w.admin, { from: '2027-03-01', to: '2027-03-02' });
    assert.doesNotMatch(JSON.stringify(w.seen), /"(pw|l4|salt|sv)"/);
    for (const c of ['members', 'creds', 'sessions', 'tickets']) { const raw = JSON.stringify(await w.store.list(c)); assert.ok(!raw.includes(PW)); assert.ok(!raw.includes(token)); }
  });
  it('자동 삭제', async w => {
    const DAY = 24 * HOUR, { token } = await w.join(ID), at = new Date(T0).toISOString();
    await w.call('log', token, { events: [{ app: 'heart-chop', kind: 'card', page: 'a.html', title: '카드', at }] });
    await w.call('verifyFirst', null, who('z00089'));
    const visits = async () => (await w.call('data', w.admin, { from: '2027-03-02', to: '2027-03-02' })).visits;
    const relogin = async () => { w.admin = (await w.call('login', null, { id: ADMIN, pw: PW })).token; };
    w.t = T0 + 89 * DAY; await cleanup(w.store, w.t); await relogin();
    assert.ok((await visits()).every(v => v.ip === '192.0.2.7'));
    assert.equal((await w.store.list('sessions')).length, 1); assert.equal((await w.store.list('tickets')).length, 0);
    w.t = T0 + 91 * DAY; await cleanup(w.store, w.t); await relogin();
    assert.deepEqual(await visits(), []);
    await w.call('setBlocked', w.admin, { id: 'z00089', on: true });
    w.t += 29 * DAY; await cleanup(w.store, w.t); assert.ok(await w.store.get('members', 'z00089'));
    w.t += 2 * DAY; await cleanup(w.store, w.t);
    assert.equal(await w.store.get('members', 'z00089'), null); assert.equal(await w.store.get('creds', 'z00089'), null);
    await cleanup(w.store, w.t);                                             /* 두 번 돌아도 합계가 바뀌지 않는다 */
    assert.equal(await w.store.get('days', '2027-03-02_' + ID), null);
    assert.deepEqual(await w.store.get('totals', '2027-03-02'), { day: '2027-03-02', visits: 2, visitors: 2, cards: 1, apps: { 'self-learning': 2 } });
    assert.ok(await w.store.get('members', ID));
  });
  it('한 곳에서 동시에 쏟아져도 100번을 넘겨 확인하지 않는다', async w => {
    const r = await Promise.allSettled(Array.from({ length: 160 }, (_, i) => w.svc.call('verifyFirst', null, who('y' + (10000 + i)), { ip: '203.0.113.9' })));
    assert.deepEqual([r.filter(x => x.reason.code === 'bad').length, r.filter(x => x.reason.code === 'locked').length], [100, 60]);
  });
  it('맞게 들어온 사람은 한 곳의 횟수를 쓰지 않는다', async w => {
    await w.join(ID);
    for (let i = 0; i < 25; i++) await w.call('login', null, { id: ID, pw: PW });
    assert.equal((await w.store.list('fails')).reduce((n, f) => n + f.n, 0), 0);
  });
  it('초기화 뒤 선택 동의를 하지 않으면 예전 학습 기록을 지운다', async w => {
    const { token } = await w.join(ID);
    await w.call('log', token, { events: [{ app: 'heart-chop', kind: 'card', page: 'a.html', title: '카드', at: new Date(T0).toISOString() }] });
    await w.call('resetMember', w.admin, { id: ID }); await w.join(ID, false);
    const d = await w.call('data', w.admin, { from: '2027-03-02', to: '2027-03-02' });
    assert.deepEqual(d.activity, []); assert.ok(d.visits.every(v => v.sgg === ''));
  });
  it('지우다 멈춘 학습 기록은 매일 정리에서 마저 지운다', async w => {
    const { token } = await w.join(ID), list = w.store.list;
    await w.call('log', token, { events: [{ app: 'heart-chop', kind: 'card', page: 'a.html', title: '카드', at: new Date(T0).toISOString() }] });
    w.store.list = async (c, q) => { if (c === 'days') throw new Error('끊김'); return list(c, q); };
    try { await assert.rejects(w.call('setLearn', token, { on: false })); } finally { w.store.list = list; }
    await cleanup(w.store, w.t);
    assert.deepEqual((await w.call('data', w.admin, { from: '2027-03-02', to: '2027-03-02' })).activity, []);
  });
  it('방문 기록을 저장하지 못해도 로그인은 된다', async w => {
    await w.join(ID); const tx = w.store.tx, err = console.error; console.error = () => {};
    w.store.tx = fn => tx(t => fn(Object.assign({}, t, { get: (c, id) => { if (c === 'days') throw new Error('끊김'); return t.get(c, id); } })));
    try { assert.ok((await w.call('login', null, { id: ID, pw: PW })).token); } finally { w.store.tx = tx; console.error = err; }
  });
  it('한 사람의 계정과 기록을 모두 지운다', async w => {
    const { token } = await w.join(ID); await w.call('requestReset', null, { id: ID, name: '시험' });
    await w.fails('eraseMember', token, { id: ID }, 'forbidden'); await w.fails('eraseMember', w.admin, { id: ADMIN }, 'bad');
    await w.call('eraseMember', w.admin, { id: ID });
    assert.equal(await w.call('me', token), null);
    for (const c of ['members', 'creds', 'requests', 'days', 'fails']) assert.ok(!JSON.stringify(await w.store.list(c)).includes(ID), c);
    await w.call('eraseMember', w.admin, { id: ID });              /* 중간에 멈췄을 때 다시 눌러도 된다 */
  });
  it('명단에 관리자 사번이 있으면 소속만 채운다', async w => {
    await w.call('importRoster', w.admin, { rows: [row(ADMIN, { region: '전남지역단', name: '다른 이름' })], block: [ADMIN] });
    const m = await w.call('me', w.admin);                                   /* 로그아웃되지 않는다 */
    assert.equal(m.region, '전남지역단'); assert.equal(m.role, 'admin'); assert.equal(m.name, '시험관리자'); assert.equal(m.blocked, false);
    assert.ok((await w.call('login', null, { id: ADMIN, pw: PW })).token);
  });
  it('앱 화면은 관리자만 올리고, 로그인한 사람만 본인 정보와 함께 받는다', async w => {
    const html = '<!doctype html><html>시험 화면</html>\n', app = 'income-sim', put = (tk, a) => w.call('setContent', tk, Object.assign({ app, html, label: '시험.html' }, a));
    const { token } = await w.join(ID);
    await w.fails('content', token, { app }, 'none');
    for (const [op, a] of [['setContent', { app, html }], ['contentInfo', { app }]]) { await w.fails(op, null, a, 'auth'); await w.fails(op, token, a, 'forbidden'); }
    await w.fails('setContent', w.admin, { app, html: '글자' }, 'bad'); await w.fails('setContent', w.admin, { app, html: '가'.repeat(400000) + '</html>' }, 'bad');
    assert.equal(await w.call('contentInfo', w.admin, { app }), null);
    await put(w.admin); assert.equal((await w.call('contentInfo', w.admin, { app })).label, '시험.html');
    const r = await w.call('content', token, { app }, { ip: '203.0.113.7' });
    assert.equal(r.html, html); assert.equal(r.me.emp, ID); assert.ok(r.me.name); assert.deepEqual(Object.keys(r.me).sort(), ['emp', 'ip', 'name', 'org']);
    for (const tk of [null, 'x']) await w.fails('content', tk, { app }, 'auth');
    await w.call('setBlocked', w.admin, { id: ID, on: true }); await w.fails('content', token, { app }, 'auth');
  });
  const enroll = async (w, p, token) => { const { challenge } = await w.call('passkeyStart', token, { pw: PW }, AT); await w.call('passkeyAdd', token, p.add(challenge), AT); };
  const ask = async w => (await w.call('recoverStart', null, {}, AT)).challenge;
  it('지문·얼굴 인증을 등록하면 스스로 비밀번호를 다시 만든다', async w => {
    for (const alg of [-7, -257]) {
      const { token } = alg === -7 ? await w.join(ID) : await w.call('login', null, { id: ID, pw: PW }), p = phone(alg);
      await enroll(w, p, token); assert.equal((await w.call('passkeyInfo', token)).n, alg === -7 ? 1 : 2);
      for (let i = 0; i < 5; i++) await w.call('login', null, { id: ID, pw: 'wrong123' }).catch(() => {});      /* 잠겨 있어도 된다 */
      await w.call('requestReset', null, { id: ID, name: NAME });
      const r = await w.call('recover', null, p.get(await ask(w), { pw: PW }), AT);
      assert.ok(r.token); assert.equal(await w.call('me', token), null);                      /* 다른 기기는 로그아웃 */
      assert.deepEqual(await w.call('listRequests', w.admin), []);
      assert.ok((await w.call('login', null, { id: ID, pw: PW })).token);
    }
  });
  it('등록에는 지금 비밀번호가 필요하고, 기기 인증 표시가 없으면 받지 않는다', async w => {
    const { token } = await w.join(ID), p = phone();
    await w.fails('passkeyStart', token, { pw: 'wrong123' }, 'bad', AT);
    await w.fails('passkeyStart', null, { pw: PW }, 'auth', AT);
    for (const o of [{ origin: 'https://evil.example' }, { rp: 'evil.example' }, { flags: 0x41 }]) {
      const { challenge } = await w.call('passkeyStart', token, { pw: PW }, AT);
      await w.fails('passkeyAdd', token, p.add(challenge, o), 'bad', AT);
    }
    await w.fails('passkeyAdd', token, p.add('made-up'), 'ticket', AT);
    assert.equal((await w.call('passkeyInfo', token)).n, 0);
  });
  it('남의 기기, 다른 사번, 가짜 주소, 다시 보내기로는 못 바꾼다', async w => {
    const { token } = await w.join(ID), p = phone(); await enroll(w, p, token); await w.join('z00089');
    await w.fails('recover', null, phone().get(await ask(w)), 'bad', AT);
    await w.fails('recover', null, p.get(await ask(w), { id: 'z00089' }), 'bad', AT);
    for (const o of [{ origin: 'https://evil.example' }, { rp: 'evil.example' }, { flags: 0x01 }, { type: 'webauthn.create' }, { signed: 'old-challenge' }]) await w.fails('recover', null, p.get(await ask(w), o), 'bad', AT);
    await w.fails('recover', null, p.get('made-up'), 'ticket', AT);
    await w.fails('recover', null, p.get(await ask(w), { pw: 'short' }), 'bad', AT);
    const once = p.get(await ask(w)); await w.call('recover', null, once, AT); await w.fails('recover', null, once, 'ticket', AT);
    const late = p.get(await ask(w)); w.t += 11 * MIN; await w.fails('recover', null, late, 'ticket', AT);
    assert.ok((await w.call('login', null, { id: 'z00089', pw: PW })).token);
  });
  it('막거나 초기화하면 지문·얼굴 인증도 쓸 수 없다', async w => {
    const { token } = await w.join(ID), p = phone(); await enroll(w, p, token);
    await w.call('setBlocked', w.admin, { id: ID, on: true }); await w.fails('recover', null, p.get(await ask(w)), 'bad', AT);
    await w.call('setBlocked', w.admin, { id: ID, on: false }); await w.call('resetMember', w.admin, { id: ID });
    await w.fails('recover', null, p.get(await ask(w)), 'bad', AT);
    await w.join(ID); await w.fails('recover', null, p.get(await ask(w)), 'bad', AT);
  });
};
