/* 운영용 저장소 (Firestore). 규격은 store-memory.js 와 같다. */
'use strict';
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
function firestoreStore(projectId) {
  if (!getApps().length) initializeApp(projectId ? { projectId } : undefined);
  const db = getFirestore(), ref = (c, id) => db.collection(c).doc(id), data = s => s.exists ? s.data() : null;
  return {
    get: async (c, id) => data(await ref(c, id).get()),
    set: async (c, id, obj, merge) => { await ref(c, id).set(obj, { merge: !!merge }); },
    del: async (c, id) => { await ref(c, id).delete(); },
    list: async (c, q) => {
      let r = db.collection(c);
      if (q && q.from !== undefined) r = r.where(q.field, '>=', q.from);
      if (q && q.to !== undefined) r = r.where(q.field, '<=', q.to);
      return (await r.get()).docs.map(d => Object.assign(d.data(), { _id: d.id }));
    },
    bulk: async ops => {
      for (let i = 0; i < ops.length; i += 400) {
        const b = db.batch();
        ops.slice(i, i + 400).forEach(o => { o.obj ? b.set(ref(o.col, o.id), o.obj, { merge: !!o.merge }) : b.delete(ref(o.col, o.id)); });
        await b.commit();
      }
    },
    tx: fn => db.runTransaction(t => fn({
      get: async (c, id) => data(await t.get(ref(c, id))),
      set: async (c, id, obj, merge) => { t.set(ref(c, id), obj, { merge: !!merge }); },
      del: async (c, id) => { t.delete(ref(c, id)); }
    }), { maxAttempts: 10 })
  };
}
module.exports = { firestoreStore };
