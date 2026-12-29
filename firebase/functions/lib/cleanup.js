/* 매일 도는 자동 삭제: IP 90일, 기록 400일(합계만 남김), 명단 제외 30일, 만료된 로그인 표 */
'use strict';
const { kstDay, wipeLearning } = require('./service.js');
const DAY = 86400000;
async function each(list, fn) { for (let i = 0; i < list.length; i += 20) await Promise.all(list.slice(i, i + 20).map(fn)); }

async function cleanup(store, now) {
  const ago = n => kstDay(now - n * DAY);
  /* 1) 400일 지난 기록은 합계만 남긴다. 합계가 이미 있으면 지우다 멈춘 날이므로 다시 세지 않는다 */
  const old = {};
  (await store.list('days', { field: 'day', to: ago(400) })).forEach(d => { (old[d.day] = old[d.day] || []).push(d); });
  for (const day of Object.keys(old)) {
    const t = { day, visits: 0, visitors: 0, cards: 0, apps: Object.create(null) };
    old[day].forEach(d => {
      if (d.visits.length) t.visitors++;
      d.visits.forEach(v => { t.visits++; t.apps[v.app] = (t.apps[v.app] || 0) + 1; });
      t.cards += d.acts.filter(a => a.kind === 'card').length;
    });
    if (!await store.get('totals', day)) await store.set('totals', day, t);
    await store.bulk(old[day].map(d => ({ col: 'days', id: d._id })));
  }
  /* 2) 90일 지난 IP. 이미 지운 문서는 ip_day 가 없어 다시 읽지 않는다 */
  await each(await store.list('days', { field: 'ip_day', to: ago(90) }), x => store.tx(async t => {
    const d = await t.get('days', x._id); if (!d) return;
    d.visits.forEach(v => { v.ip = ''; }); delete d.ip_day; await t.set('days', x._id, d);
  }));
  /* 3) 만료된 로그인 표와 확인 표 */
  for (const c of ['sessions', 'tickets', 'challenges']) await store.bulk((await store.list(c, { field: 'exp', to: now })).map(x => ({ col: c, id: x._id })));
  /* 4) 명단에서 빠진 지 30일 지난 사람 */
  await each(await store.list('members', { field: 'blocked_at', to: new Date(now - 30 * DAY).toISOString() }), m => store.tx(async t => {
    const x = await t.get('members', m._id); if (!x || !x.blocked || x.role === 'admin') return;
    for (const c of ['members', 'creds', 'requests']) await t.del(c, m._id);
  }));
  /* 5) 틀린 횟수. 명단에 있는 사람의 첫 확인 누적만 남긴다 */
  await each(await store.list('members', { field: 'wipe', from: true, to: true }), m => wipeLearning(store, m._id));   /* 지우다 멈춘 학습 기록 */
  /* 예전 방식이 남긴 휴대폰 뒤 4자리 변환값을 지운다 */
  await each((await store.list('creds')).filter(c => c.l4 !== undefined), c => store.tx(async t => { const x = await t.get('creds', c._id); if (x) { delete x.l4; await t.set('creds', c._id, x); } }));
  const live = new Set((await store.list('members')).map(m => m._id));
  await store.bulk((await store.list('fails', { field: 'at', to: now - DAY })).filter(f => !(f._id.startsWith('f:') && live.has(f._id.slice(2)))).map(f => ({ col: 'fails', id: f._id })));
}
module.exports = { cleanup };
