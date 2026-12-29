# 여러 앱이 함께 쓰는 로그인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 명단·계정·관리자 화면 하나를 같은 주소의 여러 앱이 함께 쓰는 로그인을 완성한다.

**Architecture:** 브라우저는 서버 함수 `api` 하나에 `{op, token, ...}` 를 보낸다. 규칙은 저장소와 분리된 `service.js` 에 두어 메모리 저장소로 시험하고, 같은 시험을 Firestore 모의 서버에서도 돌린다. 앱은 공용 `auth-guard.js` 를 불러 앱 이름만 넘긴다.

**Tech Stack:** 순수 HTML/JS(빌드 없음), Cloud Functions 2세대(Node 22), Firestore, `node:test`, Playwright

**Spec:** `docs/superpowers/specs/2026-12-29-shared-login-design.md`, `docs/login-handoff.md`

## Global Constraints
- 브랜치는 `claude/login-system`. `main` 과 학습 페이지는 승인 전까지 고치지 않는다.
- 공개 저장소다. 실제 명단, 휴대폰 번호, 비밀키, 회사 내부 자료를 커밋하지 않는다. 시험에는 `z00079` 같은 가상 사번만 쓴다.
- 허용 주소(CORS): `https://comdoctor76-droid.github.io`. 리전: `asia-northeast3`.
- 로그인 24시간. 5회 틀리면 15분 잠금. 첫 확인은 누적 15회면 관리자가 풀 때까지 잠금.
- IP 90일, 접속·학습 기록 400일. 날짜는 한국 시각.
- 비밀번호는 scrypt, 뒤 4자리는 `HMAC-SHA256(LAST4_KEY, emp + ':' + last4)`. 비밀키 `LAST4_KEY`, `SETUP_CODE` 는 Secret Manager.
- 화면 문구는 한국어. 디자인은 기존 `auth.css` 를 따른다.
- 체험 모드는 계속 동작해야 한다.
- 모의 서버는 `firebase-tools@14` 로 고정한다. 최신판은 Java 25가 필요하고 개발 환경은 Java 21이다.

## Review Focus
1. 두 기기에서 로그인한 사람을 차단하거나 초기화하면 두 기기 모두 다음 확인 때 로그아웃된다 → Task 1
2. 동시에 여러 번 틀려도 잠금 횟수를 빠져나가지 못한다 → Task 2
3. 서버가 잠시 끊기면 이미 로그인한 사람은 계속 쓰고, 로그인 화면은 연결 오류를 보여 준다 → Task 3
4. 학습 기록 동의를 거둔 뒤 늦게 도착한 기록은 저장되지 않는다 → Task 1
5. 하위 폴더나 `#카드` 주소에서 로그인해도 보던 자리로 돌아온다 → Task 4

## 파일
| 파일 | 맡는 일 |
|---|---|
| `firebase/functions/lib/service.js` | 로그인·관리자 규칙 전체. 저장소와 시각을 밖에서 받는다 |
| `firebase/functions/lib/store-memory.js` / `store-firestore.js` | 시험용 / 운영용 저장소 |
| `firebase/functions/lib/geo.js`, `scripts/build-geo.js` | IP → 시·도, 시·군·구 / 국내 대역만 뽑은 자료 만들기 |
| `firebase/functions/index.js` | HTTP 입구, CORS, 매일 정리. 예전 코드를 대신한다 |
| `auth/server-backend.js` | 화면이 부르는 함수를 서버 호출로 바꾼다 |
| `auth/auth-guard.js` | 모든 앱이 불러오는 한 줄짜리 연결 코드 |

---

### Task 1: 로그인 규칙 (service.js)

**Files:**
- Create: `firebase/functions/lib/service.js`, `firebase/functions/lib/store-memory.js`
- Test: `tests/auth/service.test.js`

