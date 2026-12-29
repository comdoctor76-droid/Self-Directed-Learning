/* ═══════════════════════════════════════════════════════════════
   stats.js — 이용 통계 계산 (화면과 무관한 순수 계산, node 시험 가능)
   입력: members, visits[{emp_id,at,device,sd,sgg,app}], activity[{emp_id,at,kind,page,title,app}], from/to = 'YYYY-MM-DD'(한국 날짜)
   · 방문 = 로그인했거나 그날 처음 들어온 기록 1건. 관리자 계정은 모든 통계에서 뺀다.
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var DAY = 86400000, KST = 9 * 3600000;
  function k(iso) { return new Date(new Date(iso).getTime() + KST); }            /* getUTC* 로 읽으면 한국 시각 */
  function day(iso) { return k(iso).toISOString().slice(0, 10); }
  function add(d, n) { return new Date(new Date(d + 'T00:00:00Z').getTime() + n * DAY).toISOString().slice(0, 10); }
  function span(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / DAY) + 1; }
  function bucket(d, unit) {
    if (unit === 'month') return d.slice(0, 7);
    if (unit === 'week') { var w = new Date(d + 'T00:00:00Z').getUTCDay(); return add(d, -((w + 6) % 7)); }   /* 월요일 시작 */
    return d;
  }
  function inc(o, key, n) { o[key] = (o[key] || 0) + (n || 1); }
  function top(o) { return Object.keys(o).map(function (x) { return { k: x, n: o[x] }; }).sort(function (a, b) { return b.n - a.n || (a.k < b.k ? -1 : 1); }); }
  function size(o) { return Object.keys(o).length; }

  function map() { return Object.create(null); }          /* 이름에 constructor 같은 값이 와도 안전하다 */
  function appOf(x) { return x.app || 'self-learning'; }
  /* only: 앱 하나만 볼 때 그 앱 이름. 앱별 표(app)는 언제나 전체 앱을 센다 */
  function calc(D, from, to, unit, only) {
    var admin = map(), mem = map();
    D.members.forEach(function (m) { if (m.role === 'admin') admin[m.emp_id] = 1; else mem[m.emp_id] = m; });
    function pick(list) { return list.filter(function (x) { if (admin[x.emp_id]) return false; var d = day(x.at); return d >= from && d <= to; }); }
    var V = pick(D.visits), A = pick(D.activity), apps = map();
    function ap(x) { var p = appOf(x); return apps[p] || (apps[p] = { k: p, visits: 0, users: map(), cards: 0 }); }
    V.forEach(function (v) { var p = ap(v); p.visits++; p.users[v.emp_id] = 1; });
    A.forEach(function (x) { if (x.kind === 'card') ap(x).cards++; });
    if (only) { V = V.filter(function (x) { return appOf(x) === only; }); A = A.filter(function (x) { return appOf(x) === only; }); }
    var users = map(), series = map(), hours = [], week = [], dev = map(), card = map(), page = map(), sd = map(), sgg = map(), noloc = 0, i;
    for (i = 0; i < 24; i++) hours.push(0);
    for (i = 0; i < 7; i++) week.push({ n: 0, days: 0 });
    for (var d = from; d <= to; d = add(d, 1)) {
      var b = bucket(d, unit); if (!series[b]) series[b] = { k: b, visits: 0, users: map(), cards: 0 };
      week[new Date(d + 'T00:00:00Z').getUTCDay()].days++;
    }
    function u(id) { return users[id] || (users[id] = { emp_id: id, visits: 0, cards: 0, pages: 0, last: '' }); }
    V.forEach(function (v) {
      var dd = day(v.at), s = series[bucket(dd, unit)], x = u(v.emp_id);
      s.visits++; s.users[v.emp_id] = 1; x.visits++; if (v.at > x.last) x.last = v.at;
      hours[k(v.at).getUTCHours()]++; week[k(v.at).getUTCDay()].n++; inc(dev, v.device || '알 수 없음');
      if (v.sd) { (sd[v.sd] = sd[v.sd] || { visits: 0, users: map() }).visits++; sd[v.sd].users[v.emp_id] = 1;
        if (v.sgg) { var g = v.sd + '|' + v.sgg; (sgg[g] = sgg[g] || { visits: 0, users: map() }).visits++; sgg[g].users[v.emp_id] = 1; } }
      else noloc++;
    });
    A.forEach(function (a) {
      var x = u(a.emp_id), s = series[bucket(day(a.at), unit)]; if (a.at > x.last) x.last = a.at;
      if (a.kind === 'card') { x.cards++; s.cards++; inc(card, a.title + '\u0001' + a.page); }
      if (a.kind === 'page') { x.pages++; inc(page, a.page); }
    });
    function org(f) {
      var o = map();
      Object.keys(mem).forEach(function (id) { var m = mem[id]; if (m.blocked) return; var g = m[f] || '(미입력)'; o[g] = o[g] || { k: g, total: 0, used: 0, visits: 0 }; o[g].total++; if (users[id] && users[id].visits) { o[g].used++; o[g].visits += users[id].visits; } });
      return Object.keys(o).map(function (g) { o[g].rate = o[g].used / o[g].total; return o[g]; }).sort(function (a, b) { return b.rate - a.rate || b.visits - a.visits; });
    }
    function loc(o) { return Object.keys(o).map(function (x) { return { k: x, visits: o[x].visits, users: size(o[x].users) }; }).sort(function (a, b) { return b.visits - a.visits; }); }
    var active = Object.keys(mem).filter(function (id) { return !mem[id].blocked; });
    var ul = Object.keys(users).map(function (id) { return users[id]; }).sort(function (a, b) { return b.visits - a.visits || b.cards - a.cards || (a.emp_id < b.emp_id ? -1 : 1); });
    var used = active.filter(function (id) { return users[id] && users[id].visits; }).length;
    return {
      from: from, to: to, unit: unit, days: span(from, to),
      kpi: { visitors: ul.filter(function (x) { return x.visits; }).length, visits: V.length, cards: ul.reduce(function (s, x) { return s + x.cards; }, 0), total: active.length, used: used, rate: active.length ? used / active.length : 0 },
      series: Object.keys(series).sort().map(function (b) { var s = series[b]; return { k: b, visits: s.visits, visitors: size(s.users), cards: s.cards }; }),
      hours: hours, week: week.map(function (w) { return w.days ? w.n / w.days : 0; }),
      app: Object.keys(apps).map(function (p) { var x = apps[p]; return { k: p, visits: x.visits, visitors: size(x.users), cards: x.cards }; }).sort(function (a, b) { return b.visits - a.visits || (a.k < b.k ? -1 : 1); }),
      device: top(dev), card: top(card).map(function (x) { var p = x.k.split('\u0001'); return { title: p[0], page: p[1], n: x.n }; }), page: top(page),
      region: org('region'), team: org('team'), sd: loc(sd), sgg: loc(sgg), noloc: noloc, users: ul,
      noLearn: active.filter(function (id) { return mem[id].consent_at && !mem[id].learn; }).length
    };
  }
  var api = { calc: calc, day: day, add: add, span: span, bucket: bucket };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.STATS = api;
})(this);
