/* ═══════════════════════════════════════════════════════════════
   install.js — 메인 화면 '홈 화면에 추가' 버튼 (휴대폰에서만 보임)
   · 안드로이드 크롬: 버튼 → 설치 창 바로 표시
   · 아이폰/아이패드, 설치 창이 안 뜨는 브라우저: 따라 하기 안내 창
   · 카카오톡 안에서 열면: 외부 브라우저(크롬·사파리)로 자동으로 넘김 (한 번 열 때 1회)
   · 다른 앱 안 브라우저(네이버·인스타 등): 안드로이드는 크롬으로 넘기고, 아이폰은 안내
   · 이미 홈 화면 아이콘으로 연 경우·PC에서는 버튼을 숨긴다
   · 버튼으로 외부 브라우저에 넘길 때 주소에 a2hs=1 을 붙여, 넘어간 브라우저에서 설치(안드로이드)·
     따라 하기 안내(아이폰)를 자동으로 이어서 연다
   · 홈 화면에 추가가 끝나면(안드로이드 설치 완료·설치 확인, 아이폰 '추가했어요') 버튼을 다시 보이지 않는다
     (관리용: 주소에 ?a2hs=reset 을 붙이면 이 기록을 지움)
   ═══════════════════════════════════════════════════════════════ */
