// Work hours, sleep, body measurements and goal, tasks, social life, and optional modules.

import { S, invalidate } from "../core/state.js";
import { writeDoc, delDoc, saveSettings } from "../core/db.js";
import { clone, today, addDays, diffDays, pd, toMin, nowHM, mondayOf, ymd, fhm, RE_DATE, num } from "../core/time.js";
import { calFlag } from "./calendar.js";
import { IS_ANDROID } from "../platform/target.js";
import { $t, $tk } from "../core/i18n.js";

const strip = (o) => {
  const d = clone(o);
  delete d.id;
  return d;
};

/* ---------- modules ---------- */

export const MODS = [
  ["mesai", $tk("Mesai"), $tk("Giriş-çıkış ve saat dengesi")],
  ["gorevler", $tk("İş görevleri"), $tk("Bugünün işleri, projeler, öğrenilecekler")],
  ["uyku", $tk("Uyku"), $tk("Yatış-kalkış ve uyku grafiği")],
  ["sosyal", $tk("Sosyal"), $tk("Buluşmalar, arkadaşlar ve fikirler")],
  ["takvim", $tk("Takvim"), $tk("Etkinlikler, seyahat ve izin dönemleri")],
  ["asistan", $tk("Asistan"), $tk("Soru sor, komutla kayıt, günün özeti")],
].filter((m) => !(IS_ANDROID && m[0] === "asistan")); // the offline app has no Claude
export const on = (k) => {
  if (IS_ANDROID && k === "asistan") return false;
  const m = S.settings.modules;
  return !(m && m[k] === false);
};
export function setMod(k, v) {
  const m = Object.assign({}, S.settings.modules || {});
  m[k] = !!v;
  saveSettings({ modules: m });
}
export const modName = (k) => $t((MODS.find((m) => m[0] === k) || [k, k])[1]);

/** A module that has not been used for 7+ days (offer to hide it, at most once a month). */
export function lapse() {
  const t = today(),
    ok = S.settings.lapseOk || {};
  const last = (a) => {
    const v = a.filter((d) => d && d <= t).sort();
    return v[v.length - 1] || null;
  };
  const L = [
    ["gorevler", () => last(S.wtasks.flatMap((x) => [String(x.createdAt || "").slice(0, 10), x.doneDay || String(x.doneAt || "").slice(0, 10)]))],
    ["sosyal", () => last(S.meets.flatMap((m) => [String(m.createdAt || "").slice(0, 10), m.status !== "plan" ? m.date : ""]))],
    [
      "asistan",
      () => {
        const a = (S.chat || []).filter((x) => x.at);
        return a.length ? ymd(new Date(Math.max(...a.map((x) => x.at)))) : null;
      },
    ],
    ["uyku", () => last(Object.keys(S.sleep))],
  ];
  for (const [k, f] of L) {
    if (!on(k)) continue;
    const d = f();
    if (!d) continue;
    const gap = diffDays(d, t);
    if (gap < 7) continue;
    if (ok[k] && diffDays(ok[k], t) < 30) continue;
    return { k, gap };
  }
  return null;
}
export function lapseKeep(k) {
  const ok = Object.assign({}, S.settings.lapseOk || {});
  ok[k] = today();
  saveSettings({ lapseOk: ok });
}

/* ---------- work hours ---------- */

