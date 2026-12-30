/* ═══════════════════════════════════════════════════════════════
   server-backend.js — 운영 모드: 화면이 부르는 함수를 서버 호출로 바꾼다.
   함수 이름은 auth-core.js 의 DemoBackend 와 같다. 서버 규칙은 firebase/functions/lib/service.js
   ═══════════════════════════════════════════════════════════════ */
window.SERVER_BACKEND = function (C, env) {
  'use strict';
  var queue = [], timer = null;
  function err(msg, code) { var e = new Error(msg); e.userMsg = msg; e.code = code; return e; }
  async function call(op, args, keep) {
    var s = env.session(), r, j, stop = new AbortController(), t = setTimeout(function () { stop.abort(); }, 60000);
    try {
      /* text/plain 으로 보내면 브라우저의 사전 확인 요청이 없어 빠르고, 화면을 떠날 때도 보낼 수 있다 */
      r = await fetch(C.api, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ op: op, token: s ? s.token : null, args: args || {} }), keepalive: !!keep, credentials: 'omit', signal: stop.signal });
      j = await r.json();
    } catch (_) { throw err('서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.', 'net'); } finally { clearTimeout(t); }
    if (j && j.ok) return j.result;
    if (j && j.code === 'auth' && s && (env.session() || {}).token === s.token) env.clear();   /* 그사이 다른 사람이 로그인했으면 그대로 둔다 */
    throw err((j && j.msg) || '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.', (j && j.code) || 'server');
  }
  function withToken(r) { return Object.assign({}, r.member, { token: r.token, exp: r.exp }); }
  function flush(keep) { clearTimeout(timer); timer = null; if (queue.length) return call('log', { events: queue.splice(0, 100) }, keep).catch(function () {}); }
  addEventListener('pagehide', function () { flush(true); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(true); });
  return {
    kind: 'server',
    verifyFirst: function (id, name, code) { return call('verifyFirst', { id: id, name: name, code: code }); },
    setFirstCode: function (code) { return call('setFirstCode', { code: code }); },
    firstCodeInfo: function () { return call('firstCodeInfo'); },
    content: function () { return call('content', { app: env.app() }); },
    setContent: function (app, html, label) { return call('setContent', { app: app, html: html, label: label }); },
    contentInfo: function (app) { return call('contentInfo', { app: app }); },
    activate: function (ticket, pw, learn) { return call('activate', { ticket: ticket, pw: pw, learn: learn, ver: env.ver(), app: env.app(), device: env.device() }).then(withToken); },
    login: function (id, pw) { return call('login', { id: id, pw: pw, app: env.app(), device: env.device() }).then(withToken); },
    logout: function () { return Promise.resolve(flush()).then(function () { return call('logout'); }); },
    me: function () { return call('me'); },
    consent: function (learn) { return call('consent', { learn: learn, ver: env.ver() }); },
    setLearn: function (on) { if (!on) queue = []; return call('setLearn', { on: on }); },
    changePassword: function (cur, pw) { return call('changePassword', { cur: cur, pw: pw }); },
    requestReset: function (id, name) { return call('requestReset', { id: id, name: name }); },
    visit: function () { return call('visit', { app: env.app(), device: env.device() }); },
    /* 3초씩 모아 보낸다 */
    log: async function (ev) { queue.push(Object.assign({ at: new Date().toISOString(), app: env.app() }, ev)); if (!timer) timer = setTimeout(flush, 3000); },
    data: function (from, to) { return call('data', { from: from, to: to }); },
    members: function () { return call('data', { members: true }).then(function (d) { return d.members; }); },
    listRequests: function () { return call('listRequests'); },
    dropRequest: function (id) { return call('dropRequest', { id: id }); },
    importRoster: function (rows, block) { return call('importRoster', { rows: rows, block: block || [] }); },
    updateMember: function (id, p) { return call('updateMember', { id: id, patch: p }); },
    setBlocked: function (id, on) { return call('setBlocked', { id: id, on: on }); },
    resetMember: function (id) { return call('resetMember', { id: id }); },
    eraseMember: function (id) { return call('eraseMember', { id: id }); },
    passkeyInfo: function () { return call('passkeyInfo'); },
    passkeyStart: function (pw) { return call('passkeyStart', { pw: pw }); },
    passkeyAdd: function (a) { return call('passkeyAdd', a); },
    recoverStart: function () { return call('recoverStart'); },
    recover: function (proof, pw) { return call('recover', Object.assign({ pw: pw, app: env.app(), device: env.device() }, proof)).then(withToken); },
    bootstrapAdmin: function (a) { return call('bootstrapAdmin', a); }
  };
};
