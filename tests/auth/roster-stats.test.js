// 실행: node --test tests/auth/   (모두 가상 자료)
const t = require('node:test'), a = require('node:assert/strict');
const R = require('../../auth/roster.js'), S = require('../../auth/stats.js');
const HEAD = '지역_단명\t지_원교육팀명\t지_점명\t지점코드\t팀코드\t차월\t사번\t성명\t대리점명\t연령\t성별\t휴대폰\t팀장자격\t팀장경력차월';
const row = (id, name, ph, m = '3') => ['가지역단', '나팀', '다지점', 'X1', 'T1', m, id, name, '비밀대리점', '77', '비밀성별', ph, '팀장 TC팀장', '5 개월'].join('\t');
t('붙여넣기: 밑줄 머리글, 빈 줄, 공백 이름, 제외 열', () => {
  const r = R.parse(R.fromText([HEAD, '\t \t', row('AB12C3', 'Kim Test  One', '010-0000-1234'), row('123456', '시험이', '01000005678'), ''].join('\r\n')));
  a.equal(r.fatal, undefined); a.equal(r.rows.length, 2);
  a.deepEqual(r.rows[0], { region: '가지역단', team: '나팀', branch: '다지점', team_code: 'T1', month: '3', emp_id: 'ab12c3', name: 'Kim Test One' });
  const j = JSON.stringify(r.rows); for (const x of ['비밀', '77', 'TC팀장', '개월', 'X1', '0100000']) a.ok(!j.includes(x), x);
  a.deepEqual(r.dropped, ['지점코드', '대리점명', '연령', '성별', '휴대폰', '팀장자격', '팀장경력차월']);
});
t('오류 줄: 중복, 형식, 성명 없음 / 앞자리 0 보정 / 휴대폰은 받지 않는다', () => {
  const r = R.parse(R.fromText([HEAD, row('111111', '가', '01000001111'), row('111111', '나', ''), row('12', '다', ''), row('222222', ' ', ''), row('333333', '라', ' '), row('44444', '마', 1000001111)].join('\n')));
  a.equal(r.rows.length, 3); a.equal(r.errors.length, 3); a.equal(r.rows[2].emp_id, '044444'); a.equal(r.warnings.length, 1); a.ok(!JSON.stringify(r.rows).includes('0100000'));
});
t('머리글 누락', () => { a.match(R.parse([['가', '나']]).fatal, /머리글/); a.match(R.parse([['사번', '성명'], ['111111', '가']]).fatal, /지역단/); });
t('직원 명단(성명, 사번, 본부): 본부는 지역단으로, 3으로 시작하면 직원', () => {
  const r = R.parse([['성명', '사번', '본부'], ['시험직원', 312345, '개인마케팅교육본부'], [null, null, null]]);
  a.deepEqual(r.rows, [{ region: '개인마케팅교육본부', emp_id: '312345', name: '시험직원' }]); a.deepEqual(r.errors, []);
  a.equal(R.kind('312345'), '직원'); a.equal(R.kind('z00079'), '플래너'); a.equal(R.kind('712345'), '플래너');
  const m = (id, x) => Object.assign({ emp_id: id, role: 'member', name: '시험직원', region: '개인마케팅교육본부', branch: '어떤지점' }, x);
  const d = R.diff(r.rows, [m('312345'), m('399999'), m('z00079')], r.skipped);
  a.equal(d.same.length, 1); a.deepEqual(d.missing.map(x => x.emp_id), ['399999']);      /* 플래너는 빠진 사람이 아니다 */
});
t('비교: 신규·변경·빠짐, 관리자는 제외', () => {
  const o = { region: 'a', team: 'b', branch: 'c', team_code: 'd', month: '1', name: 'n' };
  const d = R.diff([{ ...o, emp_id: '000001', month: '2' }, { ...o, emp_id: '000002' }], [{ ...o, emp_id: '000001', role: 'member' }, { ...o, emp_id: '000003', role: 'member' }, { emp_id: '313766', role: 'admin' }]);
  a.deepEqual(d.change[0].what, ['차월']); a.equal(d.add.length, 1); a.deepEqual(d.missing.map(x => x.emp_id), ['000003']);
});
t('통계: 손계산과 비교 (한국 시각 경계, 관리자·막힌 사람 제외)', () => {
  const members = [{ emp_id: 'a', role: 'member', region: 'R1', team: 'T1' }, { emp_id: 'b', role: 'member', region: 'R1', team: 'T2' }, { emp_id: 'c', role: 'member', region: 'R2', team: 'T3' }, { emp_id: 'd', role: 'member', region: 'R2', team: 'T3', blocked: true }, { emp_id: 'z', role: 'admin' }];
  const visits = [
    { emp_id: 'a', at: '2027-01-03T15:30:00Z', device: 'P', sd: '제주', sgg: '제주시' },   // 한국 1/4(월) 00:30
    { emp_id: 'a', at: '2027-01-05T00:10:00Z', device: 'P', sd: '제주', sgg: '제주시' },   // 1/5(화) 09:10
    { emp_id: 'b', at: '2027-01-05T14:59:00Z', device: 'M' },                              // 1/5 23:59
    { emp_id: 'b', at: '2027-01-05T15:00:00Z', device: 'M' },                              // 1/6 → 기간 밖
    { emp_id: 'z', at: '2027-01-05T01:00:00Z', device: 'P' }];
  const activity = [{ emp_id: 'a', at: '2027-01-05T00:11:00Z', kind: 'card', page: 'p', title: 'x' }, { emp_id: 'a', at: '2027-01-05T00:12:00Z', kind: 'page', page: 'p' }];
  const s = S.calc({ members, visits, activity }, '2027-01-04', '2027-01-05', 'day');
  a.deepEqual(s.kpi, { visitors: 2, visits: 3, cards: 1, total: 3, used: 2, rate: 2 / 3 });
  a.deepEqual(s.series, [{ k: '2027-01-04', visits: 1, visitors: 1, cards: 0 }, { k: '2027-01-05', visits: 2, visitors: 2, cards: 1 }]);
  a.equal(s.hours[0], 1); a.equal(s.hours[9], 1); a.equal(s.hours[23], 1); a.equal(s.week[1], 1); a.equal(s.week[2], 2);
  a.deepEqual(s.region.map(x => [x.k, x.used, x.total]), [['R1', 2, 2], ['R2', 0, 1]]);
  a.deepEqual(s.sd, [{ k: '제주', visits: 2, users: 1 }]); a.equal(s.noloc, 1);
  a.equal(S.bucket('2027-01-10', 'week'), '2027-01-04');
});
t('지도: 16개 시·도, 데모 지역 이름이 모두 지도에 있다', () => {
  global.window = {}; require('../../auth/kr-map.js'); const M = global.window.KR_MAP;
  a.equal(Object.keys(M.sd).length, 16);
  for (const v of require('../../auth/demo-data.js').make('2027-01-05').visits) if (v.sd) a.ok(M.sgg[v.sd][v.sgg], v.sd + v.sgg);
});