export function wset() {
  const w = S.settings.work || {};
  return { dayMin: w.dayMin || 540, clsDays: Array.isArray(w.clsDays) ? w.clsDays : [], clsOut: w.clsOut || "19:00" };
}
export const fbal = (m) => (m > 0 ? $t("{d} eksik", { d: fhm(m) }) : m < 0 ? $t("{d} fazla", { d: fhm(m) }) : $t("tam"));
export function wWorked(r) {
  if (!r || r.off || !r.in || !r.out) return null;
  const d = toMin(r.out) - toMin(r.in);
  return d > 0 ? d : null;
}
export function wDiffFull(r) {
  const w = wWorked(r);
  return w == null ? null : (r.target || 540) - w;
}
export function wDiffAgreed(r) {
  const w = wWorked(r);
  if (w == null) return null;
  return r.cls ? toMin(r.clsOut || "19:00") - toMin(r.out) : (r.target || 540) - w;
}
export function wSum(from, to) {
  let full = 0,
    agreed = 0,
    n = 0;
  Object.values(S.work).forEach((r) => {
    if (r.date < from || r.date > to) return;
    const f = wDiffFull(r);
    if (f == null) return;
    full += f;
    agreed += wDiffAgreed(r);
    n++;
  });
  return { full, agreed, n };
}
export function nextWorkday(d) {
  let n = addDays(d, 1);
  while ([0, 6].includes(pd(n).getDay())) n = addDays(n, 1);
  return n;
}
export const isWorkday = (d) => {
  const g = pd(d).getDay();
  return g >= 1 && g <= 5 && !calFlag(d, "noWork");
};

export function clockIn() {
  const t = today(),
    ws = wset();
  if (S.work[t]) return null;
  const r = {
    date: t,
    in: nowHM(),
    out: null,
    off: false,
    target: ws.dayMin,
    cls: ws.clsDays.includes(pd(t).getDay()),
    clsOut: ws.clsOut,
    updatedAt: new Date().toISOString(),
  };
  S.work[t] = r;
  writeDoc("work/" + t, r);
  invalidate();
  return r;
}
/** Returns an error message or null. */
export function clockOut() {
  const t = today(),
    r = S.work[t];
  if (!r || !r.in) return null;
  const o = nowHM();
  if (toMin(o) <= toMin(r.in)) return $t("Çıkış saati girişten sonra olmalı. Saati elle düzelt.");
  const n = Object.assign({}, r, { out: o, updatedAt: new Date().toISOString() });
  delete n.id;
  S.work[t] = n;
  writeDoc("work/" + t, n);
  invalidate();
  return null;
}
export function workDraft(d) {
  const ws = wset(),
    date = d || addDays(today(), -1),
    r = S.work[date];
  return {
    isNew: !r,
    pick: !d,
    date,
    in: (r && r.in) || "",
    out: (r && r.out) || "",
    cls: r ? !!r.cls : ws.clsDays.includes(pd(date).getDay()),
    off: r ? !!r.off : false,
    clsOut: (r && r.clsOut) || ws.clsOut,
    target: (r && r.target) || ws.dayMin,
  };
}
export function saveWorkDay(M) {
  const t = today();
  if (!M.date || M.date > t) return $t("Bugün ya da daha eski bir tarih seç.");
  let r;
  if (M.off) r = { date: M.date, in: null, out: null, off: true, target: M.target, cls: false, clsOut: M.clsOut };
  else {
    if (!M.in) return $t("Giriş saatini gir.");
    if (!M.out && M.date !== t) return $t("Geçmiş bir gün için çıkış saatini de gir.");
    if (M.out && toMin(M.out) <= toMin(M.in)) return $t("Çıkış saati girişten sonra olmalı.");
    r = { date: M.date, in: M.in, out: M.out || null, off: false, target: M.target, cls: !!M.cls, clsOut: M.clsOut || wset().clsOut };
  }
  r.updatedAt = new Date().toISOString();
  S.work[M.date] = r;
  writeDoc("work/" + M.date, r);
  invalidate();
  return null;
}
export function deleteWorkDay(d) {
  const r = S.work[d];
  delete S.work[d];
  delDoc("work/" + d);
  invalidate();
  return r;
}
export function restoreWorkDay(r) {
  if (!r) return;
  S.work[r.date] = r;
  writeDoc("work/" + r.date, strip(r));
  invalidate();
}
export function saveWorkSettings(hours, clsDays, clsOut) {
  const h = num(hours);
  if (!h || h < 1 || h > 16) return $t("Günlük hedef 1 ile 16 saat arasında olmalı.");
  saveSettings({ work: { dayMin: Math.round(h * 60), clsDays: clsDays.slice().sort((a, b) => a - b), clsOut: clsOut || "19:00" } });
  return null;
}

