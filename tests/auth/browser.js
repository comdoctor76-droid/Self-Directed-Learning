/* 브라우저 전체 흐름 시험. 모의 서버를 켠 뒤: node --test tests/auth/browser.js  (MODE=demo|server 로 나눠 돌릴 수 있다) */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '../..'), OTHER = path.join(__dirname, 'fixtures/other-app');
const PROJECT = 'demo-login', API = `http://127.0.0.1:5001/${PROJECT}/asia-northeast3/api`, DB = `http://127.0.0.1:8085/emulator/v1/projects/${PROJECT}/databases/(default)/documents`;
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }, ONLY = process.env.MODE;
let browser; const servers = [];
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); servers.forEach(s => { s.closeAllConnections(); s.close(); }); });

/* 운영 주소와 같은 모양으로 두 앱을 띄운다. 설정 파일만 바꿔 끼운다 */
async function site(mode, api = API, host = '127.0.0.1') {
  const s = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html');
    const f = u.startsWith('/Self-Directed-Learning/') ? path.join(ROOT, u.slice(24)) : u.startsWith('/other-app/') ? path.join(OTHER, u.slice(11)) : '';
    if (!f || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
    let b = fs.readFileSync(f); if (u.endsWith('/auth-config.js')) b = String(b).replace(/^  mode: '[a-z]+'/m, `  mode: '${mode}'`).replace(/^  api: '[^']*'/m, `  api: '${api}'`);
    r.writeHead(200, { 'Content-Type': (TYPE[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' }).end(b);
  });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok)); servers.push(s);
  return `http://${host}:${s.address().port}`;
}
async function open(base) {
  const c = await browser.newContext(), p = await c.newPage(); p.errors = [];
  await c.route(u => !['127.0.0.1', 'localhost'].includes(u.hostname), r => r.abort());
  p.on('pageerror', e => p.errors.push(e.message)); p.on('dialog', d => d.accept()); p.setDefaultTimeout(8000);
  p.base = base; p.auth = base + '/Self-Directed-Learning/auth/'; return p;
}
const h1 = (p, t) => p.locator('h1', { hasText: t }).waitFor();
async function first(p, id, name, pw, learn) {
  await p.click('#f1'); await signup(p, id, name, pw, learn);
}
async function signup(p, id, name, pw, learn) {
  await h1(p, '본인 확인'); await p.fill('#id', id); await p.fill('#nm', name); await p.fill('#fc', CODE); await p.click('button[type=submit]');
  await finish(p, pw, learn);
}
async function finish(p, pw, learn) {
  await h1(p, '개인정보 수집'); for (const k of ['base', 'abroad', 'learn']) await p.check(`[data-k=${k}]`); await p.click('button[type=submit]');
  await h1(p, '비밀번호 만들기'); await p.fill('#p1', pw); await p.fill('#p2', pw); await p.click('button[type=submit]');
  await h1(p, '시작하기 전에'); if (!p.stay) await p.click('#ok');
}
async function login(p, id, pw) { await h1(p, '로그인'); await p.fill('#id', id); await p.fill('#pw', pw); await p.click('button[type=submit]'); }
const HEAD = ['지역단', '지원교육팀', '지점', '팀코드', '차월', '사번', '성명'].join('\t');
const line = (id, name) => ['시험1지역단', '빛고을교육팀', '무등지점', 'T111', '3', id, name].join('\t');
const CODE = 'welcome2027';
async function serverReady(p) {
  await fetch(DB, { method: 'DELETE' });
  await p.goto(p.auth + 'login.html?setup=1'); await h1(p, '관리자 만들기');
  await p.fill('#code', 'local-setup-code'); await p.fill('#id', 'z99999'); await p.fill('#nm', '시험관리자'); await p.click('button[type=submit]');
  await finish(p, 'admin2027', false); await h1(p, '관리자');
  await p.click('[data-t=m]'); await p.click('#fcb'); await p.fill('#nc', CODE); await p.click('#dlg button[type=submit]'); await p.locator('#toast', { hasText: '저장했습니다' }).waitFor();
  await p.click('[data-t=m]'); await p.click('#imp'); await p.fill('#xt', [HEAD, line('z00079', '시험플래너07'), line('z00089', '시험플래너08')].join('\n'));
  await p.click('#go'); await p.locator('#mc', { hasText: '명단 2명' }).waitFor();
}

if (ONLY !== 'server') {
  test('체험 모드 전체 흐름', async () => {
    const p = await open(await site('demo'));
    await p.goto(p.auth + 'test.html'); await first(p, 'z00079', '시험플래너07', 'study2027', true);
    await h1(p, '시험용 학습 페이지'); await p.click('text=본인부담상한제');
    await p.goto(p.auth + 'login.html?why=expired'); await p.click('#d1'); await h1(p, '관리자');
    await p.locator('#kpi dd').first().waitFor();
    assert.match(await p.textContent('#card'), /본인부담상한제/);
    await p.selectOption('#app', 'demo-app'); assert.match(await p.textContent('#scope'), /시험용 다른 앱/);
    /* 내 정보에서는 화면 위 단추로 보던 앱에 돌아간다. 주소에 back 이 없어도 직전 화면으로 간다 */
    const top = async () => { await h1(p, '내 정보'); const b = p.locator('#top'); assert.ok((await b.boundingBox()).y < 300); await b.click(); await h1(p, '시험용 학습 페이지'); };
    await p.goto(p.auth + 'test.html'); await p.click('text=내 정보'); await top();
    await p.evaluate(() => { location.href = 'profile.html'; }); await top();
    /* 관리자 화면을 거쳐 와도 소득계산기로 갈 수 있다 */
    await p.goto(p.auth + 'login.html?why=expired'); await p.click('#d1'); await h1(p, '관리자');
    for (const sel of ['header .me', '#apps-go']) { const a = p.locator(sel + ' a', { hasText: '소득계산기' }); assert.match(await a.getAttribute('href'), /\.\.\/income\.html$/); if (sel === 'header .me') await p.click('text=내 정보'); }
    assert.deepEqual(p.errors, []);
  });
  test('주소 없이 로그인한 사람은 소득계산기로 간다', async () => {
    const p = await open(await site('demo'));
    await p.goto(p.auth + 'login.html'); await first(p, 'z00079', '시험플래너07', 'study2027', true);
    await p.waitForURL(x => !x.pathname.endsWith('login.html')); assert.match(p.url(), /\/Self-Directed-Learning\/income\.html$/);
  });
  test('서버 끊김: 로그인 화면은 알리고, 이미 로그인한 사람은 계속 쓴다', async () => {
    const p = await open(await site('server', 'http://127.0.0.1:9/api'));
    await p.goto(p.auth + 'login.html'); await login(p, 'z00079', 'study2027');
    await p.locator('.msg.show', { hasText: '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.' }).waitFor();
    await p.evaluate(() => localStorage.setItem('sdl_auth_session', JSON.stringify({ emp: 'z00079', name: '시험', role: 'member', learn: true, consent: true, token: 't', exp: Date.now() + 3600000 })));
    await p.goto(p.auth + 'test.html'); await p.waitForTimeout(800); await h1(p, '시험용 학습 페이지');
    assert.ok(await p.isVisible('h1')); assert.deepEqual(p.errors, []);
  });
}
if (ONLY !== 'demo') {
  test('소득계산기: 링크로 열면 로그인하고, 서버가 보낸 화면이 본인 정보로 열린다', async () => {
    const base = await site('server'), a = await open(base), u = await open(base), link = base + '/Self-Directed-Learning/income.html';
    const file = v => ({ name: 'income.html', mimeType: 'text/html', buffer: Buffer.from('<!doctype html><html><body><h1>' + v + '</h1><p id="me"></p><script>var W=window.ME||{emp:"예시"};document.getElementById("me").textContent=[W.emp,W.name,W.org,W.ip].join("|")</' + 'script></body></html>') });
    const up = async v => { await a.click('[data-t=m]'); await a.click('#sim'); await a.locator('dialog[open] #sf').waitFor(); await a.setInputFiles('#sf', file(v)); await a.click('#sg'); await a.locator('#toast', { hasText: '바꿨습니다' }).waitFor(); };
    await serverReady(a);
    await u.setExtraHTTPHeaders({ 'x-forwarded-for': '10.0.0.1, 203.0.113.7' });   /* 운영에서는 Google 이 맨 끝에 실제 주소를 붙인다 */
    await u.goto(link); await h1(u, '로그인'); assert.equal(await u.textContent('#kick'), '하이플래너 소득계산기');
    await first(u, 'z00079', '시험플래너07', 'study2027', false); await h1(u, '열지 못했습니다');
    await a.click('[data-t=m]'); await a.click('#sim'); await a.setInputFiles('#sf', { name: 'x.html', mimeType: 'text/html', buffer: Buffer.from('<html></html>') }); await a.locator('#sv', { hasText: '소득계산기 파일이 아닙니다' }).waitFor(); await a.click('[data-close]');
    await up('시험판 1'); await u.click('#r'); await h1(u, '시험판 1');
    assert.match(await u.textContent('#me'), /^z00079\|시험플래너07\|시험1지역단 무등지점\|203\.0\.113\.7$/);
    await up('시험판 2'); await u.reload(); await h1(u, '시험판 2');
    await a.reload(); await a.locator('#kpi dd').first().waitFor(); await a.selectOption('#app', 'income-sim'); assert.equal((await a.locator('#kpi dd').allTextContents())[0], '1명');
    await u.click('.auth-pill summary'); await u.click('.auth-pill button'); await h1(u, '로그인');
    await login(u, 'z00079', 'study2027'); await h1(u, '시험판 2');
    await a.click('[data-t=m]'); await a.click('[data-e=z00079]'); await a.click('#bk'); await a.locator('#toast', { hasText: '막았습니다' }).waitFor(); await u.reload(); await h1(u, '로그인');
    for (const x of [a, u]) assert.deepEqual(x.errors, []);
  });
  test('서버 모드: 관리자, 여러 앱, 차단과 초기화', async () => {
    const base = await site('server'), a = await open(base), u = await open(base), v = await open(base);
    await serverReady(a);

    /* 하위 폴더와 #카드 주소로 돌아온다 */
    await u.goto(base + '/other-app/sub/page.html?x=1#card-3'); await h1(u, '로그인');
    assert.equal(await u.textContent('#kick'), '시험용 다른 앱');
    await first(u, 'z00079', '시험플래너07', 'study2027', true);
    await h1(u, '하위 폴더 화면'); assert.equal(u.url(), base + '/other-app/sub/page.html?x=1#card-3');
    await u.click('#b');
    assert.deepEqual(await u.evaluate(() => AUTH_GUARD.user()), { emp: 'z00079', name: '시험플래너07', role: 'member' });

    /* 한 앱에서 로그인하면 다른 앱도 열린다. 앱마다 하루 첫 방문을 하나씩 남긴다 */
    await u.goto(u.auth + 'test.html'); await h1(u, '시험용 학습 페이지'); await u.click('text=본인부담상한제');
    await u.reload(); await u.goto(base + '/other-app/'); await h1(u, '시험용 다른 앱'); await u.waitForTimeout(3500);
    await a.reload(); await a.locator('#kpi dd').first().waitFor();
    const kpi = async () => (await a.locator('#kpi dd').allTextContents()).slice(0, 3);
    assert.deepEqual(await kpi(), ['1명', '2회', '2회']);
    await a.selectOption('#app', 'demo-app'); assert.deepEqual(await kpi(), ['1명', '1회', '1회']); assert.match(await a.textContent('#card'), /다른 앱 카드/);
    await a.selectOption('#app', ''); assert.match(await a.textContent('#apps'), /스스로 학습하기[\s\S]*시험용 다른 앱|시험용 다른 앱[\s\S]*스스로 학습하기/);

    /* 내 정보: 비밀번호 바꾸기 */
    await u.goto(u.auth + 'profile.html'); await u.locator('#who', { hasText: 'z00079' }).waitFor();
    await u.fill('#p0', 'study2027'); await u.fill('#p1', 'newer2027'); await u.fill('#p2', 'newer2027'); await u.click('#f button'); await u.locator('#m2.ok').waitFor();

    /* 한 앱에서 로그아웃하면 다른 앱도 다시 로그인 */
    await v.goto(base + '/other-app/'); await login(v, 'z00079', 'newer2027'); await h1(v, '시험용 다른 앱');
    await v.click('.auth-pill summary'); await v.click('.auth-pill button'); await h1(v, '로그인');
    await v.goto(v.auth + 'test.html'); await login(v, 'z00079', 'newer2027'); await h1(v, '시험용 학습 페이지');

    /* 차단하면 모든 기기와 앱에서 막힌다 */
    const manage = async (sel, txt) => { await a.click('[data-t=m]'); await a.click('[data-e=z00079]'); await a.click(sel); await a.locator('#toast', { hasText: txt }).waitFor(); };
    await manage('#bk', '막았습니다');
    await u.goto(base + '/other-app/'); await h1(u, '로그인'); await v.reload(); await h1(v, '로그인');
    await manage('#bk', '허용했습니다'); await manage('#rs', '초기화했습니다');
    await login(v, 'z00079', 'newer2027'); await v.locator('.msg.show', { hasText: '맞지 않습니다' }).waitFor();
    await first(v, 'z00079', '시험플래너07', 'again2027', false); await h1(v, '시험용 학습 페이지');

    /* 다른 탭에서 로그아웃하거나 사람이 바뀌면, 늦게 온 응답이 덮어쓰지 않는다 */
    await v.goto(v.auth + 'privacy.html');
    const late = next => v.evaluate(async n => { const p = AUTH.refresh(); n ? localStorage.setItem('sdl_auth_session', n) : localStorage.removeItem('sdl_auth_session'); await p; return localStorage.getItem('sdl_auth_session'); }, next);
    const keep = await v.evaluate(() => localStorage.getItem('sdl_auth_session')), other = JSON.stringify(Object.assign(JSON.parse(keep), { emp: 'z00089', name: '다른 사람', token: 'other' }));
    assert.equal(await late(''), null); await v.evaluate(k => localStorage.setItem('sdl_auth_session', k), keep); assert.equal(await late(other), other);

    /* 명단에서 읽지 못한 줄이 있으면 로그인 막기를 고를 수 없다 */
    await a.click('[data-t=m]'); await a.click('#imp'); await a.fill('#xt', [HEAD, line('z00079', '시험플래너07')].join('\n')); assert.equal(await a.locator('#mb').count(), 1);
    await a.fill('#xt', [HEAD, line('z00079', '시험플래너07'), line('??', '모름')].join('\n')); assert.equal(await a.locator('#mb').count(), 0); await a.click('[data-close]');

    /* 초기화 요청 */
    await u.goto(u.auth + 'login.html'); await u.click('#f2'); await u.fill('#id', 'z00089'); await u.fill('#nm', '시험플래너08'); await u.click('button[type=submit]'); await u.locator('.msg.info').waitFor();
    await a.reload(); await a.click('[data-t=r]'); await a.locator('#rt', { hasText: '일치' }).waitFor();
    await a.click('[data-t=m]'); await a.click('[data-e=z00079]'); await a.click('#er'); await a.locator('#mc', { hasText: '명단 1명' }).waitFor();
    for (const x of [a, u, v]) assert.deepEqual(x.errors, []);
  });
  test('서버 모드: 지문·얼굴 인증으로 비밀번호를 다시 만든다 (가상 인증기)', async () => {
    const base = await site('server', API, 'localhost'), a = await open(base), u = await open(base);
    await serverReady(a);
    const cdp = await u.context().newCDPSession(u); await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    await u.goto(u.auth + 'login.html'); u.stay = true; await first(u, 'z00079', '시험플래너07', 'study2027', true);   /* 안내 화면에서 등록한다 */
    await u.click('#pk'); await u.locator('.msg.ok', { hasText: '등록했습니다' }).waitFor(); await u.click('#ok'); await u.waitForURL(x => !x.pathname.endsWith('login.html'));
    await u.goto(u.auth + 'profile.html'); await u.locator('#pkn', { hasText: '등록한 기기 1개' }).waitFor(); await u.click('#out'); await h1(u, '로그인');
    await u.click('#f2'); await u.click('#pk'); await h1(u, '새 비밀번호 만들기'); assert.match(await u.textContent('#sub'), /z00079/);
    await u.fill('#p1', 'forgot2027'); await u.fill('#p2', 'forgot2027'); await u.click('button[type=submit]'); await u.waitForURL(x => !x.pathname.endsWith('login.html'));
    await u.goto(u.auth + 'profile.html'); await u.click('#out'); await login(u, 'z00079', 'forgot2027'); await u.waitForURL(x => !x.pathname.endsWith('login.html'));
    for (const x of [a, u]) assert.deepEqual(x.errors, []);
  });
}
