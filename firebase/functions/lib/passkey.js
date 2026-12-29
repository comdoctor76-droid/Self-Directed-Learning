/* passkey.js — 휴대폰 지문·얼굴 인증(WebAuthn) 확인. 지문·얼굴 정보는 휴대폰 밖으로 나오지 않고, 서버는 공개키만 가진다.
   기기 제조사 증명(attestation)은 확인하지 않는다. 등록은 본인이 로그인하고 비밀번호를 다시 넣은 상태에서만 한다. */
'use strict';
const crypto = require('node:crypto');
const bin = x => Buffer.from(typeof x === 'string' ? x.slice(0, 4000) : '', 'base64url');
const sha = b => crypto.createHash('sha256').update(b).digest();
const ALG = { '-7': 'ec', '-257': 'rsa' };

/* 브라우저가 알려 준 내용이 우리 사이트, 우리가 낸 문제, 본인 확인(지문·얼굴·잠금번호)을 거친 것인지 본다 */
function context(a, type, origin) {
  const client = bin(a.clientData), auth = bin(a.authData);
  let c; try { c = JSON.parse(client.toString('utf8')); } catch (_) { return null; }
  if (!c || c.type !== type || c.challenge !== a.challenge || c.origin !== origin) return null;
  if (auth.length < 37 || !auth.subarray(0, 32).equals(sha(new URL(origin).hostname)) || (auth[32] & 0x05) !== 0x05) return null;
  return { client, auth };
}
function register(a, origin) {
  if (!context(a, 'webauthn.create', origin) || !ALG[a.alg] || !/^[\w-]{10,400}$/.test(a.credId || '')) return null;
  try {
    const key = crypto.createPublicKey({ key: bin(a.publicKey), format: 'der', type: 'spki' });
    return key.asymmetricKeyType === ALG[a.alg] ? { id: a.credId, key: key.export({ type: 'spki', format: 'der' }).toString('base64url') } : null;
  } catch (_) { return null; }
}
function verify(a, saved, origin) {
  const x = context(a, 'webauthn.get', origin); if (!x || !saved) return false;
  try { return crypto.verify('sha256', Buffer.concat([x.auth, sha(x.client)]), crypto.createPublicKey({ key: bin(saved.key), format: 'der', type: 'spki' }), bin(a.signature)); }
  catch (_) { return false; }
}
module.exports = { register, verify };