/* ---------- sleep ---------- */

export const FEEL = { iyi: $tk("Dinç"), orta: $tk("İdare eder"), yorgun: $tk("Yorgun") };
export function durMin(bed, wake) {
  const b = toMin(bed),
    w = toMin(wake);
  if (b == null || w == null) return null;
  let d = w - b;
  if (d <= 0) d += 1440;
  return d;
}
export const sleepTarget = () => S.settings.sleepBed || "23:00";
const eveMin = (hm) => {
  let m = toMin(hm);
  if (m < 720) m += 1440;
  return m;
};
export const bedOnTarget = (bed) => eveMin(bed) <= eveMin(sleepTarget()) + 15;
export function sleepDefaults(date) {
  const prev = Object.values(S.sleep).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return { date, bed: prev ? prev.bed : "23:30", wake: prev ? prev.wake : "07:30", feel: null };
}
/** Night ending on `date` (the morning). Returns an error or null. */
export function saveSleep(D) {
  const m = durMin(D.bed, D.wake);
  if (!D.date || D.date > today() || m == null) return $t("Tarih, yatış ve kalkış saatini gir.");
  const old = S.sleep[D.date] || {};
  const doc = {
    date: D.date,
    bed: D.bed,
    wake: D.wake,
    min: m,
    feel: D.feel !== undefined ? D.feel || null : old.feel || null,
    updatedAt: new Date().toISOString(),
  };
  S.sleep[D.date] = doc;
  writeDoc("sleep/" + D.date, doc);
  invalidate();
  return null;
}
export function sleepAvg(from, to) {
  const v = Object.values(S.sleep).filter((x) => x.date >= from && x.date <= to && x.min);
  return v.length ? { min: v.reduce((a, x) => a + x.min, 0) / v.length, n: v.length } : null;
}

/* ---------- body ---------- */

/** The user's weight goal, or null when none is set. */
export function goal() {
  const g = S.settings.goal || {};
  return +g.w > 0 && RE_DATE.test(g.d || "") ? { w: +g.w, d: g.d } : null;
}
/** The user's first name for greetings (may be empty). */
export const userName = () => String((S.settings.profile || {}).name || "").trim().slice(0, 30);
export function saveName(n) {
  return saveSettings({ profile: Object.assign({}, S.settings.profile || {}, { name: String(n || "").trim().slice(0, 30) }) });
}
/** Least-squares weekly rate over the last 8 weeks (needs 3+ measurements). */
export function trend() {
  const ms = S.measurements.filter((m) => m.weight);
  if (ms.length < 3) return null;
  const last = ms[ms.length - 1],
    from = addDays(last.date, -56),
    pts = ms.filter((m) => m.date >= from);
  if (pts.length < 3) return null;
  const x0 = pts[0].date,
    xs = pts.map((m) => diffDays(x0, m.date)),
    ys = pts.map((m) => m.weight),
    n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n,
    my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0,
    sxx = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i] - my);
    sxx += (x - mx) * (x - mx);
  });
  if (!sxx) return null;
  const perWk = (sxy / sxx) * 7;
  return { perWeek: perWk, n, last, proj: (d) => last.weight + (perWk / 7) * diffDays(last.date, d) };
}
/** Pace needed from the last measurement to reach the goal on time (kg/week, negative = loss). */
export function neededPace() {
  const ms = S.measurements.filter((m) => m.weight);
  if (!ms.length) return null;
  const g = goal(),
    last = ms[ms.length - 1];
  if (!g) return null;
  const days = diffDays(last.date, g.d);
  if (days <= 0) return null;
  return ((g.w - last.weight) / days) * 7;
}
export function saveGoal(w, d) {
  const x = num(w);
  if (!x || x < 30 || x > 250) return $t("Hedef kiloyu kg olarak yaz, örn. 75.");
  if (!RE_DATE.test(d || "")) return $t("Hedef tarihini seç.");
  saveSettings({ goal: { w: Math.round(x * 10) / 10, d } });
  return null;
}
export function saveMeasurement(m) {
  const date = m.date;
  if (!RE_DATE.test(date || "")) return $t("Tarih seç.");
  const w = num(m.weight);
  if (!w || w < 30 || w > 250) return $t("Kiloyu kg olarak yaz.");
  const old = S.measurements.find((x) => x.date === date) || {};
  const d = Object.assign({}, strip(old), { date, weight: Math.round(w * 10) / 10, source: old.source || "ben" });
  [
    ["fatPct", 1],
    ["fatKg", 2],
    ["muscleKg", 2],
    ["water", 2],
    ["waist", 1],
  ].forEach(([k]) => {
    if (m[k] === undefined) return;
    const v = num(m[k]);
    if (v == null) delete d[k];
    else d[k] = v;
  });
  const i = S.measurements.findIndex((x) => x.date === date);
  const rec = Object.assign({ id: date }, d);
  if (i >= 0) S.measurements[i] = rec;
  else S.measurements = S.measurements.concat([rec]).sort((a, b) => (a.date < b.date ? -1 : 1));
  writeDoc("measurements/" + date, d);
  invalidate();
  return null;
}

