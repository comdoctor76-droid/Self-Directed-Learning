/* ═══════════════════════════════════════════════════════════════
   auth-core.js — 로그인 모듈의 공통 엔진
   · 화면(login/admin/profile/guard)은 window.AUTH 의 함수만 부른다.
   · 첫 로그인: 사번 + 성명 + 첫 접속 코드 확인 → 동의 → 비밀번호 만들기. 이후 사번 + 비밀번호.
   · 초기화하면 첫 로그인 단계로 돌아간다. 비밀번호가 사번과 같아지는 일은 없다.
   · DemoBackend 는 이 브라우저 안에서만 도는 체험용이다. 실제 보호는 서버가 맡는다.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.AUTH) return;
  var C = window.AUTH_CONFIG || {}, SESS_KEY = 'sdl_auth_session', APP = 'self-learning', HOUR = 3600000;
  var LOCK_N = 5, LOCK_MS = 15 * 60000;

  function normId(id) { return String(id || '').trim().toLowerCase(); }
  function validId(id) { return /^[0-9a-z]{6}$/.test(normId(id)); }
  function pwRule(pw, id) {
    if (!pw || pw.length < 8) return '비밀번호를 8자 이상으로 만들어 주세요.';
    if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) return '비밀번호에 영문과 숫자를 함께 넣어 주세요.';
    if (id && pw.toLowerCase().indexOf(normId(id)) >= 0) return '비밀번호에 사번을 넣을 수 없습니다.';
    return '';
  }
  function now() { return new Date().toISOString(); }
  function err(msg, code) { var e = new Error(msg); e.userMsg = msg; e.code = code; return e; }
  function ver() { return (window.PRIVACY || {}).ver || ''; }
  function device() {
    var u = navigator.userAgent;
    if (/iPad|Tablet|SM-T|SM-X/i.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return '태블릿';
    if (/iPhone/.test(u)) return '아이폰'; if (/Android/.test(u)) return '안드로이드';
    if (/Windows/.test(u)) return 'Windows PC'; if (/Macintosh/.test(u)) return 'Mac'; return '기타';
  }
  async function sha256(s) {
    var h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.prototype.map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  /* ── 이 기기의 로그인 상태 ── */
  function readSess() {
    try { var s = JSON.parse(localStorage.getItem(SESS_KEY) || 'null'); return s && s.emp && s.exp && Date.now() < s.exp ? s : null; } catch (_) { return null; }
  }
  function put(s) { try { localStorage.setItem(SESS_KEY, JSON.stringify(s)); } catch (_) {} return s; }
  function sessOf(m, s) {
    return put({ emp: m.emp_id, name: m.name, role: m.role, learn: !!m.learn, consent: m.consent_ver === ver(), visits: (s && s.visits) || {}, token: m.token || (s && s.token) || null, exp: m.exp || (s ? s.exp : Date.now() + (C.sessionHours || 24) * HOUR) });
  }
  function clearSess() { try { localStorage.removeItem(SESS_KEY); } catch (_) {} }

  /* ═══ DemoBackend ═══ */
  var DEMO_ADMIN = 'z99999', DEMO_CODE = 'welcome2027';
  function DemoBackend() {
    var KEY = 'sdl_auth_demo_v4', ORG = ['region', 'team', 'branch', 'team_code', 'month', 'name'];
    var BAD_FIRST = '입력한 정보가 맞지 않습니다. 사번, 성명, 첫 접속 코드를 확인해 주세요.';
    function bare(x) { return String(x || '').replace(/\s+/g, '').toLowerCase(); }
    var BAD_PW = '사번 또는 비밀번호가 맞지 않습니다. 처음이시면 아래 ‘처음 로그인’을 눌러 주세요.';
    function kstToday() { return new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10); }
    async function load() {
      var d = null; try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
      if (d) return d;
      var g = window.DEMO_DATA ? window.DEMO_DATA.make(kstToday()) : { members: [], visits: [], activity: [] };
      d = { salt: String(Math.random()), members: {}, cred: {}, req: {}, visits: g.visits, activity: g.activity, fail: {}, tickets: {} };
      for (var i = 0; i < g.members.length; i++) {
        var m = g.members[i];
        d.members[m.emp_id] = { emp_id: m.emp_id, name: m.name, region: m.region, team: m.team, branch: m.branch, team_code: m.team_code, month: m.month, role: 'member', active: !!m.active, blocked: false, learn: !!m.learn, consent_at: m.consent_at || null, consent_ver: m.consent_at ? ver() : '' };
      }
      var a = DEMO_ADMIN;
      d.members[a] = { emp_id: a, name: '시험관리자', region: '', team: '', branch: '', team_code: '', month: '', role: 'admin', active: false, blocked: false, learn: false, consent_at: null, consent_ver: '' };
      d.first = await sha256(d.salt + 'first:' + DEMO_CODE);
      save(d); return d;
    }
    function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_) { throw err('이 브라우저의 저장 공간이 부족합니다.'); } }
    function meId() { var s = readSess(); return s && s.emp; }
    async function admin() { var d = await load(), m = d.members[meId()]; if (!m || m.role !== 'admin') throw err('관리자만 할 수 있습니다.'); return d; }
    function locked(d, k) { var f = d.fail[k]; if (f && f.until > Date.now()) throw err('여러 번 틀려 잠겼습니다. ' + Math.ceil((f.until - Date.now()) / 60000) + '분 뒤 다시 시도해 주세요.', 'locked'); }
    function miss(d, k, msg) {
      var f = d.fail[k]; if (!f || f.until) f = { n: 0 }; f.n++; if (f.n >= LOCK_N) f.until = Date.now() + LOCK_MS; d.fail[k] = f; save(d);
      locked(d, k); throw err(msg);
    }
    function addVisit(d, id) {
      var m = d.members[id];   /* 체험 모드의 IP와 지역은 예시 값. 운영에서는 서버가 직접 확인한다 */
      d.visits.push({ emp_id: id, at: now(), device: device(), ip: '192.0.2.1', sd: m.learn ? '전남광주' : '', sgg: m.learn ? '서구' : '', app: APP });
    }
    function wipe(d, id) { d.members[id].active = false; delete d.cred[id]; delete d.fail['p' + id]; delete d.fail['f' + id]; delete d.req[id]; }
    return {
      kind: 'demo',
      verifyFirst: async function (id, name, code) {
        var d = await load(), k = 'f' + id; locked(d, k);
        var m = d.members[id];
        if (!m || m.role === 'admin' || m.blocked || m.active || d.first !== await sha256(d.salt + 'first:' + code) || bare(m.name) !== bare(name)) return miss(d, k, BAD_FIRST);
        delete d.fail[k]; var t = await sha256(d.salt + Math.random()); d.tickets[t] = { id: id, exp: Date.now() + 10 * 60000 }; save(d);
        return { ticket: t, name: m.name };
      },
      activate: async function (ticket, pw, learn) {
        var d = await load(), t = d.tickets[ticket];
        if (!t || t.exp < Date.now()) throw err('확인한 지 10분이 지났습니다. 처음부터 다시 해 주세요.', 'ticket');
        var m = d.members[t.id], e = pwRule(pw, t.id); if (e) throw err(e);
        d.cred[t.id] = d.cred[t.id] || {}; d.cred[t.id].pw = await sha256(d.salt + t.id + '#' + pw);
        m.active = true; m.learn = !!learn; m.consent_at = now(); m.consent_ver = ver(); delete d.tickets[ticket];
        addVisit(d, t.id); save(d); return m;
      },
      login: async function (id, pw) {
        var d = await load(), k = 'p' + id; locked(d, k); var m = d.members[id], c = d.cred[id];
        if (!m || m.blocked || !m.active || !c || !c.pw || c.pw !== await sha256(d.salt + id + '#' + pw)) return miss(d, k, BAD_PW);
        delete d.fail[k]; addVisit(d, id); save(d); return m;
      },
      logout: async function () {},
      me: async function () { var d = await load(), m = d.members[meId()]; return m && m.active && !m.blocked ? m : null; },
      consent: async function (learn) { var d = await load(), m = d.members[meId()]; m.learn = !!learn; m.consent_at = now(); m.consent_ver = ver(); save(d); return m; },
      setLearn: async function (on) {
        var d = await load(), id = meId(), m = d.members[id]; m.learn = !!on;
        if (!on) { d.activity = d.activity.filter(function (a) { return a.emp_id !== id; }); d.visits.forEach(function (v) { if (v.emp_id === id) { v.sd = ''; v.sgg = ''; } }); }
        save(d); return m;
      },
      changePassword: async function (cur, pw) {
        var d = await load(), id = meId(); locked(d, 'p' + id);
        if (d.cred[id].pw !== await sha256(d.salt + id + '#' + cur)) return miss(d, 'p' + id, '지금 비밀번호가 맞지 않습니다.');
        d.cred[id].pw = await sha256(d.salt + id + '#' + pw); save(d);
      },
      /* 등록 여부를 알려 주지 않도록 결과는 항상 같다 */
      requestReset: async function (id, name) { var d = await load(); if (!d.req[id]) { d.req[id] = { emp_id: id, name: String(name).trim().slice(0, 40), at: now() }; save(d); } },
      visit: async function () { var d = await load(), id = meId(); if (d.members[id]) { addVisit(d, id); save(d); } },
      log: async function (ev) { var d = await load(), id = meId(), m = d.members[id]; if (!m || !m.learn) return; d.activity.push({ emp_id: id, at: now(), kind: ev.kind, page: ev.page, title: ev.title, app: APP }); save(d); },
      /* 관리자 */
      data: async function () { var d = await admin(); return { members: Object.keys(d.members).map(function (k) { return d.members[k]; }), visits: d.visits, activity: d.activity }; },
      members: async function () { return (await this.data()).members; },
      listRequests: async function () { var d = await admin(); return Object.keys(d.req).map(function (k) { return d.req[k]; }); },
      dropRequest: async function (id) { var d = await admin(); delete d.req[id]; save(d); },
      importRoster: async function (rows, block) {
        var d = await admin();
        for (var i = 0; i < rows.length; i++) {
          var o = rows[i], m = d.members[o.emp_id];
          if (m && m.role === 'admin') { ORG.forEach(function (k) { if (k !== 'name' && o[k] !== undefined) m[k] = o[k]; }); continue; }
          if (!m) m = d.members[o.emp_id] = { emp_id: o.emp_id, region: '', team: '', branch: '', team_code: '', month: '', role: 'member', active: false, blocked: false, learn: false, consent_at: null, consent_ver: '' };
          ORG.forEach(function (k) { if (o[k] !== undefined) m[k] = o[k]; }); m.blocked = false;
        }
        (block || []).forEach(function (id) { var m = d.members[id]; if (m && m.role !== 'admin') m.blocked = true; });
        save(d);
      },
      updateMember: async function (id, p) {
        var d = await admin(), m = d.members[id]; if (!m) throw err('없는 사번입니다.');
        ORG.forEach(function (k) { if (p[k] !== undefined) m[k] = String(p[k]).trim(); });
        save(d);
      },
      setBlocked: async function (id, on) { var d = await admin(), m = d.members[id]; if (m.role === 'admin') throw err('관리자 계정은 막을 수 없습니다.'); m.blocked = !!on; save(d); },
      resetMember: async function (id) { var d = await admin(); if (!d.members[id]) throw err('등록되지 않은 사번입니다.'); if (d.members[id].role === 'admin') throw err('관리자 비밀번호는 ‘내 정보’에서 바꿔 주세요.'); wipe(d, id); save(d); },
      eraseMember: async function (id) {
        var d = await admin(), m = d.members[id]; if (m && m.role === 'admin') throw err('관리자 계정은 지울 수 없습니다.');
        [d.members, d.cred, d.req].forEach(function (o) { delete o[id]; }); delete d.fail['p' + id]; delete d.fail['f' + id];
        d.visits = d.visits.filter(function (v) { return v.emp_id !== id; }); d.activity = d.activity.filter(function (x) { return x.emp_id !== id; }); save(d);
      },
      setFirstCode: async function (code) { var d = await admin(); code = String(code || '').trim(); if (code.length < 8) throw err('첫 접속 코드는 8자 이상으로 정해 주세요.'); d.first = await sha256(d.salt + 'first:' + code); d.firstAt = now(); save(d); },
      firstCodeInfo: async function () { var d = await admin(); return d.firstAt ? { at: d.firstAt } : null; },
      content: async function () {
        var d = await load(), m = d.members[meId()], x = (d.content || {})[APP]; if (!m) throw err('로그인 시간이 지났습니다. 다시 로그인해 주세요.', 'auth');
        if (!x) throw err('아직 준비되지 않은 앱입니다. 담당자에게 문의해 주세요.', 'none');
        return { html: x.html, me: { emp: m.emp_id, name: m.name, org: [m.region, m.branch].filter(Boolean).join(' '), ip: '192.0.2.1' } };
      },
      setContent: async function (app, html, label) { var d = await admin(); (d.content = d.content || {})[app] = { html: html, label: label, size: new Blob([html]).size, at: now() }; save(d); },
      contentInfo: async function (app) { var d = await admin(), x = (d.content || {})[app]; return x ? { label: x.label, size: x.size, at: x.at } : null; },
      /* 체험 전용 */
      demoAdmin: async function () { var d = await load(), a = d.members[DEMO_ADMIN]; a.active = true; a.learn = false; a.consent_ver = ver(); a.consent_at = a.consent_at || now(); save(d); return a; },
      demoReset: function () { localStorage.removeItem(KEY); clearSess(); }
    };
  }

  var backend = null;
  function B() {
    if (!backend) { 
      if (C.mode === 'demo') backend = DemoBackend();
      else if (C.api && window.SERVER_BACKEND) backend = window.SERVER_BACKEND(C, { session: readSess, clear: clearSess, ver: ver, device: device, app: function () { return APP; } });
      else throw err('운영 서버가 아직 준비되지 않았습니다.');
    }
    return backend;
  }
  function need(id) { if (!validId(id)) throw err('사번은 영문·숫자 6자리입니다.'); return normId(id); }

  window.AUTH = {
    demoAdminId: DEMO_ADMIN, demoCode: DEMO_CODE,
    app: function (x) { if (/^[a-z0-9-]{1,40}$/.test(x || '')) APP = x; return APP; },
    appName: function (x) { return (C.apps || {})[x || APP] || (x || '학습 앱'); },
    config: C, normId: normId, validId: validId, pwRule: pwRule, session: readSess, clearSession: clearSess, backend: B,
    verifyFirst: async function (id, name, code) {
      id = need(id); name = String(name || '').trim(); code = String(code || '').trim();
      if (!name) throw err('성명을 입력해 주세요.'); if (!code) throw err('첫 접속 코드를 입력해 주세요.'); return B().verifyFirst(id, name, code);
    },
    activate: async function (t, pw, learn) { var s = sessOf(await B().activate(t, pw, learn)); await this.visit(true); return s; },
    login: async function (id, pw) { id = need(id); if (!pw) throw err('비밀번호를 입력해 주세요.'); var s = sessOf(await B().login(id, pw)); await this.visit(true); return s; },
    logout: async function () { try { await B().logout(); } catch (_) {} clearSess(); },
    me: function () { return B().me(); },
    consent: async function (learn) { return sessOf(await B().consent(learn), readSess()); },
    setLearn: async function (on) { return sessOf(await B().setLearn(on), readSess()); },
    changePassword: async function (cur, pw) { var e = pwRule(pw, readSess().emp); if (e) throw err(e); return B().changePassword(cur, pw); },
    /* 기다리는 사이 다른 탭에서 로그아웃하거나 사람이 바뀌었으면 늦게 온 응답을 버린다 */
    content: function () { return B().content(); },
    refresh: async function () {
      var a = readSess(), m = await B().me(), b = readSess();
      if (!a || !b || a.emp !== b.emp || a.token !== b.token) return b;
      if (!m) { clearSess(); return null; } return sessOf(m, b);
    },
    recover: async function (proof, pw) { var e = pwRule(pw, proof.id); if (e) throw err(e); var s = sessOf(await B().recover(proof, pw)); await this.visit(true); return s; },
    requestReset: async function (id, name) { id = need(id); if (!String(name || '').trim()) throw err('성명을 입력해 주세요.'); return B().requestReset(id, name); },
    log: function (ev) { var s = readSess(); if (s && s.learn) B().log(ev).catch(function () {}); },
    /* 앱마다 하루에 한 번만 방문으로 남긴다 (로그인한 앱은 로그인 기록이 방문) */
    visit: async function (fresh) {
      var s = readSess(); if (!s) return; var d = new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10);
      s.visits = s.visits || {};
      if (s.visits[APP] === d) return; if (!fresh) await B().visit(); s = readSess(); if (!s) return; s.visits = s.visits || {}; s.visits[APP] = d; put(s);
    },
    demoAdmin: async function () { return sessOf(await B().demoAdmin()); }
  };
})();
