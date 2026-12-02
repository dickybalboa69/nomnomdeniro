// Training: the program, the live session state machine, progression rules,
// treadmill progression, history and the program editor's save rules.
//
// Data shapes (unchanged from 5.x):
//   programs/{id}: { startDate, dayOrder, days:{A:{pairs:[{items:[{id,name,type?,step?,note?,floor?}]}]}},
//                    optional:{name,sets,items}, repMin, repMax, restSec:[min,max],
//                    sets:[{count,fromWeek}], trainingDays:[0..6], schedule:"fixed"|"flex", perWeek,
//                    treadmill:{start:{min,incline,speed}, inclineTarget, inclineMax, speedMax, minMax, notes}, archive }
//   workouts/{id}: { date, day, week, sets, programId, startedAt, finishedAt, status:"in_progress"|"done",
//                    pairOrder, log:{exId:[{kg,reps,at}]}, skipped, optional:null|"yes"|"no",
//                    treadmill:{min,incline,speed}|null, treadmillSkipped, manual?, durMin? }

import { S, invalidate } from "../core/state.js";
import { writeDoc, delDoc } from "../core/db.js";
import { clone, today, addDays, diffDays, pd, mondayOf, fd, n1, num } from "../core/time.js";
import { calFlag } from "./calendar.js";
import { $t, $tk } from "../core/i18n.js";

export const FLOOR = { 1: $tk("Alt kat"), 2: $tk("Üst kat") };
export const EX_TYPES = [
  ["weight", $tk("Ağırlık (kg)")],
  ["assisted", $tk("Yardımlı makine")],
  ["bodyweight", $tk("Vücut ağırlığı")],
];
export const exName = (it) => String((it && it.name) || "").split(" (")[0];
/** A progression step above 10 kg is almost certainly a typo (e.g. a weight typed into the step field). */
export const suspiciousStep = (it) => !!it && it.type !== "bodyweight" && +it.step > 10;

/* ---------- program ---------- */

export function activeProgram() {
  if (!S.programs.length) return null;
  const t = today();
  const ps = [...S.programs].sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  return ps.find((p) => p.startDate <= t) || ps[ps.length - 1];
}
export const programById = (id) => S.programs.find((p) => p.id === id) || activeProgram();

export function weekNo(p, date) {
  const ds = S.workouts
    .filter((w) => (w.programId || p.id) === p.id && w.date)
    .map((w) => w.date)
    .sort();
  const f = ds[0];
  return f && f < date ? Math.floor(diffDays(f, date) / 7) + 1 : 1;
}
export function setsFor(p, week) {
  let c = 2;
  (p.sets || []).forEach((s) => {
    if (week >= s.fromWeek) c = s.count;
  });
  return c;
}
export const pastWorkouts = () => S.workouts.filter((w) => !S.cur || w.id !== S.cur.id);
export function dayKeys(p) {
  if (!p) return ["A"];
  const ks = (p.dayOrder || Object.keys(p.days || {}).sort()).filter((k) => p.days && p.days[k]);
  return ks.length ? ks : ["A"];
}
export const dayPairs = (p, k) => ((p && p.days) || {})[k]?.pairs || [];
export function dayAfter(p, before, skipId) {
  const ks = dayKeys(p);
  const last = S.workouts.find(
    (w) => w.id !== skipId && (!S.cur || w.id !== S.cur.id) && (!before || w.date < before)
  );
  const i = last ? ks.indexOf(last.day) : -1;
  return ks[(i + 1) % ks.length];
}
export function nextDay() {
  const p = activeProgram();
  const ks = dayKeys(p);
  return ks[(ks.indexOf(dayAfter(p)) + (S.swap || 0)) % ks.length];
}
export const trainDays = (p) => (p && Array.isArray(p.trainingDays) ? p.trainingDays : [1, 3, 5]);
export const isFlex = (p) => !!p && p.schedule !== "fixed";
export function perWeek(p) {
  const n = +(p && p.perWeek);
  return n >= 1 && n <= 7 ? n : p && Array.isArray(p.trainingDays) && p.trainingDays.length ? p.trainingDays.length : 3;
}
export function weekDone(t) {
  const mon = mondayOf(t || today());
  return S.workouts.filter((x) => x.status === "done" && x.date >= mon && x.date <= addDays(mon, 6)).length;
}
export function isTrainDate(d) {
  const p = activeProgram();
  if (!p || calFlag(d, "noTrain")) return false;
  return isFlex(p)
    ? S.workouts.some((w) => w.date === d && w.status === "done") || !!(S.cur && S.cur.date === d)
    : trainDays(p).includes(pd(d).getDay());
}
/** Whether today is a training day by plan (fixed days) or by intent (flex and weekly count not yet reached). */
export function trainingDueToday() {
  const p = activeProgram(),
    t = today();
  if (!p || S.cur || calFlag(t, "noTrain")) return false;
  if (S.workouts.some((w) => w.date === t && w.status === "done")) return false;
  return isFlex(p) ? weekDone(t) < perWeek(p) : trainDays(p).includes(pd(t).getDay());
}
export const loggedSets = (w) => Object.values(w.log || {}).reduce((a, l) => a + l.length, 0);

