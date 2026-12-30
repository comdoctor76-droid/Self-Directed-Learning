# 여러 앱이 함께 쓰는 로그인 — 준비 안내서

지금은 **체험 모드**다. 지어낸 명단으로 이 브라우저 안에서만 동작한다. 아래 순서를 마치면 실제로 쓸 수 있다.
명령은 저장소를 내려받은 컴퓨터의 터미널에서 실행한다. Node.js 22가 필요하다.

## 1. Firebase 프로젝트 만들기 (웹 화면)
1. <https://console.firebase.google.com> 에서 **새 프로젝트**를 만든다. 기존 프로젝트를 함께 쓰지 않는다. 데이터베이스 규칙이 덮어써진다.
2. 요금제를 **Blaze**로 바꾸고, 결제 화면에서 **예산 알림**을 정한다. 예산 알림은 알려 주기만 하고 요금을 막지는 않는다.
3. **Firestore Database** → 데이터베이스 만들기 → 위치 **asia-northeast3 (서울)** → 프로덕션 모드. 위치는 나중에 바꿀 수 없다.

## 2. 서버 올리기 (터미널)
```
npm install -g firebase-tools
firebase login
cd firebase
firebase use --add
cd functions
npm install
cd ..
firebase functions:secrets:set LAST4_KEY
firebase functions:secrets:set SETUP_CODE
firebase deploy --only firestore,functions
```
한 줄씩 실행하고 끝난 것을 확인한 뒤 다음 줄로 넘어간다.
- `firebase use --add` 에서는 방금 만든 프로젝트를 고르고, 별칭(alias)은 `default` 라고 쓴다.
- 배포 중에 이미지 보관 기간을 물으면 그대로 Enter 를 누른다.
- `LAST4_KEY`: 첫 접속 코드를 알아볼 수 없게 바꾸는 열쇠(이름은 예전 그대로다). `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` 로 만든 값을 붙여 넣는다. **바꾸면 첫 접속 코드를 다시 정해야 한다.**
- `SETUP_CODE`: 관리자를 처음 만들 때 한 번 쓰는 코드. 같은 방법으로 길게 만든다.
- 두 값을 저장소, 메신저, 이 대화에 적지 않는다.
- 배포가 끝나면 `api` 함수의 주소(`https://…`)가 나온다.

## 3. 화면을 서버에 연결하기
`auth/auth-config.js` 에서 두 줄을 바꾼다. 주소는 공개해도 된다.
```
mode: 'server',
api: '2단계에서 나온 주소',
```
서버는 실제 사이트 주소에서 온 요청만 받으므로, 시험하려면 **`auth/` 폴더만 먼저 `main` 에 올려야 한다.** 학습 페이지는 바꾸지 않으므로 방문자에게 보이는 것은 그대로다. 승인받은 뒤에 한다.

## 4. 관리자 만들고 시험하기
1. `…/Self-Directed-Learning/auth/login.html?setup=1` 을 열어 비밀코드, 사번, 성명을 넣는다. 이어서 동의하고 비밀번호를 만든다.
2. 관리자 → 명단 → **명단 올리기**에 가상 계정 두세 개를 붙여 넣는다. 사번은 `z00079` 처럼 실제로 없는 값을 쓴다.
3. 관리자 → 명단 → **첫 접속 코드**를 정하고, 휴대폰으로 `auth/test.html` 에 들어가 사번·성명·코드로 첫 로그인, 카드 열기, 비밀번호 바꾸기를 해 본다. 관리자 화면에서 기록, 차단, 초기화를 확인한다.
4. 사용자 상세의 **IP가 휴대폰의 실제 IP와 같은지** 확인한다(휴대폰에서 “내 IP” 검색). 모두 같은 IP로 나오면 실제 명단을 올리지 말고 먼저 고친다. 잠금과 지역 통계가 IP를 쓴다.
5. 가상 계정을 ‘로그인 막기’로 막는다. 30일 뒤 자동으로 지워진다.

## 5. 실제 명단을 올리기 전에
- `privacy-text.js` 의 `[확인 필요]` 를 회사 개인정보 담당 부서 확인을 받아 채우고, `draft: false` 로 바꾸고, `ver` 를 올린다. 이때 **‘국외 이전’ 항목이 필요한지**도 확인한다. 로그인은 서울 리전 서버가 직접 처리하고 Firebase Authentication 은 쓰지 않는다.
- 명단은 관리자 화면에서만 올린다. 파일은 내 컴퓨터 안에서 읽고, 사번, 성명, 소속만 서버로 간다. 휴대폰 번호는 받지 않는다. 3으로 시작하는 사번은 직원으로 표시한다.

## 6. 앱에 붙이기 (승인받은 뒤에만)
1. 앱의 모든 페이지 `<head>` 맨 앞에 한 줄을 넣는다.
   ```
   <script src="/Self-Directed-Learning/auth/auth-guard.js" data-app="앱-이름"></script>
   ```
   `앱-이름` 은 영문 소문자, 숫자, 붙임표만 쓴다. ‘스스로 학습하기’는 `self-learning` 이다.
