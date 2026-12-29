/* passkey.js — 휴대폰 지문·얼굴 인증(패스키). 브라우저의 WebAuthn 만 부르고, 확인은 서버가 한다.
   지문·얼굴 정보는 휴대폰 밖으로 나가지 않는다. 체험 모드에서는 쓰지 않는다. */
window.PASSKEY = (function () {
  'use strict';
  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function bin(s) { s = atob(s.replace(/-/g, '+').replace(/_/g, '/')); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function err(msg) { var e = new Error(msg); e.userMsg = msg; return e; }
  /* 카카오톡처럼 앱 안에서 연 화면은 지원하지 않는 경우가 있다 */
  var OTHER = '카카오톡 안에서 열었다면 Safari 나 Chrome 으로 열어 주세요.';
  function stopped(e) { throw err(e && e.name === 'NotAllowedError' ? '지문·얼굴 인증을 마치지 않았습니다. ' + OTHER : '이 화면에서는 지문·얼굴 인증을 쓸 수 없습니다. ' + OTHER); }
  function available() { return window.AUTH.config.mode === 'server' && !!(window.PublicKeyCredential && navigator.credentials); }
  async function count() { return (await window.AUTH.backend().passkeyInfo()).n; }
  async function register(pw) {
    var r = await window.AUTH.backend().passkeyStart(pw), c;
    try {
      c = await navigator.credentials.create({ publicKey: {
        challenge: bin(r.challenge), rp: { name: '스스로 학습하기' }, user: { id: new TextEncoder().encode(r.emp), name: r.emp, displayName: r.name + ' (' + r.emp + ')' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
    } catch (e) { stopped(e); }
    var x = c.response;
    if (!x.getPublicKey || !x.getAuthenticatorData) throw err('이 브라우저는 지문·얼굴 인증 등록을 지원하지 않습니다. 최신 Safari 나 Chrome 을 써 주세요.');
    await window.AUTH.backend().passkeyAdd({ challenge: r.challenge, credId: b64(c.rawId), alg: x.getPublicKeyAlgorithm(), publicKey: b64(x.getPublicKey()), authData: b64(x.getAuthenticatorData()), clientData: b64(x.clientDataJSON) });
  }
  /* 지문·얼굴로 확인만 한다. 받은 결과를 새 비밀번호와 함께 AUTH.recover 에 넘긴다 */
  async function prove() {
    var r = await window.AUTH.backend().recoverStart(), c;
    try { c = await navigator.credentials.get({ publicKey: { challenge: bin(r.challenge), userVerification: 'required', timeout: 120000 } }); } catch (e) { stopped(e); }
    var x = c.response; if (!x.userHandle) stopped();
    return { challenge: r.challenge, id: new TextDecoder().decode(x.userHandle), credId: b64(c.rawId), authData: b64(x.authenticatorData), clientData: b64(x.clientDataJSON), signature: b64(x.signature) };
  }
  return { available: available, count: count, register: register, prove: prove };
})();