export function upcoming(p, n) {
  if (!p || isFlex(p)) return [];
  const td = trainDays(p),
    ks = dayKeys(p);
  if (!td.length) return [];
  const t = today();
  let d = t < p.startDate ? p.startDate : t;
  const doneToday = !!S.cur || S.workouts.some((w) => w.date === t && w.status === "done");
  let i = ks.indexOf(nextDay());
  const out = [];
  for (let k = 0; k < 28 && out.length < n; k++, d = addDays(d, 1)) {
    if (!td.includes(pd(d).getDay()) || calFlag(d, "noTrain")) continue;
    if (d === t && doneToday) continue;
    out.push({ date: d, day: ks[i % ks.length] });
    i++;
  }
  return out;
}

export function allItems(p) {
  const out = Object.assign({}, (p && p.archive) || {});
  Object.values((p && p.days) || {}).forEach((d) => d.pairs.forEach((pr) => pr.items.forEach((it) => (out[it.id] = it))));
  (((p && p.optional) || {}).items || []).forEach((it) => (out[it.id] = it));
  return out;
}

export function lastPerf(exId, before, skipId) {
  for (const w of pastWorkouts()) {
    if (skipId && w.id === skipId) continue;
    if (before && w.date >= before) continue;
    const l = (w.log || {})[exId];
    if (l && l.length) return { date: w.date, sets: l, wsets: w.sets || l.length };
  }
  return null;
}

/** Progression: when every set of the last session reached repMax, go one step heavier (or less assistance). */
export function suggestion(ex, perf, p) {
  if (!perf || ex.type === "bodyweight") return null;
  const mx = p.repMax || 12;
  if (perf.sets.length >= perf.wsets && perf.sets.every((s) => s.reps >= mx)) {
    return ex.type === "assisted"
      ? { dir: -1, short: $t("Yardımı azalt"), text: $t("Geçen sefer tüm setler {n} tekrar: bugün yardımı 1 kademe azalt", { n: mx }) }
      : { dir: 1, short: $t("1 kademe artır"), text: $t("Geçen sefer tüm setler {n} tekrar: bugün 1 kademe artır", { n: mx }) };
  }
  return null;
}

export function prefill(ex, r, w, p) {
  const own = (w.log || {})[ex.id] || [];
  if (own.length) {
    const l = own[own.length - 1];
    return { kg: l.kg ?? "", reps: l.reps };
  }
  const perf = lastPerf(ex.id);
  if (perf) {
    const s = perf.sets[r - 1] || perf.sets[perf.sets.length - 1];
    const sg = suggestion(ex, perf, p);
    if (sg && s.kg != null && suspiciousStep(ex)) return { kg: s.kg ?? "", reps: s.reps, warnStep: true };
    if (sg && s.kg != null) {
      const kg = Math.max(0, Math.round((s.kg + sg.dir * (ex.step || 5)) * 10) / 10);
      return { kg, reps: p.repMin || 10, bumped: true };
    }
    return { kg: s.kg ?? "", reps: s.reps };
  }
  return { kg: "", reps: p.repMin || 10 };
}

/* ---------- session steps ---------- */

