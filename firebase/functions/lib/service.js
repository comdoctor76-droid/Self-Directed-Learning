/* ═══════════════════════════════════════════════════════════════
   service.js — 로그인·관리자 규칙 (저장소, 시각, 비밀키를 밖에서 받는다)
   · 비밀번호는 scrypt, 첫 접속 코드는 서버 비밀키 HMAC 으로만 저장한다. 휴대폰 번호는 받지 않는다.
   · 로그인 표와 확인 표는 원래 값을 저장하지 않고 SHA-256 값만 둔다.
   · members.sv 를 올리면 그 사람의 모든 기기가 로그아웃된다.
   · 트랜잭션 안에서는 읽기를 모두 마친 뒤에 쓴다(Firestore 규칙).
   ═══════════════════════════════════════════════════════════════ */
'use strict';
const crypto = require('node:crypto');
const passkey = require('./passkey.js');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const LOCK_N = 5, LOCK_MS = 15 * MIN, FIRST_MAX = 15, IP_SHARDS = 10, IP_EACH = 10, SESSION_MS = 24 * HOUR, TICKET_MS = 10 * MIN, KEYS_MAX = 3;
const ACTS_MAX = 500, VISITS_MAX = 100, EVENTS_MAX = 100;
const ORG = ['region', 'team', 'branch', 'team_code', 'month', 'name'];
const SHOW = ['emp_id'].concat(ORG, ['role', 'active', 'blocked', 'learn', 'consent_at', 'consent_ver']);
const CONTENT_MAX = 900 * 1024;      /* Firestore 문서 하나의 한도(1MiB)보다 조금 작게 */
const DEVICES = ['태블릿', '아이폰', '안드로이드', 'Windows PC', 'Mac'], KINDS = ['page', 'card', 'image'];
const MSG = {
  first: '입력한 정보가 맞지 않습니다. 사번, 성명, 첫 접속 코드를 확인해 주세요.',
  pw: '사번 또는 비밀번호가 맞지 않습니다. 처음이시면 아래 ‘처음 로그인’을 눌러 주세요.',
  ticket: '확인한 지 10분이 지났습니다. 처음부터 다시 해 주세요.',
  auth: '로그인 시간이 지났습니다. 다시 로그인해 주세요.',
  none: '등록되지 않은 사번입니다.', bad: '입력한 내용을 확인해 주세요.'
};

function err(code, msg) { const e = new Error(msg); e.userMsg = msg; e.code = code; return e; }
function text(x, max) { return typeof x === 'string' || typeof x === 'number' ? String(x).trim().slice(0, max) : ''; }
function normId(x) { const id = text(x, 20).toLowerCase(); if (!/^[0-9a-z]{6}$/.test(id)) throw err('bad', '사번은 영문·숫자 6자리입니다.'); return id; }
function need2(x, max, msg) { const v = text(x, max); if (!v) throw err('bad', msg); return v; }
const bare = x => String(x || '').replace(/\s+/g, '').toLowerCase();   /* 성명 비교: 띄어쓰기와 대소문자는 보지 않는다 */
function checkPw(pw, id) {      /* 화면의 auth-core.js pwRule 과 같은 기준 */
  if (typeof pw !== 'string' || pw.length < 8) throw err('bad', '비밀번호를 8자 이상으로 만들어 주세요.');
  if (pw.length > 200) throw err('bad', '비밀번호가 너무 깁니다.');
  if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) throw err('bad', '비밀번호에 영문과 숫자를 함께 넣어 주세요.');
  if (id && pw.toLowerCase().includes(id)) throw err('bad', '비밀번호에 사번을 넣을 수 없습니다.');
}
function sha(x) { return crypto.createHash('sha256').update(String(x)).digest('hex'); }
function same(a, b) { return crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b))); }
function kstDay(ms) { return new Date(ms + 9 * HOUR).toISOString().slice(0, 10); }
function isDay(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d); }
function appOf(x) { return typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x) ? x : 'self-learning'; }
function pub(m) { const o = {}; SHOW.forEach(k => { o[k] = m[k] === undefined ? null : m[k]; }); return o; }
async function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, pw: (await scrypt(pw, salt, 32)).toString('hex') }; }
async function pwOk(pw, c) {    /* 계정이 없어도 같은 계산을 해서 걸리는 시간으로 구별하지 못하게 한다 */
  const has = !!(c && c.pw), h = (await scrypt(String(pw).slice(0, 200), has ? c.salt : 'none', 32)).toString('hex');
  return same(h, has ? c.pw : '') && has;
}

