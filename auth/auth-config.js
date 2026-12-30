/* ═══════════════════════════════════════════════════════════════
   auth-config.js — 로그인 모듈 설정 (공개해도 되는 값만 넣는다)
   · mode: 'demo'   — 서버 없이 이 브라우저 안에서만 동작하는 체험 모드 (가상 명단)
           'server' — 운영 모드. api 에 배포한 서버 함수 주소를 넣는다
   · 실제 명단, 휴대폰 번호, 비밀키는 이 파일을 포함해 저장소 어디에도 넣지 않는다.
   ═══════════════════════════════════════════════════════════════ */
window.AUTH_CONFIG = {
  mode: 'server',
  api: 'https://asia-northeast3-shared-login-37a6f.cloudfunctions.net/api',
  sessionHours: 24,           /* 로그인 유지 시간. 운영 모드에서는 서버가 정한다 */
  home: '../income.html',     /* 주소 없이 로그인한 사람이 갈 곳. 학습 페이지에 붙일 때 '../index.html' 로 바꾼다 */
  /* 이 로그인을 함께 쓰는 앱: data-app 값 → 화면에 보일 이름. 앱을 붙일 때 한 줄씩 추가한다 */
  apps: { 'self-learning': '스스로 학습하기', 'income-sim': '하이플래너 소득계산기', 'demo-app': '시험용 다른 앱' },
  /* 관리자 화면과 내 정보에 바로가기 단추를 둘 앱 (auth/ 기준 주소) */
  links: { 'income-sim': '../income.html' }
};