export function steps(w) {
  const p = programById(w.programId);
  if (!p) return [];
  const pairs = dayPairs(p, w.day);
  const out = [];
  (w.pairOrder || pairs.map((_, i) => i))
    .filter((pi) => pairs[pi])
    .forEach((pi) => {
      const items = pairs[pi].items.filter((it) => !(w.skipped || {})[it.id]);
      for (let r = 1; r <= w.sets; r++)
        items.forEach((it, ii) =>
          out.push({ kind: "set", pi, r, ex: it, ii, last: ii === items.length - 1, n: items.length, rounds: w.sets })
        );
    });
  if (p.optional && (p.optional.items || []).length) {
    if (w.optional == null) out.push({ kind: "optAsk" });
    else if (w.optional === "yes") {
      const items = p.optional.items.filter((it) => !(w.skipped || {})[it.id]);
      const rs = p.optional.sets || 2;
      for (let r = 1; r <= rs; r++)
        items.forEach((it, ii) =>
          out.push({ kind: "set", pi: "opt", r, ex: it, ii, last: ii === items.length - 1, n: items.length, rounds: rs })
        );
    }
  }
  if (p.treadmill) out.push({ kind: "tread" });
  out.push({ kind: "finish" });
  return out;
}

export function currentStep(w) {
  for (const s of steps(w)) {
    if (s.kind === "set") {
      if (((w.log || {})[s.ex.id] || []).length < s.r) return s;
    } else if (s.kind === "optAsk") return s;
    else if (s.kind === "tread") {
      if (!w.treadmill && !w.treadmillSkipped) return s;
    } else return s;
  }
  return { kind: "finish" };
}

export function setCounts(w) {
  let total = 0,
    done = 0;
  steps(w).forEach((s) => {
    if (s.kind === "set") {
      total++;
      if (((w.log || {})[s.ex.id] || []).length >= s.r) done++;
    }
  });
  return { total, done };
}

export const floorOf = (pr) => {
  const fs = [...new Set(((pr && pr.items) || []).map((it) => +it.floor || 0).filter(Boolean))];
  return fs.length === 1 ? fs[0] : 0;
};

/** "alt kata in" / "üst kata çık" when the next pair is on another floor than the previous one. */
export function floorChange(w, st, p) {
  if (st.pi === "opt" || st.r !== 1 || st.ii !== 0 || ((w.log || {})[st.ex.id] || []).length) return "";
  const order = w.pairOrder || [],
    i = order.indexOf(st.pi),
    pairs = dayPairs(p, w.day);
  if (i <= 0) return "";
  const a = floorOf(pairs[order[i - 1]]),
    b = floorOf(pairs[st.pi]);
  return a && b && a !== b ? (b === 1 ? $t("Alt kata in") : $t("Üst kata çık")) : "";
}

/** The other exercise(s) in the current superset, for the "next" hint. */
export function stepAfter(w, st) {
  const ss = steps(w);
  const i = ss.findIndex((s) => s.kind === st.kind && s.pi === st.pi && s.r === st.r && s.ii === st.ii);
  for (let j = i + 1; j < ss.length; j++) {
    const s = ss[j];
    if (s.kind === "set") return s;
    if (s.kind !== "set") return s;
  }
  return null;
}

/* ---------- treadmill ---------- */

export const treadHistory = () =>
  S.workouts
    .filter((w) => w.treadmill && (!S.cur || w.id !== S.cur.id))
    .map((w) => ({ date: w.date, ...w.treadmill }))
    .reverse();