/* ---------- tasks ---------- */

export const wProjects = () => S.wprojects.filter((p) => !p.archived).sort((a, b) => (a.order || 0) - (b.order || 0));
export function projName(id) {
  if (!id) return $t("Ufak işler");
  const p = S.wprojects.find((x) => x.id === id);
  return p ? p.name : $t("Ufak işler");
}
export function saveTask(x) {
  writeDoc("wtasks/" + x.id, strip(x));
  invalidate();
}
export const tasksToday = () => {
  const t = today();
  return S.wtasks.filter((x) => x.kind !== "learn" && x.status === "open" && x.day && x.day <= t);
};
export const tasksDoneToday = () => {
  const t = today();
  return S.wtasks.filter((x) => x.kind !== "learn" && x.status === "done" && x.doneDay === t);
};
export const openTasks = (pid) => S.wtasks.filter((x) => x.kind !== "learn" && x.status === "open" && (x.projectId || "") === (pid || ""));
export const learnList = () => S.wtasks.filter((x) => x.kind === "learn");

export function addTask({ title, kind = "task", projectId = "", day = null }) {
  const t = String(title || "").trim();
  if (!t) return null;
  const x = {
    id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    kind,
    title: t.slice(0, 140),
    projectId: kind === "learn" ? "" : projectId || "",
    day,
    status: "open",
    createdAt: new Date().toISOString(),
    doneAt: null,
    doneDay: null,
  };
  S.wtasks.unshift(x);
  saveTask(x);
  return x;
}
export function toggleTask(id) {
  const x = S.wtasks.find((y) => y.id === id);
  if (!x) return;
  if (x.status === "done") Object.assign(x, { status: "open", doneAt: null, doneDay: null });
  else Object.assign(x, { status: "done", doneAt: new Date().toISOString(), doneDay: today() });
  saveTask(x);
  return x;
}
export function moveTask(id, day) {
  const x = S.wtasks.find((y) => y.id === id);
  if (!x) return;
  x.day = day;
  saveTask(x);
}
export function deleteTask(id) {
  const x = S.wtasks.find((y) => y.id === id);
  S.wtasks = S.wtasks.filter((y) => y.id !== id);
  delDoc("wtasks/" + id);
  invalidate();
  return x;
}
export function restoreTask(x) {
  if (!x) return;
  S.wtasks = [x].concat(S.wtasks.filter((y) => y.id !== x.id));
  saveTask(x);
}
export function addProject(name) {
  const n = String(name || "").trim().slice(0, 40);
  if (!n) return null;
  const id = "p" + Date.now().toString(36);
  const d = { name: n, order: Date.now(), archived: false };
  S.wprojects.push(Object.assign({ id }, d));
  writeDoc("wprojects/" + id, d);
  invalidate();
  return id;
}
export function updateProject(id, patch) {
  const p = S.wprojects.find((x) => x.id === id);
  if (!p) return;
  Object.assign(p, patch);
  writeDoc("wprojects/" + id, strip(p));
  invalidate();
}