**Interfaces:**
- Consumes: `auth/auth-core.js` 의 DemoBackend 와 같은 이름·결과·오류 문구
- Produces:
  - `createService({store, now: () => ms, last4Key, setupCode, locate: ip => ({sd, sgg})}) -> {call(op, token, args, ctx)}`. `ctx = {ip, ua}`
  - op: `verifyFirst{id,last4}`, `activate{ticket,pw,learn,ver}`, `login{id,pw}`, `logout`, `me`, `consent{learn,ver}`, `setLearn{on}`, `changePassword{cur,pw}`, `requestReset{id,name}`, `visit{app}`, `log{events:[{app,kind,page,title,at}]}`, `data{from,to}`, `listRequests`, `dropRequest{id}`, `importRoster{rows,block}`, `updateMember{id,patch}`, `setBlocked{id,on}`, `resetMember{id}`, `bootstrapAdmin{code,id,name,last4}`
  - `activate`, `login` 은 `{token, exp, member}` 를 준다. `member` 에 비밀번호·뒤 4자리 변환값은 절대 넣지 않는다.
  - 오류는 `Error` 에 `userMsg`, `code`(`locked|ticket|auth|forbidden|bad`)
  - store: `get(col,id)`, `set(col,id,obj)`, `del(col,id)`, `list(col,{field,from,to})`, `tx(fn)`. 컬렉션 `members, creds, sessions, fails, tickets, requests, days, totals, meta`
  - `days/{YYYY-MM-DD}_{emp}` = `{day, emp_id, visits:[{at,device,ip,sd,sgg,app}], acts:[{at,app,kind,page,title}]}`

- [ ] **Step 1: 실패하는 시험 쓰기.** 시각은 고정값을 넘겨 앞으로 돌린다. 시험 이름과 확인할 것:
  - `첫 로그인`: 명단 등록 → `verifyFirst` → `activate` → `me().emp_id === 'z00079'`
  - `틀린 뒤 4자리와 없는 사번은 같은 문구`: 두 `userMsg` 가 같다
  - `5회 틀리면 15분 잠금`: 5번째 `code === 'locked'`, 맞는 값도 거절, 15분 1초 뒤 성공
  - `첫 확인 누적 15회면 관리자 해제 전까지 잠금`: 24시간 뒤에도 `locked`, `resetMember` 뒤 성공
  - `24시간 뒤 만료`: 24시간 1초 뒤 `me` 가 `null`
  - `차단·초기화·비밀번호 변경은 다른 기기도 로그아웃`: 표 두 개를 만들고 둘 다 `me` 가 `null`. 비밀번호 변경은 바꾼 기기만 유지
  - `일반 사용자는 관리자 op 거절`: 관리자 op 8개를 돌며 `code === 'forbidden'`
  - `자기 역할은 못 바꾼다`: `importRoster`, `updateMember` 에 `role:'admin'` 을 넣어도 `member`
  - `비밀값이 응답에 없다`: 모든 응답의 JSON 에 `pw`, `l4`, `salt` 키가 없다
  - `동의 철회`: `setLearn(false)` 뒤 `acts` 비고 `sd,sgg` 빈 값, 이어서 보낸 `log` 는 저장 안 됨
  - `log 제한`: 하루 501번째는 버리고, `title` 200자, `kind` 는 `page|card|image` 만, `at` 은 서버 시각 기준 24시간 안만
  - `bootstrapAdmin 은 한 번만`: 두 번째는 `forbidden`, 틀린 코드도 `forbidden`
- [ ] **Step 2: 실패 확인.** `node --test tests/auth/service.test.js` → `Cannot find module`
- [ ] **Step 3: 구현.** 표는 `crypto.randomBytes(32)` 를 주고 저장소에는 SHA-256 값만 둔다. 비교는 `timingSafeEqual`. 틀린 횟수는 `store.tx` 안에서 올린다. 없는 사번에도 scrypt 를 한 번 돌려 걸리는 시간을 맞춘다.
- [ ] **Step 4: 통과 확인.** 같은 명령 → 전부 pass
- [ ] **Step 5: 커밋.** `로그인 서버 규칙과 시험 추가`

### Task 2: Firestore, HTTP 입구, 보안 규칙, 자동 삭제

**Files:**
- Create: `firebase/functions/lib/store-firestore.js`, `firebase/functions/lib/cleanup.js`, `tests/auth/emulator.test.js`
- Modify: `firebase/functions/index.js`(새로 씀), `firebase/functions/package.json`(Node 22), `firebase/firestore.rules`, `firebase/firebase.json`

**Interfaces:**
- Consumes: Task 1의 `createService` 와 store 규격
- Produces: `POST /api` 본문 `{op, token, args}`, 응답 `{ok:true, result}` 또는 `{ok:false, code, msg}`. `cleanup(store, now)`. 매일 04:10 한국 시각에 실행

- [ ] **Step 1: 실패하는 시험 쓰기.** Task 1의 시험을 `storeFactory` 를 받는 함수로 묶어 두 저장소에서 돌린다. 추가 시험:
  - `동시에 10번 틀려도 5회에서 잠김`: `Promise.all` 10건 뒤 맞는 비밀번호가 `locked`
  - `브라우저 직접 접근 거절`: 로그인하지 않은 REST 읽기·쓰기가 모든 컬렉션에서 403
  - `다른 주소의 요청 거절`: `Origin: https://example.com` 이면 403, 허용 주소면 CORS 머리글이 온다
  - `자동 삭제`: 91일 된 방문의 `ip` 가 빈 값, 401일 된 `days` 문서가 사라지고 `totals/{day}` 에 합계만 남음, 만료된 `sessions`·`tickets` 와 차단된 지 30일 지난 명단 삭제