export function treadSuggest(p) {
  const h = treadHistory();
  const T = (p && p.treadmill) || {};
  if (!h.length)
    return {
      base: { min: T.start?.min ?? 25, incline: T.start?.incline ?? 6.5, speed: T.start?.speed ?? 5 },
      sug: null,
      text: $t("İlk bant kaydın. Programdaki başlangıç değerleriyle başla."),
    };
  const last = h[h.length - 1];
  const same = (a, b) => a.min === b.min && a.incline === b.incline && a.speed === b.speed;
  let changeDate = h[0].date;
  for (let i = 1; i < h.length; i++) if (!same(h[i], h[i - 1])) changeDate = h[i].date;
  const days = diffDays(changeDate, today());
  const sessions = h.filter((x) => same(x, last)).length;
  const base = { min: last.min, incline: last.incline, speed: last.speed };
  if (days < 7 || sessions < 2)
    return {
      base,
      sug: null,
      text:
        days < 7
          ? $t("Bu değerlerle en az 1 hafta devam. Son değişiklik: {date}.", { date: fd(changeDate) })
          : $t("Bu değerlerle bir seans daha devam. Son değişiklik: {date}.", { date: fd(changeDate) }),
    };
  const tgt = T.inclineTarget ?? 10,
    sMax = T.speedMax ?? 6,
    iMax = T.inclineMax ?? 12,
    mMax = T.minMax ?? 35;
  let sug = null,
    text = "";
  if (last.incline < tgt) {
    sug = { ...base, incline: Math.min(tgt, Math.round((last.incline + 1) * 10) / 10) };
    text = $t("Bu hafta tek değişiklik: eğimi {v} yap (hız sabit).", { v: n1(sug.incline) });
  } else if (last.speed < sMax) {
    sug = { ...base, speed: Math.min(sMax, Math.round((last.speed + 0.5) * 10) / 10) };
    text = $t("Eğim hedefte. Bu hafta tek değişiklik: hızı {v} km/s yap.", { v: n1(sug.speed) });
  } else if (last.incline < iMax) {
    sug = { ...base, incline: Math.min(iMax, last.incline + 1) };
    text = $t("Bu hafta tek değişiklik: eğimi {v} yap.", { v: n1(sug.incline) });
  } else if (last.min < mMax) {
    sug = { ...base, min: Math.min(mMax, last.min + 5) };
    text = $t("Zamanın varsa tek değişiklik: süreyi {v} dk yap.", { v: sug.min });
  } else text = $t("Programdaki bant hedeflerinin hepsine ulaştın. Sonrası için antrenörüne danış.");
  return { base, sug, text };
}

/* ---------- history ---------- */

export function wMin(w) {
  if (w.durMin != null && w.durMin > 0) return w.durMin;
  if (w.manual) return null;
  return w.finishedAt ? Math.max(0, Math.round((new Date(w.finishedAt) - new Date(w.startedAt)) / 60000)) : null;
}

/** New bests in w compared with every earlier session: heaviest kg, or least assistance. */
export function newBests(w) {
  const p = programById(w.programId);
  const items = allItems(p);
  const recs = [];
  Object.entries(w.log || {}).forEach(([id, ss]) => {
    const it = items[id];
    if (!it || it.type === "bodyweight") return;
    const vals = ss.map((s) => s.kg).filter((v) => v != null && v !== "");
    if (!vals.length) return;
    const prev = S.workouts
      .filter((x) => x.id !== w.id && x.startedAt < w.startedAt)
      .flatMap((x) => ((x.log || {})[id] || []).map((s) => s.kg))
      .filter((v) => v != null && v !== "");
    if (!prev.length) return;
    if (it.type === "assisted") {
      const m = Math.min(...vals),
        pm = Math.min(...prev);
      if (m < pm) recs.push({ name: exName(it), text: $t("yardım {kg} kg", { kg: n1(m) }), delta: pm - m });
    } else {
      const m = Math.max(...vals),
        pm = Math.max(...prev);
      if (m > pm) recs.push({ name: exName(it), text: n1(m) + " kg", delta: m - pm });
    }
  });
  return recs;
}

/** Per-session best for one exercise, oldest first: [{date, kg}] (assisted: least assistance). */
export function exSeries(exId) {
  const p = activeProgram();
  const it = allItems(p)[exId] || {};
  const out = [];
  [...S.workouts]
    .filter((w) => w.status === "done")
    .reverse()
    .forEach((w) => {
      const ss = ((w.log || {})[exId] || []).filter((s) => s.kg != null && s.kg !== "");
      if (!ss.length) return;
      const v = it.type === "assisted" ? Math.min(...ss.map((s) => +s.kg)) : Math.max(...ss.map((s) => +s.kg));
      out.push({ date: w.date, v, reps: Math.max(...ss.map((s) => s.reps || 0)) });
    });
  return out;
}

