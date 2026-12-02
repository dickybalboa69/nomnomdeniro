// On-device database for the Android build. It implements the small part of the artifact
// runtime's db API that core/db.js uses, so the rest of the app is identical on both targets:
//
//   db.collection(name).orderBy(field, dir).limit(n).onSnapshot(next, error)
//   db.doc("coll/id").onSnapshot(next, error) / .set(data) / .delete()
//
// Documents live in memory for instant reads and are persisted to IndexedDB. Every change
// notifies subscribers asynchronously (like the real runtime) and calls onChange hooks
// (used for the backup file and notification scheduling).

const DB_NAME = "nomnomdeniro";
const STORE = "docs";

const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "path" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

class QueryRef {
  constructor(db, coll, order = null, lim = null) {
    this.db = db;
    this.coll = coll;
    this.order = order;
    this.lim = lim;
  }
  orderBy(field, dir = "asc") {
    return new QueryRef(this.db, this.coll, { field, dir }, this.lim);
  }
  limit(n) {
    return new QueryRef(this.db, this.coll, this.order, n);
  }
  snapshot() {
    const pre = this.coll + "/";
    let rows = [];
    for (const [path, data] of this.db.map) {
      if (path.startsWith(pre) && !path.slice(pre.length).includes("/")) rows.push({ id: path.slice(pre.length), data });
    }
    if (this.order) {
      const { field, dir } = this.order;
      const k = (r) => (r.data[field] == null ? "" : String(r.data[field]));
      rows.sort((a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0));
      if (dir === "desc") rows.reverse();
    }
    if (this.lim != null) rows = rows.slice(0, this.lim);
    return {
      docs: rows.map((r) => ({ id: r.id, data: () => clone(r.data) })),
      size: rows.length,
      empty: !rows.length,
      metadata: { fromCache: false },
    };
  }
  onSnapshot(next, error) {
    return this.db.listen(() => this.snapshot(), next, error);
  }
}

class DocRef {
  constructor(db, path) {
    this.db = db;
    this.path = path;
    this.id = path.split("/").pop();
  }
  snapshot() {
    const d = this.db.map.get(this.path);
    return { id: this.id, exists: d !== undefined, data: () => clone(d), metadata: { fromCache: false } };
  }
  onSnapshot(next, error) {
    return this.db.listen(() => this.snapshot(), next, error);
  }
  set(data) {
    return this.db.put(this.path, data);
  }
  delete() {
    return this.db.remove(this.path);
  }
}

export class LocalDB {
  constructor() {
    this.map = new Map();
    this.subs = new Set();
    this.hooks = new Set();
    this.conn = null;
    this.queued = false;
    this.ready = this.load();
  }

  async load() {
    try {
      this.conn = await idb();
      const tx = this.conn.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      const rows = await new Promise((res, rej) => {
        req.onsuccess = () => res(req.result || []);
        req.onerror = () => rej(req.error);
      });
      rows.forEach((r) => this.map.set(r.path, r.data));
    } catch (e) {
      console.error("IndexedDB açılamadı", e);
    }
  }

  collection(name) {
    return new QueryRef(this, name);
  }
  doc(path) {
    return new DocRef(this, path);
  }

  /** Subscribe; the first snapshot arrives asynchronously after load, like the real runtime. */
  listen(snap, next, error) {
    const sub = { snap, next, error };
    this.subs.add(sub);
    this.ready.then(() => {
      if (!this.subs.has(sub)) return;
      try {
        next(snap());
      } catch (e) {
        if (error) error(e);
      }
    });
    return () => this.subs.delete(sub);
  }

  emit() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      for (const s of this.subs) {
        try {
          s.next(s.snap());
        } catch (e) {
          if (s.error) s.error(e);
        }
      }
      for (const h of this.hooks) {
        try {
          h();
        } catch (e) {
          /* hooks must not break writes */
        }
      }
    });
  }
  onChange(fn) {
    this.hooks.add(fn);
    return () => this.hooks.delete(fn);
  }

  async put(path, data) {
    await this.ready;
    this.map.set(path, clone(data));
    this.emit();
    if (!this.conn) return;
    const tx = this.conn.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ path, data: clone(data) });
    await done(tx);
  }

  async remove(path) {
    await this.ready;
    this.map.delete(path);
    this.emit();
    if (!this.conn) return;
    const tx = this.conn.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(path);
    await done(tx);
  }

  /** Write many documents in one transaction. replace: drop every document not in `docs`. */
  async bulk(docs, { replace = false } = {}) {
    await this.ready;
    if (replace) this.map.clear();
    Object.entries(docs).forEach(([p, d]) => this.map.set(p, clone(d)));
    this.emit();
    if (!this.conn) return;
    const tx = this.conn.transaction(STORE, "readwrite");
    const st = tx.objectStore(STORE);
    if (replace) st.clear();
    Object.entries(docs).forEach(([path, data]) => st.put({ path, data: clone(data) }));
    await done(tx);
  }

  /** Every document as { path: data } (for backups). */
  dump() {
    const o = {};
    for (const [p, d] of this.map) o[p] = clone(d);
    return o;
  }
  get size() {
    return this.map.size;
  }
}
