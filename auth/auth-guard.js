/* ═══════════════════════════════════════════════════════════════
   auth-guard.js — 앱에 붙이는 로그인 연결 코드. 각 페이지 <head> 맨 앞에 한 줄만 넣는다.
     <script src="/Self-Directed-Learning/auth/auth-guard.js" data-app="앱-이름"></script>
   · data-app 은 영문 소문자·숫자·붙임표. auth-config.js 의 apps 에 같은 이름을 등록한다.
   · 이 기기에 24시간 이내 로그인 기록이 없으면 로그인 화면으로 보내고, 로그인 후 원래 주소(#카드 포함)로 돌아온다.
   · 앱마다 하루 첫 방문을 기록하고, 학습 기록에 동의한 사람만 페이지와 카드 열람을 남긴다.
     앱에서 직접 남길 때: AUTH_GUARD.log('card', '카드 제목'). 로그인한 사람: AUTH_GUARD.user()
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__AUTH_GUARD__) return;
  window.__AUTH_GUARD__ = true;

  window.AUTH_GUARD = { log: function () {}, user: function () { return null; } };

  var tag = document.currentScript, me = tag && tag.src, HOME = 'self-learning';
  var APP = (tag && tag.getAttribute('data-app')) || HOME;
  var BASE = me ? me.replace(/auth-guard\.js(\?.*)?$/, '') : 'auth/';
  var SESS_KEY = 'sdl_auth_session';
  var PAGE = (APP === HOME ? '' : APP + '/') + (location.pathname.split('/').pop() || 'index.html');

  function sess() {
    try {
      var s = JSON.parse(localStorage.getItem(SESS_KEY) || 'null');
      if (!s || !s.emp || !s.exp || Date.now() > s.exp) return null;
      return s;
    } catch (_) { return null; }
  }
  function toLogin(reason) {
    var next = location.href;
    location.replace(BASE + 'login.html?next=' + encodeURIComponent(next) + '&app=' + encodeURIComponent(APP) + (reason ? '&why=' + reason : ''));
  }

  /* 1) 동기 확인 — 화면이 그려지기 전에 판단한다 */
  var s = sess();
  if (!s) { document.documentElement.style.visibility = 'hidden'; toLogin(); return; }
  if (!s.consent) { document.documentElement.style.visibility = 'hidden'; toLogin('setup'); return; }

  /* 2) 엔진 불러오기 */
  function load(src) { return new Promise(function (ok, no) { var x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = no; document.head.appendChild(x); }); }
  var ready = Promise.all([load(BASE + 'auth-config.js'), load(BASE + 'privacy-text.js')])
    .then(function () { return load(BASE + (window.AUTH_CONFIG.mode === 'demo' ? 'demo-data.js' : 'server-backend.js')); })
    .then(function () { return load(BASE + 'auth-core.js'); })
    .then(function () { window.AUTH.app(APP); if (!(window.AUTH.config.apps || {})[APP]) console.warn('로그인: auth-config.js 의 apps 에 "' + APP + '" 를 등록해 주세요.'); });

  /* 서버 쪽 확인: 로그인이 막혔거나 초기화됐으면 다시 로그인 */
  ready.then(function () { return window.AUTH.refresh(); }).then(function (r) {
    if (!r) { window.AUTH.clearSession(); toLogin('expired'); }
    else if (!r.consent) toLogin('setup'); else { s = r; return window.AUTH.visit(); }
  }).catch(function () { /* 네트워크 오류 시에는 이 기기 기록을 믿고 계속 */ });

  /* 3) 학습 기록 */
  var queue = [];
  function log(kind, title) {
    var ev = { page: PAGE, kind: kind, title: String(title || '').replace(/<[^>]+>/g, '').trim().slice(0, 200) };
    if (window.AUTH) window.AUTH.log(ev); else queue.push(ev);
  }
  ready.then(function () { queue.splice(0).forEach(function (ev) { window.AUTH.log(ev); }); }).catch(function () {});
  window.AUTH_GUARD = { log: log, user: function () { return { emp: s.emp, name: s.name, role: s.role }; } };

  function title(key) {
    try { if (window.MD && window.MD[key]) return window.MD[key].t; } catch (_) {}
    try { if (window.IMGDATA && window.IMGDATA[key]) return window.IMGDATA[key].name; } catch (_) {}
    return '';
  }
  function wrap(name, kind) {
    var f = window[name];
    if (typeof f !== 'function' || f.__logged) return;
    var g = function (a, b) {
      try { var k = (name === 'OMSIB') ? b : a; log(kind, title(k) || k); } catch (_) {}
      return f.apply(this, arguments);
    };
    g.__logged = true; window[name] = g;
  }
  /* 이름표: 스스로 학습하기는 머리 부분에, 다른 앱은 오른쪽 위 접이식 단추로 */
  function badge() {
    var hero = APP === HOME && document.querySelector('.hero'), q = '&app=' + encodeURIComponent(APP);
    var st = document.createElement('style');
    st.textContent = '.auth-chip{display:flex;align-items:center;gap:12px;flex-wrap:wrap;max-width:1120px;margin:20px auto 0;font-size:13px;color:rgba(255,255,255,.75)}' +
      '.auth-chip a,.auth-chip button{font:inherit;font-weight:600;color:#fff;background:none;border:1px solid rgba(255,255,255,.3);border-radius:4px;padding:5px 10px;text-decoration:none;cursor:pointer}' +
      '.auth-pill{position:fixed;top:10px;right:10px;z-index:2147483000;font:600 13px/1.5 Pretendard,"Noto Sans KR",-apple-system,sans-serif;color:#1A2744;background:#fff;border:1px solid #E4DDD4;border-radius:4px;box-shadow:0 1px 4px rgba(26,39,68,.15)}' +
      '.auth-pill summary{padding:6px 11px;cursor:pointer;list-style:none}.auth-pill summary::-webkit-details-marker{display:none}' +
      '.auth-pill a,.auth-pill button{display:block;width:100%;box-sizing:border-box;text-align:left;font:inherit;color:inherit;background:none;border:0;border-top:1px solid #E4DDD4;padding:10px 11px;text-decoration:none;cursor:pointer}' +
      '@media print{.auth-chip,.auth-pill{display:none}}';
    document.head.appendChild(st);
    var c = document.createElement(hero ? 'div' : 'details'); c.className = hero ? 'auth-chip' : 'auth-pill';
    c.innerHTML = (hero ? '<span></span>' : '<summary></summary>') + '<a href="' + BASE + 'profile.html?back=' + encodeURIComponent(location.href) + q + '">내 정보</a>' +
      (s.role === 'admin' ? '<a href="' + BASE + 'admin.html">관리자</a>' : '') + '<button type="button">로그아웃</button>';
    c.firstChild.textContent = (s.name || s.emp) + '님';
    c.querySelector('button').onclick = function () {
      ready.then(function () { return window.AUTH.logout(); }).catch(function () {}).then(function () { try { localStorage.removeItem(SESS_KEY); } catch (_) {} toLogin(); });
    };
    (hero || document.body).appendChild(c);
  }
  function start() {
    log('page', document.title);
    if (APP === HOME) { wrap('OM', 'card'); wrap('OMSIB', 'card'); wrap('OI', 'image'); }
    badge();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