/** Exercises that have at least two logged sessions (chartable). */
export function chartableExercises() {
  const p = activeProgram();
  const items = allItems(p);
  return Object.values(items)
    .filter((it) => it.type !== "bodyweight")
    .map((it) => ({ it, n: exSeries(it.id).length }))
    .filter((x) => x.n >= 2)
    .map((x) => x.it);
}

/* ---------- session mutations ---------- */

export function saveCur() {
  const w = S.cur;
  if (!w) return Promise.resolve();
  const d = clone(w);
  delete d.id;
  return writeDoc("workouts/" + w.id, d);
}

export function startWorkout(day) {
  const p = activeProgram(),
    t = today(),
    wk = weekNo(p, t);
  const id = "w" + Date.now();
  S.cur = {
    id,
    date: t,
    day,
    week: wk,
    sets: setsFor(p, wk),
    programId: p.id,
    startedAt: new Date().toISOString(),
    status: "in_progress",
    pairOrder: dayPairs(p, day).map((_, i) => i),
    log: {},
    skipped: {},
    optional: null,
    treadmill: null,
    treadmillSkipped: false,
  };
  S.swap = 0;
  S.lastFinished = null;
  saveCur();
  invalidate();
}

/** Log one set for the current step. Returns an error message or null. */
export function logSet(kg, reps) {
  const w = S.cur,
    p = programById(w.programId);
  const st = currentStep(w);
  if (!st || st.kind !== "set") return null;
  const ex = st.ex;
  reps = num(reps);
  kg = ex.type === "bodyweight" ? null : num(kg);
  if (!reps || reps < 1) return $t("Tekrar sayısını gir.");
  if (ex.type !== "bodyweight" && kg == null) return $t("Ağırlığı (kg) gir.");
  w.log[ex.id] = (w.log[ex.id] || []).concat([{ kg, reps: Math.round(reps), at: Date.now() }]);
  saveCur();
  if (st.last) startRest(p);
  else endRest();
  invalidate();
  return null;
}

export function undoLastSet() {
  const w = S.cur;
  if (!w) return;
  let best = null;
  Object.entries(w.log || {}).forEach(([id, ss]) => {
    const s = ss[ss.length - 1];
    if (s && (!best || (s.at || 0) >= (best.at || 0))) best = { id, at: s.at || 0 };
  });
  if (!best) return;
  w.log[best.id].pop();
  if (!w.log[best.id].length) delete w.log[best.id];
  endRest();
  saveCur();
  invalidate();
}

export function skipEx(exId) {
  S.cur.skipped[exId] = true;
  saveCur();
  invalidate();
}
export function unskip(exId) {
  delete S.cur.skipped[exId];
  saveCur();
  invalidate();
}
export function pairLater(pi) {
  const o = S.cur.pairOrder.filter((x) => x !== pi);
  o.push(pi);
  S.cur.pairOrder = o;
  endRest();
  saveCur();
  invalidate();
}
export function setOptional(v) {
  S.cur.optional = v;
  saveCur();
  invalidate();
}
export function saveTread(v) {
  const t = { min: num(v.min), incline: num(v.incline), speed: num(v.speed) };
  if (t.min == null || t.incline == null || t.speed == null) return $t("Bant değerlerini gir.");
  S.cur.treadmill = t;
  endRest();
  saveCur();
  invalidate();
  return null;
}
export function skipTread() {
  S.cur.treadmillSkipped = true;
  endRest();
  saveCur();
  invalidate();
}

/** Minutes since start, and an estimate (last set + 2 min) for sessions left open too long. */
export function openMinutes(w) {
  const open = Math.round((Date.now() - new Date(w.startedAt)) / 60000);
  let last = 0;
  Object.values(w.log || {}).forEach((ss) =>
    ss.forEach((x) => {
      if (x.at && x.at > last) last = x.at;
    })
  );
  let est = last ? Math.round((last - new Date(w.startedAt)) / 60000) + 2 : null;
  if (est != null && (est < 1 || est >= open)) est = null;
  return { open, est };
}

