// Connection to the artifact runtime: database subscriptions, a per-document write
// queue, and the optional capabilities (Claude, MCP, speech, downloads, desktop).
//
// Writes are optimistic: callers update S first, then writeDoc() persists. Writes to the
// same path are coalesced (only the latest value is sent) and run one at a time.

import { S, invalidate } from "./state.js";
import { clone, today } from "./time.js";
import { toast } from "../ui/toast.js";
import { $t } from "./i18n.js";

const NSUB = 16;
const queues = {};

export function writeDoc(path, data) {
  if (!S.db) {
    toast($t("Kaydedilemedi: veritabanına bağlı değil."), { kind: "error" });
    return Promise.resolve();
  }
  const q = queues[path] || (queues[path] = { busy: false, next: null, p: null });
  q.next = clone(data);
  if (q.busy) return q.p;
  q.busy = true;
  q.p = (async () => {
    while (q.next) {
      const d = q.next;
      q.next = null;
      try {
        await S.db.doc(path).set(d);
      } catch (e) {
        if (e && e.code === "unavailable") {
          await new Promise((r) => setTimeout(r, 600 + Math.random() * 600));
          try {
            await S.db.doc(path).set(d);
          } catch (e2) {
            fail(e2);
          }
        } else fail(e);
      }
    }
    q.busy = false;
  })();
  return q.p;
}

export function delDoc(path) {
  return S.db ? S.db.doc(path).delete().catch(fail) : Promise.resolve();
}

export function fail(e) {
  const c = e && e.code;
  const msg =
    c === "quota_exceeded"
      ? $t("Depolama sınırı doldu. Claude'a söyle, eski kayıtları toparlasın.")
      : c === "revoked"
        ? $t("Bu sayfanın veri erişimi kapandı.")
        : $t("Kayıt sırasında bir hata oldu ({code}). Tekrar dene.", { code: c || "?" });
  toast(msg, { kind: "error" });
}

function sub(name, ref, mapFn) {
  ref.onSnapshot(
    (snap) => {
      mapFn(snap);
      if (!snap.metadata || !snap.metadata.fromCache) S.loaded[name] = true;
      invalidate();
    },
    (e) => {
      S.loaded[name] = true;
      toast($t("Veri okunamadı ({code}).", { code: (e && e.code) || "?" }), { kind: "error" });
      invalidate();
    }
  );
}

const docs = (snap) => snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
const byDate = (arr) => {
  const o = {};
  arr.forEach((d) => {
    o[d.date || d.id] = d;
  });
  return o;
};

/** Hooks other modules can register to run when a capability resolves. */
const capHooks = [];
export const onCapability = (fn) => capHooks.push(fn);
const capReady = (name) => {
  capHooks.forEach((f) => {
    try {
      f(name);
    } catch (e) {
      /* a hook failing must not break the others */
    }
  });
  invalidate();
};

function optional(C, name, assign) {
  try {
    C.use(name).then(
      (x) => {
        assign(x || null);
        capReady(name);
      },
      () => assign(null)
    );
  } catch (e) {
    assign(null);
  }
}

export async function connect() {
  const C = window.claude && typeof window.claude.use === "function" ? window.claude : null;
  if (C) {
    optional(C, "sample", (s) => {
      S.sample = s;
      if (s && typeof s.limits === "function") {
        try {
          s.limits().then(
            (l) => {
              S.sampleTools = !!(l && l.tools);
              invalidate();
            },
            () => {}
          );
        } catch (e) {
          /* limits() is optional */
        }
      }
    });
    optional(C, "mcp", (m) => (S.mcp = m));
    optional(C, "tts", (t) => (S.tts = t));
    optional(C, "dictation", (d) => (S.dict = d));
    optional(C, "downloads", (d) => (S.downloads = d));
    optional(C, "desktop", (d) => (S.desktop = d));
  } else {
    S.sample = S.mcp = S.tts = S.dict = S.downloads = S.desktop = null;
  }

  let db = null;
  try {
    db = C ? await C.use("db") : null;
  } catch (e) {
    db = null;
  }
  if (!db) {
    S.dbState = "none";
    invalidate();
    return;
  }
  S.db = db;
  S.dbState = "ok";
  const slowT = setTimeout(() => {
    if (Object.keys(S.loaded).length < NSUB) {
      S.slow = true;
      invalidate();
    }
  }, 10000);

  sub("programs", db.collection("programs"), (s) => (S.programs = clone(docs(s))));
  sub("plans", db.collection("plans"), (s) => (S.plans = docs(s)));
  sub("measurements", db.collection("measurements").orderBy("date", "asc"), (s) => (S.measurements = docs(s)));
  sub("workouts", db.collection("workouts").orderBy("startedAt", "desc").limit(400), (s) => {
    S.workouts = docs(s);
    if (!S.cur) {
      const w = S.workouts.find((w) => w.status === "in_progress" && w.date === today());
      if (w) S.cur = clone(w);
    }
  });
  sub("meals", db.collection("meals").orderBy("date", "desc").limit(150), (s) => (S.meals = byDate(docs(s))));
  sub("settings", db.doc("settings/main"), (s) => (S.settings = s.exists ? clone(s.data()) : {}));
  sub("sleep", db.collection("sleep").orderBy("date", "desc").limit(200), (s) => (S.sleep = byDate(docs(s))));
  sub("chat", db.doc("chat/main"), (s) => {
    if (!S.ui.chatBusy) S.chat = clone((s.exists && s.data().messages) || []);
  });
  sub("work", db.collection("work").orderBy("date", "desc").limit(400), (s) => (S.work = byDate(docs(s))));
  sub("wprojects", db.collection("wprojects"), (s) => (S.wprojects = docs(s)));
  sub("wtasks", db.collection("wtasks").orderBy("createdAt", "desc").limit(600), (s) => (S.wtasks = docs(s)));
  sub("people", db.collection("people"), (s) => {
    S.people = clone(docs(s)).sort((a, b) => (String(a.createdAt) < String(b.createdAt) ? -1 : 1));
  });
  sub("meets", db.collection("meets").orderBy("date", "desc").limit(300), (s) => (S.meets = clone(docs(s))));
  sub("ideas", db.collection("ideas"), (s) => (S.ideas = clone(docs(s))));
  sub("intake", db.collection("intake").orderBy("date", "desc").limit(400), (s) => (S.intake = byDate(clone(docs(s)))));
  sub("cal", db.collection("cal"), (s) => (S.cal = clone(docs(s))));

  const iv = setInterval(() => {
    if (Object.keys(S.loaded).length >= NSUB) {
      clearTimeout(slowT);
      clearInterval(iv);
      if (S.slow) {
        S.slow = false;
        invalidate();
      }
    }
  }, 400);
}

/** True once every subscription has delivered server data at least once. */
export const allLoaded = () => Object.keys(S.loaded).length >= NSUB;
export const isLoaded = (...names) => names.every((n) => S.loaded[n]);

/** Merge a patch into settings/main and persist. */
export function saveSettings(patch) {
  // Never write settings/main before it has loaded: the write replaces the whole document.
  if (!S.loaded.settings) {
    toast($t("Ayarlar henüz yüklenmedi, birkaç saniye sonra tekrar dene."), { kind: "error" });
    return Promise.resolve();
  }
  S.settings = Object.assign({}, S.settings, patch);
  invalidate();
  return writeDoc("settings/main", S.settings);
}
