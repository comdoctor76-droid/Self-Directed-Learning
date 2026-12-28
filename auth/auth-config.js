/* ═══════════════════════════════════════════════════════════════
   auth-config.js — 로그인 모듈 설정 (공개해도 되는 값만 넣는다)
   · mode: 'demo'     — 서버 없이 이 브라우저 안에서만 동작하는 체험 모드 (가상 명단)
           'firebase' — 운영 모드 (서버 함수 준비 후 사용)
   · 실제 명단, 휴대폰 번호, 비밀키는 이 파일을 포함해 저장소 어디에도 넣지 않는다.
   ═══════════════════════════════════════════════════════════════ */
window.AUTH_CONFIG = {
  mode: 'demo',
  firebase: { apiKey: '', authDomain: '', projectId: '', appId: '', functionsRegion: 'asia-northeast3' },
  sessionHours: 24,           /* 로그인 유지 시간 */
  adminId: '313766',
  adminName: '이승학 전임강사',
  home: 'test.html'           /* 로그인 후 갈 곳. 사이트에 붙일 때 '../index.html' 로 바꾼다 */
};