- [ ] **Step 2: 실패 확인.** `npx firebase-tools@14 emulators:exec --only firestore,functions --project demo-login "node --test tests/auth/"`
- [ ] **Step 3: 구현.** 규칙은 `match /{d=**} { allow read, write: if false; }` 하나. 예상하지 못한 오류는 자세한 내용 없이 `처리하지 못했습니다. 잠시 후 다시 시도해 주세요.` 만 보내고, 로그에는 사번과 입력값을 남기지 않는다. 본문은 2MB까지. 명단은 400건씩 나누어 저장한다.
- [ ] **Step 4: 통과 확인.** 같은 명령 → 전부 pass
- [ ] **Step 5: 커밋.** `Firestore 저장소, 서버 입구, 보안 규칙, 자동 삭제 추가`

### Task 3: 화면을 서버에 연결

**Files:**
- Create: `auth/server-backend.js`, `tests/auth/flow.spec.js`
- Modify: `auth/auth-core.js`(`B()` 와 세션), `auth/auth-config.js`, `auth/login.html`, `auth/admin.html`, `auth/profile.html`

**Interfaces:**
- Consumes: Task 2의 `POST /api`
- Produces: `AUTH_CONFIG = {mode:'demo'|'server', api:'', sessionHours:24, home:'test.html'}`. `ServerBackend(config)` 는 DemoBackend 와 같은 함수를 갖는다(체험 전용 둘 제외). 세션 객체에 `token` 추가. 관리자 `data(from,to)`

- [ ] **Step 1: 실패하는 시험 쓰기.** Playwright, 모의 서버 기준:
  - `첫 로그인부터 내 정보까지`, `관리자가 명단을 올리고 차단·초기화`, `비밀번호 변경`
  - `체험 모드 전체 흐름`: 서버 없이 첫 로그인과 관리자 화면
  - `서버 끊김`: 로그인 화면에 `서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.`, 이미 로그인한 `test.html` 은 그대로 열림
- [ ] **Step 2: 실패 확인.** `npx playwright test tests/auth/flow.spec.js --trace off`
- [ ] **Step 3: 구현.** `fetch` 로 보내고 `code:'auth'` 면 세션을 지운다. 관리자 화면은 고른 기간과 바로 앞 기간만 불러온다. 공개 파일인 `auth-config.js` 에서 관리자 사번과 이름을 빼고 체험용 가상 관리자 `z99999` 로 바꾼다. 관리자 최초 만들기는 `admin.html?setup=1` 에서 비밀코드를 받는다.
- [ ] **Step 4: 통과 확인.** 같은 명령과 `node --test tests/auth/roster-stats.test.js`
- [ ] **Step 5: 커밋.** `로그인·관리자 화면을 서버에 연결`

### Task 4: 여러 앱에 붙이는 연결 코드와 앱별 통계

**Files:**
- Modify: `auth/auth-guard.js`, `auth/auth-core.js`, `auth/stats.js`, `auth/admin.html`, `auth/login.html`, `auth/profile.html`, `auth/privacy-text.js`, `auth/demo-data.js`
- Create: `tests/auth/fixtures/other-app/index.html`, `tests/auth/fixtures/other-app/sub/page.html`
- Test: `tests/auth/roster-stats.test.js`, `tests/auth/flow.spec.js`

**Interfaces:**
- Consumes: Task 3의 세션과 `log`, `visit`
- Produces:
  - `<script src="/Self-Directed-Learning/auth/auth-guard.js" data-app="heart-chop" data-name="앱 이름"></script>` 한 줄. 필요한 나머지 파일은 스스로 불러온다
  - `window.AUTH_GUARD.log(kind, title)`, `window.AUTH_GUARD.user() -> {emp, name, role}`
  - `AUTH_CONFIG.apps = {'self-learning': '스스로 학습하기'}`. 앱을 붙일 때 한 줄씩 추가
  - `STATS.calc(D, from, to, unit, app?)`. 결과에 `app: [{k, visits, visitors, cards}]` 추가

