/* ═══════════════════════════════════════════════════════════════
   auth-guard.js — 학습 페이지에 심는 로그인 모듈 (탑재할 때 각 페이지 <head> 맨 앞에 넣는다)
     <script src="auth/auth-config.js"></script>
     <script src="auth/privacy-text.js"></script>
     <script src="auth/auth-guard.js"></script>
   · 이 기기에 24시간 이내 로그인 기록이 없으면 로그인 화면으로 보내고, 로그인 후 원래 주소(카드 링크 포함)로 돌아온다.
   · 하루 첫 방문을 기록하고, 학습 기록에 동의한 사람만 페이지·카드·그림 열람을 남긴다.
     기존 페이지 코드는 고치지 않고 OM/OI/OMSIB 함수를 바깥에서 감싸 기록한다.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__AUTH_GUARD__) return;
  window.__AUTH_GUARD__ = true;

  var me = document.currentScript && document.currentScript.src;
  var BASE = me ? me.replace(/auth-guard\.js(\?.*)?$/, '') : 'auth/';
  var C = window.AUTH_CONFIG || {};
  var SESS_KEY = 'sdl_auth_session';
  var PAGE = location.pathname.split('/').pop() || 'index.html';

  function sess() {
    try {
      var s = JSON.parse(localStorage.getItem(SESS_KEY) || 'null');
      if (!s || !s.emp || !s.exp || Date.now() > s.exp) return null;
      return s;
    } catch (_) { return null; }
  }
  function toLogin(reason) {
    var next = location.href;
    location.replace(BASE + 'login.html?next=' + encodeURIComponent(next) + (reason ? '&why=' + reason : ''));
  }

  /* 1) 동기 확인 — 화면이 그려지기 전에 판단한다 */
  var s = sess();
  if (!s) { document.documentElement.style.visibility = 'hidden'; toLogin(); return; }
  if (!s.consent) { document.documentElement.style.visibility = 'hidden'; toLogin('setup'); return; }

  /* 2) 엔진 불러오기 */
  function load(src) { return new Promise(function (ok, no) { var x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = no; document.head.appendChild(x); }); }
  var ready = (C.mode === 'demo' ? load(BASE + 'demo-data.js') : Promise.resolve())
    .then(function () { return window.AUTH ? null : load(BASE + 'auth-core.js'); });

  /* 서버 쪽 확인: 로그인이 막혔거나 초기화됐으면 다시 로그인 */
  ready.then(function () { return window.AUTH.refresh(); }).then(function (r) {
    if (!r) { window.AUTH.clearSession(); toLogin('expired'); }
    else if (!r.consent) toLogin('setup'); else return window.AUTH.visit();
  }).catch(function () { /* 네트워크 오류 시에는 이 기기 기록을 믿고 계속 */ });

  /* 3) 학습 기록 */
  var queue = [];
  function log(kind, title) {
    var ev = { page: PAGE, kind: kind, title: String(title || '').replace(/<[^>]+>/g, '').trim().slice(0, 200) };
    if (window.AUTH) window.AUTH.log(ev); else queue.push(ev);
  }
  ready.then(function () { queue.splice(0).forEach(function (ev) { window.AUTH.log(ev); }); });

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
  function badge() {
    var hero = document.querySelector('.hero'); if (!hero || hero.querySelector('.auth-chip')) return;
    var st = document.createElement('style');
    st.textContent = '.auth-chip{display:flex;align-items:center;gap:12px;flex-wrap:wrap;max-width:1120px;margin:20px auto 0;font-size:13px;color:rgba(255,255,255,.75)}' +
      '.auth-chip a,.auth-chip button{font:inherit;font-weight:600;color:#fff;background:none;border:1px solid rgba(255,255,255,.3);border-radius:4px;padding:5px 10px;text-decoration:none;cursor:pointer}' +
      '@media print{.auth-chip{display:none}}';
    document.head.appendChild(st);
    var c = document.createElement('div'); c.className = 'auth-chip';
    c.innerHTML = '<span></span><a href="' + BASE + 'profile.html?back=' + encodeURIComponent(location.href) + '">내 정보</a>' +
      (s.role === 'admin' ? '<a href="' + BASE + 'admin.html">관리자</a>' : '') + '<button type="button">로그아웃</button>';
    c.firstChild.textContent = (s.name || s.emp) + '님';
    c.querySelector('button').onclick = function () {
      ready.then(function () { return window.AUTH.logout(); }).finally(function () { location.href = BASE + 'login.html?next=' + encodeURIComponent(location.href); });
    };
    hero.appendChild(c);
  }
  function start() {
    log('page', document.title);
    wrap('OM', 'card'); wrap('OMSIB', 'card'); wrap('OI', 'image');
    badge();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