/* 한 사람의 하루 기록이 문서 하나다. fn 이 false 를 돌려주면 저장하지 않는다 */
async function editDay(store, id, day, fn) {
  await store.tx(async t => {
    const m = await t.get('members', id), k = day + '_' + id;
    const d = await t.get('days', k) || { day, emp_id: id, visits: [], acts: [] };
    if (m && fn(d, m) !== false) await t.set('days', k, d);
  });
}
/* 학습 기록과 접속 지역을 지운다. 끝나야 wipe 표시를 내리므로, 중간에 멈추면 매일 정리가 마저 지운다 */
async function wipeLearning(store, id) {
  const days = await store.list('days', { field: 'emp_id', from: id, to: id });
  for (let i = 0; i < days.length; i += 20) await Promise.all(days.slice(i, i + 20).map(x => editDay(store, id, x.day, d => { d.acts = []; d.visits.forEach(v => { v.sd = ''; v.sgg = ''; }); })));
  await store.tx(async t => { const m = await t.get('members', id); if (m && m.wipe) { m.wipe = false; await t.set('members', id, m); } });
}

function createService({ store, now, last4Key, setupCode, locate }) {
  const iso = () => new Date(now()).toISOString();
  const hashCode = code => crypto.createHmac('sha256', last4Key).update('first:' + code).digest('hex');   /* 비밀키 이름은 LAST4_KEY 그대로 쓴다 */

  /* ── 잠금: 확인하기 전에 횟수를 먼저 올려, 동시에 보내도 5번을 넘지 못하게 한다 ── */
  const lockedMsg = until => err('locked', '여러 번 틀려 잠겼습니다. ' + Math.ceil((until - now()) / MIN) + '분 뒤 다시 시도해 주세요.');
  const lockedForever = () => err('locked', '여러 번 틀려 잠겼습니다. ‘비밀번호를 잊었어요’에서 관리자에게 초기화를 요청해 주세요.');
  /* 한 곳(IP)에서 한 시간에 100번. 교육장에서 한꺼번에 로그인해도 밀리지 않게 10칸에 나누어 센다 */
  async function takeIp(ip) {
    const base = 'i:' + sha(ip).slice(0, 32) + ':', from = crypto.randomInt(IP_SHARDS); let until = Infinity;
    for (let i = 0; i < IP_SHARDS; i++) {
      const k = base + (from + i) % IP_SHARDS;
      const full = await store.tx(async t => {
        const x = await t.get('fails', k), live = x && x.until > now();
        if (live && x.n >= IP_EACH) return x.until;
        await t.set('fails', k, { n: live ? x.n + 1 : 1, until: live ? x.until : now() + HOUR, at: now() }); return 0;
      });
      if (!full) return k; until = Math.min(until, full);
    }
    throw lockedMsg(until);
  }
  const giveBack = k => store.tx(async t => { const x = await t.get('fails', k); if (x && x.n > 0) { x.n--; await t.set('fails', k, x); } });
  async function attempt(kind, id, ip, badMsg, check) {
    const key = kind + ':' + id, spot = ip ? await takeIp(ip) : null;
    const f = await store.tx(async t => {
      let x = await t.get('fails', key) || { n: 0, total: 0, until: 0 };
      if (kind === 'f' && x.total >= FIRST_MAX) throw lockedForever();
      if (x.until > now()) throw lockedMsg(x.until);
      if (x.until) x.n = 0;
      x = { n: x.n + 1, total: x.total + 1, at: now(), until: 0 };
      if (x.n >= LOCK_N) x.until = now() + LOCK_MS;
      await t.set('fails', key, x); return x;
    });
    const r = await check();
    if (r) { await store.del('fails', key); if (spot) await giveBack(spot); return r; }
    if (kind === 'f' && f.total >= FIRST_MAX) throw lockedForever();
    if (f.until) throw lockedMsg(f.until);
    throw err('bad', badMsg);
  }

  /* ── 로그인 표 ── */
  async function issue(m) {
    const token = crypto.randomBytes(32).toString('base64url'), exp = now() + SESSION_MS;
    await store.set('sessions', sha(token), { emp: m.emp_id, sv: m.sv || 0, exp });
    return { token, exp, member: pub(m) };
  }
  async function who(token) {
    if (typeof token !== 'string' || !token) return null;
    const s = await store.get('sessions', sha(token)); if (!s || s.exp <= now()) return null;
    const m = await store.get('members', s.emp);
    return m && m.active && !m.blocked && (m.sv || 0) === s.sv ? m : null;
  }
  async function ticketFor(m) {
    const ticket = crypto.randomBytes(32).toString('base64url');
    await store.set('tickets', sha(ticket), { emp: m.emp_id, sv: m.sv || 0, exp: now() + TICKET_MS });
    return { ticket, name: m.name };
  }
  /* 지문·얼굴 인증에 한 번만 쓰는 문제 */
  async function challenge(extra) {
    const c = crypto.randomBytes(32).toString('base64url');
    await store.set('challenges', sha(c), Object.assign({ exp: now() + TICKET_MS }, extra)); return c;
  }
  async function pending(a, ctx) {
    const k = sha(text(a.challenge, 100)), x = await store.get('challenges', k);
    if (!x || x.exp <= now() || !ctx.origin) throw err('ticket', MSG.ticket);
    return [k, x];
  }
  async function need(token) { const m = await who(token); if (!m) throw err('auth', MSG.auth); return m; }
  async function admin(token) { const m = await need(token); if (m.role !== 'admin') throw err('forbidden', '관리자만 할 수 있습니다.'); return m; }
  /* 명단에 있는 사람 한 명을 고친다. fn 은 바꿀 값만 돌려준다 */
  async function change(id, fn) {
    return store.tx(async t => {
      const m = await t.get('members', id); if (!m) throw err('bad', MSG.none);
      const n = Object.assign(m, fn(m)); await t.set('members', id, n); return n;
    });
  }

  /* ── 방문과 학습 기록 ── */
  async function addVisit(id, a, ctx) {
    const place = locate(ctx.ip) || {};
    await editDay(store, id, kstDay(now()), (d, m) => {
      if (d.visits.length >= VISITS_MAX) return false;
      d.visits.push({ at: iso(), device: DEVICES.includes(a.device) ? a.device : '기타', ip: text(ctx.ip, 45), sd: m.learn ? place.sd || '' : '', sgg: m.learn ? place.sgg || '' : '', app: appOf(a.app) });
    });
  }
  /* 기록 때문에 로그인이 막히지 않게 한다 */
  const tryVisit = (id, a, ctx) => addVisit(id, a, ctx).catch(e => console.error('방문 기록 실패', e.code || ''));
  async function applyConsent(id, learn, ver) {
    const m = await change(id, () => Object.assign({ learn: !!learn, wipe: !learn }, ver ? { consent_ver: ver, consent_at: iso() } : {}));
    if (!learn) await wipeLearning(store, id);
    return pub(m);
  }
  function version(a) { const v = text(a.ver, 40); if (!v) throw err('bad', '필수 항목에 동의해야 로그인할 수 있습니다.'); return v; }

  const ops = {
    async verifyFirst(token, a, ctx) {
      const id = normId(a.id), name = need2(a.name, 40, '성명을 입력해 주세요.'), code = need2(a.code, 40, '첫 접속 코드를 입력해 주세요.');
      const m = await attempt('f', id, ctx.ip, MSG.first, async () => {
        const [x, set] = await Promise.all([store.get('members', id), store.get('meta', 'firstcode')]);
        /* 관리자 계정은 첫 접속 코드로 열 수 없다 */
        return set && same(hashCode(code), set.hash) && x && x.role !== 'admin' && bare(x.name) === bare(name) && !x.blocked && !x.active ? x : null;
      });
      return ticketFor(m);
    },
    async activate(token, a, ctx) {
      const ver = version(a), k = sha(text(a.ticket, 100)), t0 = await store.get('tickets', k);
      if (!t0 || t0.exp <= now()) throw err('ticket', MSG.ticket);
      checkPw(a.pw, t0.emp);
      const h = await hashPw(a.pw);
      const m = await store.tx(async t => {
        const tk = await t.get('tickets', k), x = tk && await t.get('members', tk.emp), c = tk && await t.get('creds', tk.emp);
        if (!tk || !x || x.active || x.blocked || (x.sv || 0) !== tk.sv) throw err('ticket', MSG.ticket);
        Object.assign(x, { active: true, learn: !!a.learn, wipe: !a.learn, consent_at: iso(), consent_ver: ver });
        await t.set('members', tk.emp, x); await t.set('creds', tk.emp, Object.assign(c || {}, h)); await t.del('tickets', k);
        return x;
      });
      if (!a.learn) await wipeLearning(store, m.emp_id).catch(e => console.error('학습 기록 지우기는 매일 정리에서 마저 한다', e.code || ''));
      await tryVisit(m.emp_id, a, ctx);
      return issue(m);
    },
    async login(token, a, ctx) {
      const id = normId(a.id);
      const m = await attempt('p', id, ctx.ip, MSG.pw, async () => {
        const [x, c] = await Promise.all([store.get('members', id), store.get('creds', id)]);
        return await pwOk(a.pw, c) && x && x.active && !x.blocked ? x : null;
      });
      await tryVisit(id, a, ctx);
      return issue(m);
    },
    async logout(token) { if (typeof token === 'string' && token) await store.del('sessions', sha(token)); return null; },
    async me(token) { const m = await who(token); return m && pub(m); },
    async consent(token, a) { const m = await need(token); return applyConsent(m.emp_id, a.learn, version(a)); },
    async setLearn(token, a) { const m = await need(token); return applyConsent(m.emp_id, a.on); },
    async changePassword(token, a, ctx) {
      const id = (await need(token)).emp_id; checkPw(a.pw, id);
      await attempt('p', id, ctx.ip, '지금 비밀번호가 맞지 않습니다.', async () => pwOk(a.cur, await store.get('creds', id)));
      const h = await hashPw(a.pw), k = sha(token);
      await store.tx(async t => {
        const m = await t.get('members', id), c = await t.get('creds', id), s = await t.get('sessions', k);
        if (!m || !s || !m.active || s.sv !== (m.sv || 0)) throw err('auth', MSG.auth);
        m.sv = s.sv = (m.sv || 0) + 1;
        await t.set('members', id, m); await t.set('creds', id, Object.assign(c, h)); await t.set('sessions', k, s);
      });
      return null;
    },
    /* 등록 여부를 알려 주지 않도록 결과는 항상 같다 */
    async requestReset(token, a) {
      const id = normId(a.id), name = text(a.name, 40); if (!name) throw err('bad', '성명을 입력해 주세요.');
      if (await store.get('members', id)) await store.tx(async t => { if (!await t.get('requests', id)) await t.set('requests', id, { emp_id: id, name, at: iso() }); });
      return null;
    },
    /* 공개 저장소에 둘 수 없는 앱 화면. 로그인한 사람에게만 본인 정보와 함께 보낸다 */
    async content(token, a, ctx) {
      const m = await need(token), x = await store.get('content', appOf(a.app));
      if (!x) throw err('none', '아직 준비되지 않은 앱입니다. 담당자에게 문의해 주세요.');
      return { html: x.html, me: { emp: m.emp_id, name: m.name, org: [m.region, m.branch].filter(Boolean).join(' '), ip: text(ctx.ip, 45) } };
    },
    async visit(token, a, ctx) { const m = await need(token); await addVisit(m.emp_id, a, ctx); return null; },
    async log(token, a) {
      const id = (await need(token)).emp_id, by = {};
      (Array.isArray(a.events) ? a.events.slice(0, EVENTS_MAX) : []).forEach(e => {
        const at = e && Date.parse(e.at);
        if (!e || !KINDS.includes(e.kind) || !(at > now() - DAY && at < now() + 5 * MIN)) return;
        const d = kstDay(at); (by[d] = by[d] || []).push({ at: new Date(at).toISOString(), app: appOf(e.app), kind: e.kind, page: text(e.page, 100), title: text(e.title, 200) });
      });
      for (const d of Object.keys(by)) await editDay(store, id, d, (x, m) => { if (!m.learn) return false; x.acts = x.acts.concat(by[d]).slice(0, ACTS_MAX); });
      return null;
    },

    /* ── 지문·얼굴 인증(패스키) ── */
    async passkeyInfo(token) { const m = await need(token); return { n: (((await store.get('creds', m.emp_id)) || {}).keys || []).length }; },
    /* 로그인한 채 둔 화면에서 남이 자기 지문을 등록하지 못하게, 비밀번호를 다시 받는다 */
    async passkeyStart(token, a, ctx) {
      const m = await need(token);
      await attempt('p', m.emp_id, ctx.ip, '지금 비밀번호가 맞지 않습니다.', async () => pwOk(a.pw, await store.get('creds', m.emp_id)));
      return { challenge: await challenge({ emp: m.emp_id, sv: m.sv || 0 }), emp: m.emp_id, name: m.name };
    },
    async passkeyAdd(token, a, ctx) {
      const m = await need(token), [k, x] = await pending(a, ctx);
      if (x.emp !== m.emp_id || x.sv !== (m.sv || 0)) throw err('ticket', MSG.ticket);
      const key = passkey.register(a, ctx.origin); if (!key) throw err('bad', '지문·얼굴 인증을 등록하지 못했습니다. 다시 해 주세요.');
      await store.tx(async t => {
        const c = await t.get('creds', m.emp_id); if (!c || !await t.get('challenges', k)) throw err('ticket', MSG.ticket);
        c.keys = (c.keys || []).filter(o => o.id !== key.id).concat(Object.assign(key, { alg: a.alg, at: iso() })).slice(-KEYS_MAX);
        await t.set('creds', m.emp_id, c); await t.del('challenges', k);
      });
      return null;
    },
    /* 사번을 묻지 않는다: 휴대폰이 어느 계정인지 알려 주므로 누가 등록했는지 새지 않는다 */
    async recoverStart(token, a, ctx) {
      const spot = ctx.ip ? await takeIp(ctx.ip) : null;
      return { challenge: await challenge({ spot }) };
    },
    async recover(token, a, ctx) {
      const [k, x] = await pending(a, ctx), id = normId(a.id), no = () => err('bad', '이 지문·얼굴 인증으로는 바꿀 수 없습니다. 관리자에게 초기화를 요청해 주세요.');
      const c0 = await store.get('creds', id), saved = c0 && (c0.keys || []).find(o => o.id === a.credId);
      if (!passkey.verify(a, saved, ctx.origin)) throw no();
      checkPw(a.pw, id);
      const h = await hashPw(a.pw);
      const m = await store.tx(async t => {
        const u = await t.get('members', id), c = await t.get('creds', id);
        if (!await t.get('challenges', k)) throw err('ticket', MSG.ticket);
        if (!u || !u.active || u.blocked || !c || !(c.keys || []).some(o => o.id === a.credId)) throw no();
        u.sv = (u.sv || 0) + 1;
        await t.set('members', id, u); await t.set('creds', id, Object.assign(c, h)); await t.del('challenges', k);
        await t.del('fails', 'p:' + id); await t.del('fails', 'f:' + id); await t.del('requests', id);
        return u;
      });
      if (x.spot) await giveBack(x.spot);
      await tryVisit(id, a, ctx);
      return issue(m);
    },
    /* ── 관리자 ── */
    async data(token, a) {
      await admin(token);
      if (a.members) return { members: (await store.list('members')).map(pub) };     /* 명단만 다시 읽기 */
      if (!isDay(a.from) || !isDay(a.to)) throw err('bad', '기간을 확인해 주세요.');
      const [members, days] = await Promise.all([store.list('members'), store.list('days', { field: 'day', from: a.from, to: a.to })]);
      const flat = k => [].concat(...days.map(d => d[k].map(x => Object.assign({ emp_id: d.emp_id }, x))));
      return { members: members.map(pub), visits: flat('visits'), activity: flat('acts') };
    },
    async listRequests(token) { await admin(token); return (await store.list('requests')).map(({ emp_id, name, at }) => ({ emp_id, name, at })); },
    async dropRequest(token, a) { await admin(token); await store.del('requests', normId(a.id)); return null; },
    async importRoster(token, a) {
      await admin(token);
      if (!Array.isArray(a.rows) || (a.block !== undefined && !Array.isArray(a.block))) throw err('bad', MSG.bad);
      const rows = a.rows.map((r, i) => {
        try {
          const o = { emp_id: normId(r.emp_id) }; ORG.forEach(k => { if (r[k] !== undefined) o[k] = text(r[k], 60); });   /* 파일에 없는 항목은 그대로 둔다 */
          if (!o.name) throw err('bad', '성명이 비어 있습니다.');
          return o;
        } catch (e) { throw err('bad', '명단 ' + (i + 1) + '번째: ' + (e.userMsg || MSG.bad)); }
      });
      const block = (a.block || []).map(normId), cur = {}, ops = [];
      (await store.list('members')).forEach(m => { cur[m.emp_id] = m; });
      rows.forEach(({ emp_id: id, ...org }) => {
        const m = cur[id];
        if (m && m.role === 'admin') { const { name, ...own } = org; ops.push({ col: 'members', id, merge: true, obj: own }); return; }   /* 관리자는 소속만 */
        const base = m ? {} : { emp_id: id, region: '', team: '', branch: '', team_code: '', month: '', role: 'member', active: false, learn: false, consent_at: null, consent_ver: '', sv: 0 };
        ops.push({ col: 'members', id, merge: true, obj: Object.assign(base, org, { blocked: false, blocked_at: null }) });
      });
      block.forEach(id => { const m = cur[id]; if (m && m.role !== 'admin' && !m.blocked) ops.push({ col: 'members', id, merge: true, obj: { blocked: true, blocked_at: iso(), sv: (m.sv || 0) + 1 } }); });
      await store.bulk(ops); return null;
    },
    async updateMember(token, a) {
      await admin(token);
      const id = normId(a.id), p = a.patch || {}, org = {};
      ORG.forEach(k => { if (p[k] !== undefined) org[k] = text(p[k], 60); });
      if (org.name === '') throw err('bad', '성명을 입력해 주세요.');
      await change(id, () => org);
      return null;
    },
    async setBlocked(token, a) {
      await admin(token);
      await change(normId(a.id), m => {
        if (m.role === 'admin') throw err('bad', '관리자 계정은 막을 수 없습니다.');
        return a.on ? { blocked: true, blocked_at: m.blocked ? m.blocked_at : iso(), sv: (m.sv || 0) + 1 } : { blocked: false, blocked_at: null };
      });
      return null;
    },
    async resetMember(token, a) {
      await admin(token); const id = normId(a.id);
      await store.tx(async t => {
        const m = await t.get('members', id);
        if (!m) throw err('bad', MSG.none);
        if (m.role === 'admin') throw err('bad', '관리자 비밀번호는 ‘내 정보’에서 바꿔 주세요.');
        await t.set('members', id, Object.assign(m, { active: false, sv: (m.sv || 0) + 1 }));
        await t.del('creds', id);
        await t.del('fails', 'p:' + id); await t.del('fails', 'f:' + id); await t.del('requests', id);
      });
      return null;
    },
    /* 본인이 삭제를 요청했을 때: 계정과 모든 기록을 바로 지운다. 중간에 멈추면 다시 부르면 된다 */
    async eraseMember(token, a) {
      await admin(token); const id = normId(a.id);
      const days = async () => store.bulk((await store.list('days', { field: 'emp_id', from: id, to: id })).map(d => ({ col: 'days', id: d._id })));
      if (((await store.get('members', id)) || {}).role === 'admin') throw err('bad', '관리자 계정은 지울 수 없습니다.');
      await days();
      await store.bulk([['members', id], ['creds', id], ['requests', id], ['fails', 'p:' + id], ['fails', 'f:' + id]].map(([col, k]) => ({ col, id: k })));
      await days();                                    /* 지우는 사이에 들어온 기록 */
      return null;
    },
    /* 첫 접속 코드: 직원과 플래너에게 알려 주는 한 가지 코드. 언제든 바꿀 수 있다 */
    async setFirstCode(token, a) {
      await admin(token); const code = text(a.code, 40);
      if (code.length < 8) throw err('bad', '첫 접속 코드는 8자 이상으로 정해 주세요.');
      await store.set('meta', 'firstcode', { hash: hashCode(code), at: iso() }); return null;
    },
    async setContent(token, a) {
      await admin(token);
      if (typeof a.html !== 'string' || !/<\/html>\s*$/i.test(a.html)) throw err('bad', '화면 파일(.html)이 아닙니다.');
      const size = Buffer.byteLength(a.html); if (size > CONTENT_MAX) throw err('bad', '파일이 너무 큽니다. 900KB 이하로 올려 주세요.');
      await store.set('content', appOf(a.app), { html: a.html, label: text(a.label, 100), size, at: iso() }); return null;
    },
    async contentInfo(token, a) { await admin(token); const x = await store.get('content', appOf(a.app)); return x ? { label: x.label, size: x.size, at: x.at } : null; },
    async firstCodeInfo(token) { await admin(token); const x = await store.get('meta', 'firstcode'); return x ? { at: x.at } : null; },
    /* 처음 한 번. 관리자가 비밀번호를 잃으면 콘솔에서 meta/bootstrap 을 지우고 다시 한다 */
    async bootstrapAdmin(token, a, ctx) {
      const id = normId(a.id), name = text(a.name, 40), no = () => err('forbidden', '관리자를 만들 수 없습니다. 비밀코드를 확인하거나, 이미 만들었는지 확인해 주세요.');
      if (!name) throw err('bad', '성명을 입력해 주세요.');
      if (!setupCode || typeof a.code !== 'string' || !same(a.code, setupCode)) throw no();
      const m = await store.tx(async t => {
        const done = await t.get('meta', 'bootstrap'), old = await t.get('members', id) || {};
        /* 비밀번호까지 만들기 전에 화면을 닫았으면 다시 할 수 있다 */
        if (done && (!done.id || (await t.get('members', done.id) || {}).active)) throw no();
        const x = Object.assign({ region: '', team: '', branch: '', team_code: '', month: '', learn: false, consent_at: null, consent_ver: '' }, old, { emp_id: id, name, role: 'admin', active: false, blocked: false, sv: (old.sv || 0) + 1 });
        await t.set('members', id, x); await t.del('creds', id); await t.set('meta', 'bootstrap', { at: iso(), id });
        await t.del('fails', 'p:' + id); await t.del('fails', 'f:' + id);
        return x;
      });
      return ticketFor(m);
    }
  };

  return {
    async call(op, token, args, ctx) {
      if (!Object.prototype.hasOwnProperty.call(ops, op)) throw err('bad', '없는 기능입니다.');
      return ops[op](token, args && typeof args === 'object' ? args : {}, ctx || {});
    }
  };
}
module.exports = { createService, kstDay, wipeLearning };
