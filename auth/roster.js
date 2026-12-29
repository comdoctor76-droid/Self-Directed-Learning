/* ═══════════════════════════════════════════════════════════════
   roster.js — 플래너 명단 해석 (엑셀 파일 또는 엑셀에서 복사한 내용)
   · 사번, 성명, 소속만 꺼낸다. 휴대폰 번호를 포함한 나머지 열은 읽는 즉시 버린다.
   · 브라우저와 node(시험) 양쪽에서 쓴다.
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var FIELDS = [['region', '지역단'], ['team', '지원교육팀'], ['branch', '지점'], ['team_code', '팀코드'], ['month', '차월'], ['emp_id', '사번'], ['name', '성명']];
  var HEAD = {
    region: ['지역단명', '지역단', '본부'], team: ['지원교육팀명', '지원교육팀'], branch: ['지점명', '지점'], team_code: ['팀코드'], month: ['차월'],
    emp_id: ['사번', '사원번호'], name: ['성명', '이름']
  };
  /* 3으로 시작하는 사번은 직원이다 */
  function kind(id) { return /^3\d{5}$/.test(id) ? '직원' : '플래너'; }
  function clean(x) { return String(x == null ? '' : x).replace(/[\u00a0\u200b\ufeff]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function headKey(x) {
    var t = clean(x).replace(/[^가-힣a-zA-Z0-9]/g, '');
    for (var k in HEAD) if (HEAD[k].indexOf(t) >= 0) return k;
    return null;
  }
  /* 엑셀에서 복사한 내용: 칸은 탭으로 나뉘고, 줄바꿈이 든 칸은 큰따옴표로 묶인다 */
  function fromText(t) {
    var rows = [], row = [], cell = '', q = false; t = String(t || '').replace(/\r\n?/g, '\n');
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows;
  }
  function parse(rows) {
    /* skipped: 사번은 읽었지만 등록하지 못한 사람, unread: 사번도 읽지 못한 줄 수 */
    var out = { rows: [], errors: [], warnings: [], dropped: [], skipped: [], unread: 0 }, h = -1, col = {};
    for (var i = 0; i < Math.min(rows.length, 15) && h < 0; i++) {
      var m = {}; (rows[i] || []).forEach(function (x, j) { var k = headKey(x); if (k && m[k] === undefined) m[k] = j; });
      if (m.emp_id !== undefined && m.name !== undefined) { h = i; col = m; }
    }
    if (h < 0) { out.fatal = '머리글 줄을 찾지 못했습니다. ‘사번’과 ‘성명’이 있는 줄까지 함께 넣어 주세요.'; return out; }
    var miss = FIELDS.filter(function (f) { return f[0] === 'region' && col.region === undefined; }).map(function (f) { return f[1]; });
    if (miss.length) { out.fatal = '머리글에 ' + miss.join(', ') + ' 열이 없습니다.'; return out; }
    rows[h].forEach(function (x) { if (clean(x) && !headKey(x)) out.dropped.push(clean(x)); });
    var seen = {};
    for (var r = h + 1; r < rows.length; r++) {
      var src = rows[r] || [], line = (r + 1) + '번째 줄';
      if (!src.some(function (x) { return clean(x); })) continue;
      var o = {}; FIELDS.forEach(function (f) { if (col[f[0]] !== undefined) o[f[0]] = clean(src[col[f[0]]]); });
      var id = o.emp_id.replace(/\.0+$/, '').toLowerCase();
      if (/^\d{3,5}$/.test(id)) { out.warnings.push(line + ': 사번 ' + id + ' 앞에 0을 붙였습니다.'); id = ('000000' + id).slice(-6); }
      if (!/^[0-9a-z]{6}$/.test(id)) { out.errors.push(line + ': 사번이 6자리가 아닙니다.'); out.unread++; continue; }
      if (!o.name) { out.errors.push(line + ': 성명이 비어 있습니다.'); out.skipped.push(id); continue; }
      if (seen[id]) { out.errors.push(line + ': 사번 ' + id + '이(가) ' + seen[id] + '번째 줄과 겹칩니다.'); continue; }
      seen[id] = r + 1; o.emp_id = id; if (o.month !== undefined) o.month = o.month.replace(/\.0+$/, '');
      out.rows.push(o);
    }
    if (!out.rows.length && !out.errors.length) out.fatal = '머리글 아래에 명단이 없습니다.';
    return out;
  }
  /* 지금 명단과 비교. 관리자 계정은 건드리지 않는다 */
  function diff(rows, members, skipped) {
    var cur = {}, inn = {}, kinds = {}, d = { add: [], change: [], same: [], missing: [], back: [] };
    members.forEach(function (m) { cur[m.emp_id] = m; });
    (skipped || []).forEach(function (id) { inn[id] = 1; });
    rows.forEach(function (o) {
      inn[o.emp_id] = 1; kinds[kind(o.emp_id)] = 1; var m = cur[o.emp_id];
      if (!m) { d.add.push(o); return; }
      var adm = m.role === 'admin';                 /* 관리자는 소속만 바뀐다 */
      var ch = FIELDS.filter(function (f) { return f[0] !== 'emp_id' && o[f[0]] !== undefined && !(adm && f[0] === 'name') && String(m[f[0]] || '') !== o[f[0]]; }).map(function (f) { return f[1]; });
      if (m.blocked) d.back.push(o);
      if (ch.length) d.change.push({ row: o, what: ch }); else d.same.push(o);
    });
    /* 직원 파일만 올렸을 때 플래너를 ‘빠진 사람’으로 보지 않는다(반대도 같다) */
    members.forEach(function (m) { if (!inn[m.emp_id] && kinds[kind(m.emp_id)] && m.role !== 'admin' && !m.blocked) d.missing.push(m); });
    return d;
  }
  var api = { FIELDS: FIELDS, kind: kind, fromText: fromText, parse: parse, diff: diff };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ROSTER = api;
})(this);