2. `auth-config.js` 의 `apps` 에 `'앱-이름': '화면에 보일 이름'` 을 추가한다. 실제 앱을 붙인 뒤에는 `demo-app` 을 지운다.
3. `home` 을 `'../index.html'` 로 바꾼다.
4. 카드 열람을 통계에 남기려면 앱에서 `AUTH_GUARD.log('card', '카드 제목')` 을 부른다. ‘스스로 학습하기’는 자동으로 남는다.

`https://comdoctor76-droid.github.io` 아래의 앱만 쓸 수 있다. **공개 저장소의 자료는 로그인을 붙여도 GitHub에서 직접 볼 수 있다.** 로그인은 입구와 이용 기록을 맡을 뿐이다.

## 문제가 생기면
| 상황 | 할 일 |
|---|---|
| 앱이 열리지 않는다 | 앱에서 6-1의 한 줄을 지우면 로그인 없이 열린다 |
| 플래너가 비밀번호를 잊었다 | 관리자 → 명단 → 관리 → 비밀번호 초기화 |
| ‘관리자에게 초기화를 요청’이 나온다 | 관리자 → 명단 → 관리 → 잠금 풀기. 본인이 틀린 것인지 먼저 확인한다 |
| 본인이 개인정보 삭제를 요청했다 | 관리자 → 명단 → 관리 → 계정과 기록 모두 지우기. 다음 명단에서도 그 사람을 빼야 다시 등록되지 않는다 |
| 관리자가 비밀번호를 잊었다 | Firebase 콘솔 → Firestore → `meta/bootstrap` 문서를 지우고 4-1을 같은 사번으로 다시 한다 |
| 교육장에서 여러 명이 한꺼번에 ‘잠겼습니다’ | 같은 인터넷에서 한 시간에 100번 넘게 틀리면 그곳만 최대 1시간 막힌다 |
| 서버를 이전으로 되돌리기 | 이전 버전 코드를 내려받아 `firebase deploy --only functions` |

## 지역 자료 새로 받기 (선택, 1년에 한두 번)
지금 자료는 2025년 1월판이다. <https://db-ip.com/db/download/ip-to-city-lite> 에서 CSV를 받아 `node scripts/build-geo.js 받은파일.csv.gz` 를 실행하고 함수를 다시 배포한다.
통신사 본사 위치로만 잡히는 IP는 ‘알 수 없음’으로 둔다. 휴대폰 접속은 실제와 다른 지역으로 나올 수 있다.

## 공개 저장소에 둘 수 없는 화면 (소득계산기)
`income.html` 에는 내용이 없다. 로그인한 사람에게만 서버의 `content` 가 화면(HTML 한 파일)과 본인 정보(사번, 성명, 소속, 접속 IP)를 보낸다.
- 올리기: 로그인 관리자 → 명단 → **소득계산기 파일**. 관리자만 올릴 수 있고 900KB 까지다. Firestore 의 `content` 에 저장된다.
- 화면 파일은 `window.ME = {emp, name, org, ip}` 를 읽어 쓴다. **이 파일은 저장소에 올리지 않는다.**
- 처음 쓸 때는 서버를 다시 배포한 뒤 사이트를 올리고, 그다음 파일을 올린다.

## 시험 돌리기
```
cd firebase/functions
npm install
cp .secret.local.example .secret.local
npm test
```
Java 21 이상이 필요하다. 브라우저 시험은 모의 서버를 켜 둔 채 `node --test tests/auth/browser.js` (Playwright 필요).

## 지문·얼굴 인증(패스키)
- 첫 로그인 직후 안내 화면이나 ‘내 정보’에서 본인이 등록한다. 비밀번호를 잊으면 로그인 화면의 ‘비밀번호를 잊었어요’에서 바로 새로 만든다.
- 등록하지 않았거나 휴대폰을 바꾼 사람은 지금처럼 관리자에게 요청한다. 관리자가 초기화하면 등록한 인증도 지워진다.
- 사이트 주소에 묶인다. 주소를 옮기면 모두 다시 등록해야 한다.

## 파일
| 파일 | 하는 일 |
|---|---|
| `auth/auth-guard.js` | 앱에 붙이는 한 줄짜리 연결 코드 |
| `auth/login.html`, `profile.html`, `privacy.html`, `admin.html` | 로그인 / 내 정보 / 개인정보 안내 / 관리자 |
| `auth/auth-config.js`, `privacy-text.js` | 설정과 앱 목록 / 동의 문구 |
| `auth/auth-core.js`, `server-backend.js`, `demo-data.js` | 공통 엔진 / 서버 연결 / 체험용 가상 자료 |
| `auth/roster.js`, `stats.js`, `kr-map.js` | 명단 해석 / 통계 계산 / 지도 |
| `firebase/functions/` | 서버. 규칙은 `lib/service.js`, 자동 삭제는 `lib/cleanup.js`, 지역은 `lib/geo.js` |