export function finishWorkout(durMin) {
  const w = S.cur;
  if (!w) return;
  if (typeof durMin === "number") w.durMin = durMin;
  w.status = "done";
  w.finishedAt = new Date().toISOString();
  saveCur();
  S.lastFinished = w.id;
  const i = S.workouts.findIndex((x) => x.id === w.id);
  if (i >= 0) S.workouts[i] = clone(w);
  else S.workouts.unshift(clone(w));
  S.cur = null;
  endRest();
  invalidate();
}

export function cancelWorkout() {
  const id = S.cur.id;
  S.workouts = S.workouts.filter((w) => w.id !== id);
  S.cur = null;
  endRest();
  delDoc("workouts/" + id);
  invalidate();
}

export function editSet(exId, i, kg, reps) {
  const s = S.cur.log[exId][i];
  const k = num(kg),
    r = num(reps);
  if (kg !== undefined) s.kg = k;
  if (r) s.reps = Math.round(r);
  saveCur();
  invalidate();
}
export function deleteSet(exId, i) {
  S.cur.log[exId].splice(i, 1);
  if (!S.cur.log[exId].length) delete S.cur.log[exId];
  saveCur();
  invalidate();
}

/* ---------- rest timer ---------- */

let restIv = null;
let AC = null;

export function primeAudio() {
  try {
    if (!AC) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (C) AC = new C();
    } else if (AC.state === "suspended") AC.resume();
  } catch (e) {
    /* audio is optional */
  }
}

function cue(n) {
  try {
    if (navigator.vibrate) navigator.vibrate(n === 1 ? [180] : [180, 110, 180]);
  } catch (e) {
    /* optional */
  }
  try {
    if (!AC) return;
    for (let i = 0; i < n; i++) {
      const o = AC.createOscillator(),
        g = AC.createGain();
      o.type = "sine";
      o.frequency.value = 880;
      const t0 = AC.currentTime + i * 0.24;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      o.connect(g);
      g.connect(AC.destination);
      o.start(t0);
      o.stop(t0 + 0.18);
    }
  } catch (e) {
    /* optional */
  }
}

export function startRest(p) {
  const rs = (p && p.restSec) || [60, 75];
  S.rest = { start: Date.now(), min: rs[0], max: rs[1], b1: false, b2: false };
  clearInterval(restIv);
  restIv = setInterval(tickRest, 500);
  invalidate();
}
function tickRest() {
  const r = S.rest;
  if (!r) return;
  const s = (Date.now() - r.start) / 1000;
  if (s >= r.min && !r.b1) {
    r.b1 = true;
    cue(1);
  }
  if (s >= r.max && !r.b2) {
    r.b2 = true;
    cue(2);
  }
  if (s > r.max + 120) endRest();
  invalidate();
}
export function endRest() {
  if (!S.rest && !restIv) return;
  S.rest = null;
  clearInterval(restIv);
  restIv = null;
  invalidate();
}
export const restElapsed = () => (S.rest ? Math.floor((Date.now() - S.rest.start) / 1000) : 0);

/* ---------- manual entry ---------- */