t('앱별 통계: 고르면 그 앱만, 안 고르면 전체, 앱 이름이 없는 옛 기록은 self-learning', () => {
  const at = '2027-03-02T01:00:00Z', m = id => ({ emp_id: id, role: 'member' });
  const D = { members: [m('z00079'), m('z00089')], visits: [{ emp_id: 'z00079', at }, { emp_id: 'z00079', at, app: 'demo-app' }, { emp_id: 'z00089', at, app: 'demo-app' }],
    activity: [{ emp_id: 'z00079', at, kind: 'card', page: 'a', title: 't', app: 'demo-app' }] };
  const all = S.calc(D, '2027-03-02', '2027-03-02', 'day'), one = S.calc(D, '2027-03-02', '2027-03-02', 'day', 'demo-app'), old = S.calc(D, '2027-03-02', '2027-03-02', 'day', 'self-learning');
  a.equal(all.kpi.visits, 3); a.equal(one.kpi.visits, 2); a.equal(one.kpi.cards, 1); a.equal(old.kpi.visits, 1); a.equal(old.kpi.cards, 0);
  const apps = [{ k: 'demo-app', visits: 2, visitors: 2, cards: 1 }, { k: 'self-learning', visits: 1, visitors: 1, cards: 0 }];
  a.deepEqual(all.app, apps); a.deepEqual(one.app, apps);
});

t('앱·페이지 이름에 이상한 값이 와도 통계가 멈추지 않는다', () => {
  const at = '2027-03-02T01:00:00Z', D = { members: [{ emp_id: 'z00079', role: 'member' }], visits: [{ emp_id: 'z00079', at, app: 'constructor' }], activity: [{ emp_id: 'z00079', at, kind: 'page', page: 'constructor', title: '', app: 'constructor' }] };
  const r = S.calc(D, '2027-03-02', '2027-03-02', 'day');
  a.deepEqual(r.app, [{ k: 'constructor', visits: 1, visitors: 1, cards: 0 }]); a.deepEqual(r.page, [{ k: 'constructor', n: 1 }]);
});
t('전화번호가 잘못된 줄의 사람은 빠진 사람으로 보지 않는다', () => {
  const r = R.parse(R.fromText([HEAD, row('111111', '가', '01000001111'), row('222222', ' ', ''), row('??', '다', '01000003333')].join('\n')));
  const m = id => ({ emp_id: id, role: 'member', name: 'x' }), d = R.diff(r.rows, [m('111111'), m('222222'), m('144444')], r.skipped);
  a.deepEqual(d.missing.map(x => x.emp_id), ['144444']); a.equal(r.unread, 1);
});

t('관리자 사번의 소속이 바뀌면 변경으로 보여 준다(성명은 바꾸지 않는다)', () => {
  const o = R.parse(R.fromText([HEAD, row('111111', '새 이름', '01000001111')].join('\n'))).rows[0];
  const d = R.diff([o], [{ emp_id: '111111', role: 'admin', name: '관리자', region: '', team: '', branch: '', team_code: '', month: '' }]);
  a.equal(d.change.length, 1); a.ok(!d.change[0].what.includes('성명')); a.ok(d.change[0].what.includes('지역단')); a.equal(d.missing.length, 0);
});