(function () {
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var isKakao = /KAKAOTALK/i.test(ua);
  var isLine = /\bLine\//i.test(ua);
  var isInApp = isKakao || isLine || /NAVER\(inapp|NAVER\/|Instagram|FBAN|FBAV|DaumApps|everytimeApp|Whale\/.*inapp|; wv\)/i.test(ua);
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) || navigator.standalone === true;
  var DONE = 'sdl_a2hs_done';
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  /* 주소의 a2hs 표시 읽고 지우기 */
  var flag = null;
  try {
    var u0 = new URL(location.href); flag = u0.searchParams.get('a2hs');
    if (flag !== null) { u0.searchParams.delete('a2hs'); history.replaceState(history.state, '', u0.pathname + u0.search + u0.hash); }
  } catch (e) {}
  if (flag === 'reset') { lsSet(DONE, null); flag = null; }
  var resume = flag === '1';

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  function here(cont) { var u = new URL(location.href); u.searchParams.delete('openExternalBrowser'); u.searchParams.delete('a2hs'); if (cont) u.searchParams.set('a2hs', '1'); return u.toString(); }
  function openExternal(cont) {
    var url = here(cont);
    if (isKakao) { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url); return true; }
    if (isLine) { var u = new URL(url); u.searchParams.set('openExternalBrowser', '1'); location.href = u.toString(); return true; }
    if (isAndroid) {
      location.href = 'intent://' + url.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(url) + ';end';
      return true;
    }
    return false;  /* 아이폰의 다른 앱 안 브라우저는 직접 넘길 방법이 없어 안내 창으로 */
  }

  /* 카카오톡(안드로이드·아이폰 모두)은 열자마자 외부 브라우저로 넘긴다. 같은 창에서 반복되지 않게 1회만 */
  if (isKakao && !standalone) {
    var k = 'sdl_ext_tried';
    var tried = false; try { tried = sessionStorage.getItem(k) === '1'; sessionStorage.setItem(k, '1'); } catch (e) {}
    if (!tried) openExternal();
  }

  /* 휴대폰·태블릿('데스크톱 사이트 보기'로 바꾼 경우 포함)에서만 버튼 표시 */
  var touchDev = window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 1100;
  if (standalone || !(isIOS || isAndroid || touchDev)) return;
  if (lsGet(DONE) === '1' && !resume) return;   /* 이미 홈 화면에 추가함 */

  var deferred = null, waiters = [];
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    var w = waiters; waiters = []; w.forEach(function (f) { f(e); });
  });
  function markDone() { lsSet(DONE, '1'); var b = document.getElementById('a2hsBtn'); if (b) b.remove(); var h = document.querySelector('.hero.has-a2hs'); if (h) h.classList.remove('has-a2hs'); closeGuide(); }
  window.addEventListener('appinstalled', markDone);
  /* 크롬: 이미 설치돼 있으면 버튼 숨김 */
  if (navigator.getInstalledRelatedApps) {
    navigator.getInstalledRelatedApps().then(function (apps) { if (apps && apps.length) markDone(); }).catch(function () {});
  }
  /* 설치 신호를 최대 ms 동안 기다림 */
  function waitInstall(ms, cb) {
    if (deferred) { cb(deferred); return; }
    var done = false, f = function (e) { if (done) return; done = true; cb(e); };
    waiters.push(f); setTimeout(function () { if (done) return; done = true; waiters = waiters.filter(function (x) { return x !== f; }); cb(null); }, ms);
  }
  function runPrompt() {
    var d = deferred; if (!d) return false;
    closeGuide(); d.prompt();
    Promise.resolve(d.userChoice).then(function (c) { if (c && c.outcome === 'accepted') markDone(); }).catch(function () {}).then(function () { deferred = null; });
    return true;
  }

  var css = '' +
    '.a2hs-btn{position:absolute;top:18px;left:18px;display:inline-flex;align-items:center;gap:6px;background:#E8651A;border:1px solid rgba(255,255,255,.35);color:#fff;font-family:inherit;font-size:13px;font-weight:800;padding:8px 14px;border-radius:999px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:5}' +
    '.a2hs-btn:active{transform:scale(.95)}.hero.has-a2hs{padding-top:72px}' +
    '.a2hs-ov{position:fixed;inset:0;background:rgba(10,16,30,.6);z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;padding:16px}' +
    '.a2hs-box{background:#fff;color:#26282C;width:100%;max-width:420px;border-radius:20px;padding:22px 20px 18px;box-shadow:0 12px 40px rgba(0,0,0,.35);font-size:15.5px;line-height:1.6}' +
    '.a2hs-box h3{font-size:18px;font-weight:900;color:#1A2744;margin-bottom:12px;display:flex;align-items:center;gap:10px}' +
    '.a2hs-box h3 img{width:40px;height:40px;border-radius:10px}' +
    '.a2hs-box ol{padding-left:0;list-style:none;counter-reset:s;margin:0 0 14px}' +
    '.a2hs-box li{counter-increment:s;position:relative;padding:8px 0 8px 38px;border-bottom:1px dashed #EEE7DF}' +
    '.a2hs-box li:last-child{border-bottom:0}' +
    '.a2hs-box li:before{content:counter(s);position:absolute;left:0;top:8px;width:26px;height:26px;border-radius:50%;background:#E8651A;color:#fff;font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center}' +
    '.a2hs-box b{color:#C94F0A}' +
    '.a2hs-ic{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:1.5px solid #2C3F6E;border-radius:6px;color:#2C3F6E;font-size:15px;vertical-align:middle;margin:0 2px}' +
    '.a2hs-row{display:flex;gap:8px}' +
    '.a2hs-row button{flex:1;font-family:inherit;font-size:15px;font-weight:800;border-radius:12px;padding:12px;border:0;cursor:pointer}' +
    '.a2hs-ok{background:#1A2744;color:#fff}.a2hs-sub{background:#FFF3EA;color:#C94F0A}' +
    '.a2hs-arrow{position:fixed;left:50%;bottom:6px;transform:translateX(-50%);font-size:34px;color:#FFB37E;z-index:2147483001;animation:a2hsb 1s infinite;pointer-events:none}' +
    '@keyframes a2hsb{50%{transform:translate(-50%,8px)}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function closeGuide() { var o = document.getElementById('a2hsOv'); if (o) o.remove(); var a = document.getElementById('a2hsArrow'); if (a) a.remove(); }
  function guide(title, steps, opt) {
    closeGuide(); opt = opt || {};
    var ov = document.createElement('div'); ov.className = 'a2hs-ov'; ov.id = 'a2hsOv';
    ov.innerHTML = '<div class="a2hs-box" role="dialog" aria-modal="true"><h3><img src="assets/icons/icon-192.png" alt="">' + title + '</h3>' +
      (steps.length ? '<ol>' + steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>' : (opt.text ? '<p style="margin:0 0 16px;color:#5B5F66">' + opt.text + '</p>' : '')) + '<div class="a2hs-row">' +
      (opt.sub ? '<button class="a2hs-sub" id="a2hsSub">' + opt.sub.label + '</button>' : '') +
      '<button class="a2hs-ok" id="a2hsOk">' + (opt.ok ? opt.ok.label : '확인') + '</button></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeGuide(); });
    document.getElementById('a2hsOk').onclick = opt.ok ? opt.ok.run : closeGuide;
    if (opt.sub) document.getElementById('a2hsSub').onclick = opt.sub.run;
    if (opt.arrow) { var a = document.createElement('div'); a.className = 'a2hs-arrow'; a.id = 'a2hsArrow'; a.textContent = '⬇'; document.body.appendChild(a); }
  }
  function copyLink() {
    var url = here(), b = document.getElementById('a2hsSub');
    var done = function () { if (b) b.textContent = '복사됨 ✓'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt('아래 주소를 복사하세요', url); });
    else prompt('아래 주소를 복사하세요', url);
  }

  var SHARE = '<span class="a2hs-ic">⬆︎</span>';
  function iosGuide() {
    var ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var crios = /CriOS|FxiOS|EdgiOS/i.test(ua);
    var where = crios ? '주소창 오른쪽의 공유 버튼 ' + SHARE : (ipad ? '화면 위쪽 주소창 옆의 공유 버튼 ' + SHARE : '화면 <b>아래쪽 가운데</b>의 공유 버튼 ' + SHARE);
    guide('홈 화면에 아이콘 만들기', [
      where + '을 누르세요. (사파리 최신 버전은 주소창 오른쪽 <b>···</b> → 공유)',
      '목록을 아래로 내려 <b>홈 화면에 추가</b>를 누르세요.',
      '오른쪽 위 <b>추가</b>를 누르면 홈 화면에 아이콘이 생깁니다. 그 아이콘으로 열면 주소창 없이 꽉 찬 화면이에요.'
    ], { arrow: !crios && !ipad, sub: { label: '나중에', run: closeGuide }, ok: { label: '추가했어요', run: markDone } });
  }
  function menuGuide() {
    guide('홈 화면에 아이콘 만들기', [
      '브라우저 오른쪽 위(삼성 인터넷은 아래)의 메뉴 <b>⋮</b> 또는 <b>≡</b>를 누르세요.',
      '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누르세요.',
      '<b>추가/설치</b>를 누르면 홈 화면에 아이콘이 생깁니다.'
    ], { sub: { label: '나중에', run: closeGuide }, ok: { label: '추가했어요', run: markDone } });
  }
  /* 안드로이드: 설치 창은 사용자가 누를 때만 띄울 수 있어서, 누를 버튼 하나만 있는 창을 띄운다 */
  function installCard() {
    guide('홈 화면에 설치', [], {
      text: '아래 <b>설치하기</b>를 누르면 설치 창이 뜹니다. 설치하면 홈 화면 아이콘으로 주소창 없이 꽉 찬 화면으로 볼 수 있어요.',
      sub: { label: '나중에', run: closeGuide },
      ok: { label: '📲 설치하기', run: function () { if (!runPrompt()) menuGuide(); } }
    });
  }
  function onClick() {
    if (isInApp) {
      if (openExternal(true)) return;
      guide('사파리에서 열어 주세요', [
        '지금은 앱 안의 브라우저라 홈 화면에 추가할 수 없습니다.',
        '화면 오른쪽 아래(또는 위)의 <b>…</b> 메뉴 → <b>Safari로 열기</b>를 누르세요.',
        '메뉴가 없으면 <b>링크 복사</b> 후 사파리 주소창에 붙여넣기 하세요.'
      ], { sub: { label: '링크 복사', run: copyLink } });
      return;
    }
    if (runPrompt()) return;   /* 버튼을 누른 그 순간이므로 바로 설치 창 */
    if (isIOS) { iosGuide(); return; }
    /* 안드로이드: 설치 신호가 늦게 오는 경우 잠깐 기다렸다가 설치하기 창 */
    var b = document.getElementById('a2hsBtn'); if (b) b.style.opacity = '.6';
    waitInstall(3000, function (e) { if (b) b.style.opacity = ''; if (e) installCard(); else menuGuide(); });
  }
  /* 외부 브라우저로 넘어온 직후: 이어서 자동 진행 */
  function resumeFlow() {
    if (!resume || isInApp) return;
    if (isIOS) { iosGuide(); return; }
    waitInstall(3000, function (e) { if (e) installCard(); else menuGuide(); });
  }

  function mount() {
    var hero = document.querySelector('.hero'); if (!hero || document.getElementById('a2hsBtn')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'a2hs-btn'; b.id = 'a2hsBtn';
    b.innerHTML = '<span>📲</span><span>홈 화면 만들기</span>';
    b.onclick = onClick; hero.appendChild(b); hero.classList.add('has-a2hs');
  }
  function start() { mount(); resumeFlow(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