export function manualParts(M, p) {
  const pairs = dayPairs(p, M.day),
    opt = ((p.optional || {}).items) || [];
  const ids = new Set();
  pairs.forEach((pr) => pr.items.forEach((it) => ids.add(it.id)));
  opt.forEach((it) => ids.add(it.id));
  const items = allItems(p);
  const other = M.orig
    ? Object.keys(M.orig.log || {})
        .filter((id) => !ids.has(id))
        .map((id) => items[id] || { id, name: id })
    : [];
  return { pairs, opt, other };
}
export function manualRows(M, it) {
  const r = M.rows[it.id] || (M.rows[it.id] = []);
  while (r.length < M.sets) r.push({ kg: "", reps: "" });
  return r;
}
export function manualNew() {
  const p = activeProgram();
  const d = addDays(today(), -1);
  return {
    id: null,
    programId: p.id,
    date: d,
    day: dayAfter(p, d),
    sets: setsFor(p, weekNo(p, d)),
    rows: {},
    tread: { min: "", incline: "", speed: "" },
    dur: "",
    orig: null,
  };
}
export function manualFrom(w) {
  const rows = {};
  Object.entries(w.log || {}).forEach(([id, ss]) => {
    rows[id] = ss.map((s) => ({ kg: s.kg ?? "", reps: s.reps ?? "" }));
  });
  const t = w.treadmill || {};
  return {
    id: w.id,
    programId: w.programId || activeProgram().id,
    date: w.date,
    day: w.day,
    sets: Math.max(w.sets || 2, 1, ...Object.values(rows).map((r) => r.length)),
    rows,
    tread: { min: t.min ?? "", incline: t.incline ?? "", speed: t.speed ?? "" },
    dur: wMin(w) ?? "",
    orig: clone(w),
  };
}
/** Save a manual entry. Returns { error } or { id }. */
export function saveManual(M) {
  const p = programById(M.programId);
  const items = allItems(p);
  const { pairs, opt, other } = manualParts(M, p);
  if (!M.date || M.date > today()) return { error: $t("Bugün ya da daha eski bir tarih seç.") };
  const ids = [];
  pairs.forEach((pr) => pr.items.forEach((it) => ids.push(it.id)));
  const optIds = opt.map((it) => it.id);
  other.forEach((it) => ids.push(it.id));
  const log = {};
  let optLogged = false;
  ids.concat(optIds).forEach((id) => {
    const it = items[id] || {};
    const ss = (M.rows[id] || [])
      .map((r) => ({ kg: it.type === "bodyweight" ? null : num(r.kg), reps: num(r.reps) }))
      .filter((s) => s.reps && s.reps > 0);
    if (ss.length) {
      const oa = ((M.orig || {}).log || {})[id] || [];
      log[id] = ss.map((s, i) => ({ kg: s.kg, reps: Math.round(s.reps), at: (oa[i] && oa[i].at) || null }));
      if (optIds.includes(id)) optLogged = true;
    }
  });
  const tm = num(M.tread.min),
    hasT = tm != null && tm > 0;
  if (!Object.keys(log).length && !hasT) return { error: $t("En az bir set ya da bant süresi gir.") };
  const dm = num(M.dur);
  if (dm != null && (dm < 1 || dm > 600)) return { error: $t("Toplam süre 1 ile 600 dakika arasında olmalı.") };
  const base = treadSuggest(p).base,
    o = M.orig || {},
    same = o.date === M.date;
  const w = {
    id: M.id || "w" + Date.now(),
    date: M.date,
    day: M.day,
    week: weekNo(p, M.date),
    sets: M.sets,
    programId: p.id,
    startedAt: same && o.startedAt ? o.startedAt : new Date(M.date + "T07:00:00").toISOString(),
    finishedAt: same && o.finishedAt ? o.finishedAt : new Date(M.date + "T08:00:00").toISOString(),
    status: "done",
    pairOrder: pairs.map((_, i) => i),
    log,
    skipped: {},
    optional: optLogged ? "yes" : "no",
    treadmill: hasT ? { min: tm, incline: num(M.tread.incline) ?? base.incline, speed: num(M.tread.speed) ?? base.speed } : null,
    treadmillSkipped: !hasT,
    manual: true,
  };
  if (dm != null) w.durMin = Math.round(dm);
  S.workouts = S.workouts
    .filter((x) => x.id !== w.id)
    .concat([clone(w)])
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const d = clone(w);
  delete d.id;
  writeDoc("workouts/" + w.id, d);
  invalidate();
  return { id: w.id };
}

export function deleteWorkout(id) {
  const w = S.workouts.find((x) => x.id === id);
  S.workouts = S.workouts.filter((x) => x.id !== id);
  if (S.lastFinished === id) S.lastFinished = null;
  delDoc("workouts/" + id);
  invalidate();
  return w;
}
export function restoreWorkout(w) {
  if (!w) return;
  S.workouts = S.workouts.concat([clone(w)]).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const d = clone(w);
  delete d.id;
  writeDoc("workouts/" + w.id, d);
  invalidate();
}

/* ---------- program editing ---------- */