- [ ] **Step 1: 실패하는 시험 쓰기.**
  - 단위: `앱을 고르면 그 앱 기록만 센다`, `앱을 고르지 않으면 전체`, `app 이 없는 옛 기록은 self-learning`
  - 브라우저: `한 앱에서 로그인하면 다른 앱도 열린다`, `한 앱에서 로그아웃하면 다른 앱도 다시 로그인`, `하위 폴더와 #카드 주소로 돌아온다`, `앱마다 하루 첫 방문을 하나씩 남긴다`, `관리자가 앱별 통계를 고른다`
- [ ] **Step 2: 실패 확인.** Task 3의 두 명령
- [ ] **Step 3: 구현.** 앱 이름표(`.auth-chip`)는 `.hero` 가 없는 앱에서는 오른쪽 위 작은 단추로 보인다. `OM/OI/OMSIB` 감싸기는 `self-learning` 에서만 한다. `visitDay` 는 앱별로 기억한다. 로그인 화면 제목은 들어온 앱 이름을 쓰되 `AUTH_CONFIG.apps` 에 있는 이름만 쓴다. 관리자 이용 통계 위에 앱 고르기를 둔다.
- [ ] **Step 4: 동의 문구 수정.** `ver` 를 `2026-12-29-초안` 으로 올린다. `base` 와 `learn` 의 수집 항목에 `이용한 앱` 을 넣고, `more` 맨 앞에 `['함께 쓰는 앱', '이 계정은 관리자가 운영하는 학습 앱들에서 함께 쓰며, 같은 명단과 기록을 사용합니다.']` 를 넣는다. `abroad` 항목은 남기고 `[확인 필요: 로그인 처리를 서울 리전 서버로 바꾸어 이 항목이 필요한지]` 를 붙인다. `more` 의 브라우저 저장 항목에 `로그인 표` 를 더한다.
- [ ] **Step 5: 통과 확인 후 화면 점검.** PC와 휴대폰 크기에서 로그인·관리자·내 정보를 찍어 본다
- [ ] **Step 6: 커밋.** `여러 앱에 붙이는 연결 코드와 앱별 통계 추가`

### Task 5: 접속 지역 변환

**Files:**
- Create: `firebase/functions/lib/geo.js`, `scripts/build-geo.js`, `tests/auth/geo.test.js`
- Modify: `firebase/functions/index.js`, `.gitignore`(`firebase/functions/data/`), `auth/privacy.html`(DB-IP 출처 링크)

**Interfaces:**
- Consumes: `auth/kr-map.js` 의 시·도와 시·군·구 이름
- Produces: `createLocator(ranges) -> ip => ({sd, sgg})`. 모르면 두 값 모두 `''`. `node scripts/build-geo.js <dbip-city-lite.csv.gz>` 가 `firebase/functions/data/kr-geo.json` 을 만든다

- [ ] **Step 1: 실패하는 시험 쓰기.** `대역의 처음·끝·바로 밖`, `IPv6`, `국외와 사설 IP는 빈 값`, `시·군·구를 모르면 시·도만`, `나오는 이름은 모두 kr-map 에 있다`, `자료 파일이 없으면 모두 빈 값`. 가상 대역으로 시험한다.
- [ ] **Step 2: 실패 확인.** `node --test tests/auth/geo.test.js`
- [ ] **Step 3: 구현.** 정렬된 대역을 이진 탐색한다. 학습 기록에 동의한 사람만 변환한다.
- [ ] **Step 4: 통과 확인.** 같은 명령
- [ ] **Step 5: 커밋.** `IP를 시·군·구로 바꾸는 기능 추가`

### Task 6: 준비 안내서와 마지막 점검

**Files:**
- Modify: `auth/SETUP.md`, `docs/login-handoff.md`

- [ ] **Step 1: 안내서 쓰기.** 개발을 모르는 사람이 따라 할 수 있게 쓴다: Firebase 프로젝트 만들기(서울, Blaze, 예산 알림), 비밀키 두 개 등록, 지역 자료 만들기, 배포, 관리자 만들기, 가상 계정 시험, 실제 명단 올리기, 다른 앱에 한 줄 붙이기, 문제가 생겼을 때 되돌리기
- [ ] **Step 2: 전체 시험.** Task 2, 3의 명령을 모두 다시 돌린다 → 전부 pass
- [ ] **Step 3: 개인정보 점검.** `git diff origin/main --stat` 과 새 파일에서 실제 이름, 전화번호, 비밀키가 없는지 확인한다
- [ ] **Step 4: 커밋과 푸시.** `로그인 준비 안내서 정리`

## 이 계획에 없는 것
Firebase 프로젝트 만들기와 결제 설정은 사용자가 한다. 학습 페이지와 다른 앱에 붙이고 `main` 에 반영하는 일은 가상 계정 시험을 마치고 따로 승인받는다.
