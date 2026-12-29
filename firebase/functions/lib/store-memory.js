/* 시험용 저장소. store-firestore.js 와 같은 규격을 지킨다. */
'use strict';
function memoryStore() {
  const db = {}, copy = x => x === undefined ? null : JSON.parse(JSON.stringify(x));
  const col = c => db[c] || (db[c] = {});
  let chain = Promise.resolve();
  const raw = {
    get: async (c, id) => copy(col(c)[id]),
    set: async (c, id, obj, merge) => { col(c)[id] = Object.assign(merge ? col(c)[id] || {} : {}, copy(obj)); },
    del: async (c, id) => { delete col(c)[id]; }
  };
  return Object.assign({}, raw, {
    /* q = {field, from, to}: from 이상 to 이하. 결과에는 문서 이름 _id 가 붙는다 */
    list: async (c, q) => Object.keys(col(c)).map(id => Object.assign(copy(col(c)[id]), { _id: id }))
      .filter(x => !q || (x[q.field] != null && (q.from === undefined || x[q.field] >= q.from) && (q.to === undefined || x[q.field] <= q.to))),
    bulk: async ops => { for (const o of ops) o.obj ? await raw.set(o.col, o.id, o.obj, o.merge) : await raw.del(o.col, o.id); },
    tx: fn => { const p = chain.then(() => fn(raw)); chain = p.catch(() => {}); return p; }
  });
}
module.exports = { memoryStore };
