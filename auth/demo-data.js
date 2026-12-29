/* demo-data.js — 체험 모드용 가상 명단과 기록. 모두 지어낸 값이며 실제 플래너 정보가 아니다.
   IP는 문서 예시용으로 비워 둔 대역(192.0.2.x, 198.51.100.x, 203.0.113.x)만 쓴다. */
(function (root) {
  'use strict';
  function make(today) {
    var seed = 20270101; function R() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
    function P(a) { return a[Math.floor(R() * a.length)]; }
    function W(a) { var s = a.reduce(function (t, x) { return t + x[1]; }, 0), r = R() * s; for (var i = 0; i < a.length; i++) { r -= a[i][1]; if (r < 0) return a[i][0]; } return a[0][0]; }
    var ORG = [['시험1지역단', '빛고을교육팀', ['무등', '상무', '첨단']], ['시험1지역단', '남도교육팀', ['순천', '여수']], ['시험2지역단', '온고을교육팀', ['전주', '익산']], ['시험2지역단', '한라교육팀', ['제주']]];
    var LOC = { '무등': ['전남광주', '동구'], '상무': ['전남광주', '서구'], '첨단': ['전남광주', '광산구'], '순천': ['전남광주', '순천시'], '여수': ['전남광주', '여수시'], '전주': ['전북', '전주시'], '익산': ['전북', '익산시'], '제주': ['제주', '제주시'] };
    var FAR = [['서울', '강남구'], ['서울', '중구'], ['경기', '성남시'], ['대전', '서구'], ['전남광주', '목포시'], ['전북', '군산시'], ['부산', '해운대구'], ['서울', '종로구']];
    var CARD = [['3세대 · 면역관문억제제', 'cancer-guide.html', 9], ['2세대 · 표적항암제', 'cancer-guide.html', 8], ['1세대 · 세포독성 항암제', 'cancer-guide.html', 5], ['재정적 독성 (Financial Toxicity)', 'cancer-guide.html', 7],
      ['바르부르크 효과 (Warburg Effect)', 'cancer-guide.html', 2], ['시험 카드: 영수증에서 비급여 찾기', 'receipt-guide.html', 8], ['시험 카드: 본인부담상한제', 'receipt-guide.html', 6], ['시험 카드: 산정특례', 'priority-guide.html', 6],
      ['시험 카드: 중증질환과 보험', 'priority-guide.html', 4], ['시험 카드: 손실 회피', 'bias-guide.html', 4], ['시험 카드: 특약 나열의 문제', 'sales-guide.html', 3], ['시험 카드: 당기순이익', 'corporate-guide.html', 2]].map(function (c) { return [c, c[2]]; });
    var members = [], n = 0;
    ORG.forEach(function (o, oi) { o[2].forEach(function (b, bi) { for (var i = 0; i < 8; i++) { n++;
      members.push({ emp_id: 'z' + ('0000' + n).slice(-4) + '9', name: '시험플래너' + ('0' + n).slice(-2), region: o[0], team: o[1], branch: b + '지점', team_code: 'T' + (oi + 1) + (bi + 1) + (i % 3 + 1), month: String(1 + Math.floor(R() * 60)),
        role: 'member', last4: ('0000' + n).slice(-4), w: R() * R(), first: Math.floor(R() * 70) }); } }); });
    var visits = [], acts = [], base = new Date(today + 'T00:00:00+09:00').getTime();
    members.forEach(function (m, i) {
      if (i % 7 === 6) return;                          /* 아직 한 번도 로그인하지 않은 사람 */
      m.active = true; m.learn = i % 9 !== 4;          /* 일부는 선택 항목에 동의하지 않음 */
      m.consent_at = new Date(base - (89 - m.first) * 86400000 + 32400000).toISOString();
      for (var d = 89 - m.first; d >= 0; d--) {
        var t0 = base - d * 86400000, wd = new Date(t0 + 32400000).getUTCDay(), p = (0.06 + m.w * 0.75) * (wd === 0 ? .15 : wd === 6 ? .3 : 1);
        if (d !== 89 - m.first && R() > p) continue;
        var hr = W([[8, 5], [9, 14], [10, 12], [11, 8], [12, 5], [13, 7], [14, 9], [15, 8], [16, 7], [17, 5], [19, 4], [20, 6], [21, 6], [22, 3], [23, 1], [7, 2]]);
        var t = t0 + hr * 3600000 + Math.floor(R() * 3000000), dev = W([['안드로이드', 48], ['아이폰', 22], ['Windows PC', 24], ['태블릿', 6]]);
        if (t > Date.now()) continue;
        var L = R() < .82 ? LOC[m.branch.replace('지점', '')] : P(FAR), un = R() < .07;
        visits.push({ emp_id: m.emp_id, at: new Date(t).toISOString(), device: dev, ip: P(['192.0.2.', '198.51.100.', '203.0.113.']) + (1 + Math.floor(R() * 254)), sd: m.learn && !un ? L[0] : '', sgg: m.learn && !un ? L[1] : '', app: 'self-learning' });
        if (n++ % 5 === 0) { visits.push(Object.assign({}, visits[visits.length - 1], { at: new Date(t + 1000).toISOString(), app: 'demo-app' })); if (m.learn) acts.push({ emp_id: m.emp_id, at: new Date(t + 2000).toISOString(), kind: 'card', page: 'demo-app/index.html', title: '시험 카드: 다른 앱', app: 'demo-app' }); }
        if (!m.learn) continue;
        var c = 1 + Math.floor(R() * 4), pages = {};
        while (c--) { var x = W(CARD); t += 60000 + Math.floor(R() * 240000);
          if (!pages[x[1]]) { pages[x[1]] = 1; acts.push({ emp_id: m.emp_id, at: new Date(t - 30000).toISOString(), kind: 'page', page: x[1], title: '', app: 'self-learning' }); }
          acts.push({ emp_id: m.emp_id, at: new Date(t).toISOString(), kind: 'card', page: x[1], title: x[0], app: 'self-learning' }); }
      }
    });
    return { members: members, visits: visits, activity: acts };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { make: make }; else root.DEMO_DATA = { make: make };
})(this);