/* ---------- social ---------- */

export const personName = (id) => (S.people.find((x) => x.id === id) || {}).name || "";
export const meetWho = (m) => (m.who || []).map(personName).filter(Boolean).join(", ");
export function meetDraft(m, idea) {
  return {
    id: m ? m.id : null,
    title: m ? m.title || "" : idea ? idea.title : "",
    date: m ? m.date : today(),
    time: m ? m.time || "" : "",
    place: m ? m.place || "" : "",
    who: m ? (m.who || []).slice() : [],
    status: m ? m.status || "plan" : "plan",
  };
}
export function saveMeet(M) {
  if (!M.date) return $t("Tarih seç.");
  const old = S.meets.find((x) => x.id === M.id) || {},
    id = M.id || "m" + Date.now().toString(36);
  const d = {
    title: String(M.title || "").trim().slice(0, 100) || $t("Buluşma"),
    date: M.date,
    time: M.time || "",
    place: String(M.place || "").trim().slice(0, 80),
    who: M.who.slice(),
    status: M.status || "plan",
    createdAt: old.createdAt || new Date().toISOString(),
  };
  S.meets = S.meets.filter((x) => x.id !== id).concat([Object.assign({ id }, d)]);
  writeDoc("meets/" + id, d);
  invalidate();
  return null;
}
export function setMeetStatus(id, s) {
  const m = S.meets.find((x) => x.id === id);
  if (!m) return;
  m.status = s;
  writeDoc("meets/" + id, strip(m));
  invalidate();
}
export function deleteMeet(id) {
  const m = S.meets.find((x) => x.id === id);
  S.meets = S.meets.filter((x) => x.id !== id);
  delDoc("meets/" + id);
  invalidate();
  return m;
}
export function restoreMeet(m) {
  if (!m) return;
  S.meets = S.meets.concat([m]);
  writeDoc("meets/" + m.id, strip(m));
  invalidate();
}
export function addPerson(name) {
  const n = String(name || "").trim().slice(0, 40);
  if (!n) return null;
  const id = "pe" + Date.now().toString(36),
    d = { name: n, createdAt: new Date().toISOString() };
  S.people.push(Object.assign({ id }, d));
  writeDoc("people/" + id, d);
  invalidate();
  return id;
}
export function deletePerson(id) {
  const p = S.people.find((x) => x.id === id);
  S.people = S.people.filter((x) => x.id !== id);
  delDoc("people/" + id);
  invalidate();
  return p;
}
export function restorePerson(p) {
  if (!p) return;
  S.people = S.people.concat([p]).sort((a, b) => (String(a.createdAt) < String(b.createdAt) ? -1 : 1));
  writeDoc("people/" + p.id, strip(p));
  invalidate();
}
export function addIdea(title) {
  const t = String(title || "").trim().slice(0, 100);
  if (!t) return null;
  const id = "id" + Date.now().toString(36),
    d = { title: t, note: "", url: "", kind: "ortam", status: "fikir", src: "me", createdAt: new Date().toISOString() };
  S.ideas.push(Object.assign({ id }, d));
  writeDoc("ideas/" + id, d);
  invalidate();
  return id;
}
export function setIdeaStatus(id, s) {
  const i = S.ideas.find((x) => x.id === id);
  if (!i) return;
  i.status = s;
  i.triedAt = s === "denedim" ? today() : null;
  writeDoc("ideas/" + id, strip(i));
  invalidate();
}
/** Meetups per ISO week for the last n weeks (oldest first). */
export function meetsPerWeek(n) {
  const mon = mondayOf(today());
  return Array.from({ length: n }, (_, i) => {
    const ws = addDays(mon, -7 * (n - 1 - i));
    return { ws, n: S.meets.filter((m) => m.status === "done" && m.date >= ws && m.date <= addDays(ws, 6)).length };
  });
}