export function newItem() {
  return { id: "ex" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: "", step: 5 };
}
export function peItems(P, d, pi) {
  if (d === "opt") return (P.optional || (P.optional = { name: $t("Zaman kalırsa"), sets: 2, items: [] })).items;
  return P.days[d].pairs[pi].items;
}
export function peArchive(P, it) {
  const n = String(it.name || "").trim();
  if (n) (P.archive = P.archive || {})[it.id] = { id: it.id, name: n, type: it.type || "weight" };
}
/** Default incline-walk block added when the editor's treadmill switch is turned on. */
export const DEFAULT_TREAD = () => ({
  start: { min: 20, incline: 5, speed: 5 },
  inclineTarget: 10,
  inclineMax: 12,
  speedMax: 6,
  minMax: 35,
  notes: [],
});
export function editorDraft(fresh) {
  const p = fresh || activeProgram();
  if (!p) return null;
  return {
    P: clone(p),
    G: { s1: setsFor(p, 1), s2: setsFor(p, 2), repMin: p.repMin, repMax: p.repMax, rest0: (p.restSec || [60, 90])[0], rest1: (p.restSec || [60, 90])[1] },
  };
}
/** Validate and persist an edited program. Returns an error message or null. */
export function saveProgram(P, G) {
  const clean = (it) => {
    const o = { id: it.id, name: String(it.name || "").trim() };
    if (it.type && it.type !== "weight") o.type = it.type;
    if (o.type !== "bodyweight") o.step = Math.max(0.5, num(it.step) || 5);
    const n = String(it.note || "").trim();
    if (n) o.note = n;
    const f = +it.floor;
    if (f === 1 || f === 2) o.floor = f;
    return o;
  };
  const days = {};
  dayKeys(P).forEach((k) => {
    const pairs = P.days[k].pairs
      .map((pr) => ({ items: pr.items.map(clean).filter((it) => it.name) }))
      .filter((pr) => pr.items.length);
    if (pairs.length) days[k] = { pairs };
  });
  if (!Object.keys(days).length) return $t("Programda en az bir hareket olmalı.");
  P.days = days;
  P.dayOrder = Object.keys(days);
  if (P.optional) P.optional.items = (P.optional.items || []).map(clean).filter((it) => it.name);
  const iv = (v, d, lo, hi) => {
    const x = num(v);
    return x == null ? d : Math.min(hi, Math.max(lo, Math.round(x)));
  };
  P.sets = [
    { fromWeek: 1, count: iv(G.s1, 2, 1, 8) },
    { fromWeek: 2, count: iv(G.s2, 3, 1, 8) },
  ];
  let a = iv(G.repMin, 10, 1, 50),
    c = iv(G.repMax, 12, 1, 50);
  if (a > c) [a, c] = [c, a];
  P.repMin = a;
  P.repMax = c;
  let r0 = iv(G.rest0, 60, 10, 600),
    r1 = iv(G.rest1, 75, 10, 600);
  if (r0 > r1) [r0, r1] = [r1, r0];
  P.restSec = [r0, r1];
  delete P.rules;
  const i = S.programs.findIndex((x) => x.id === P.id);
  if (i >= 0) S.programs[i] = P;
  else S.programs.push(P);
  writeDoc("programs/" + P.id, P);
  S.swap = 0;
  invalidate();
  return null;
}

/** Schedule settings that apply immediately to the active program. */
export function updateProgram(patch) {
  const P = activeProgram();
  if (!P) return;
  Object.assign(P, patch);
  writeDoc("programs/" + P.id, P);
  invalidate();
}
export function toggleTrainDay(g) {
  const P = activeProgram();
  if (!P) return;
  const td = trainDays(P).slice();
  const i = td.indexOf(g);
  if (i >= 0) td.splice(i, 1);
  else td.push(g);
  td.sort((x, y) => x - y);
  updateProgram({ trainingDays: td });
}

export const rulesFor = (p) => [
  $t("Aynı çiftteki hareketleri arka arkaya yap, sonra {a}–{b} sn dinlen, sonra tekrarla.", { a: p.restSec[0], b: p.restSec[1] }),
  $t("Seti 2-3 tekrar yedekte bırakarak bitir."),
  $t("Bir hareketin tüm setlerinde temiz formla {n} tekrar yapınca bir sonraki sefer 1 kademe artır.", { n: p.repMax }),
];
