// Nutrition: the dietitian's plan, meal check-ins, and drinks (water, coffee, tea, custom).
// The app never changes portions or calories: it only shows the plan and records what happened.
//
//   plans/{id}:  { validFrom, title, by, goal, water, labels, listNote, fruitNote, fruits,
//                  weekday:[{id,name,time,options:[{label,lines}]}], weekend:[…] }
//   meals/{date}: { date, planId, dayType, list?, entries:{mealId:{status,time,option,reason?,note?}}, updatedAt, note? }
//   intake/{date}: { date, water (L), americano, filtre, turk, cay, soda, other:{name:n}, lastCoffee, updatedAt }

import { S, invalidate } from "../core/state.js";
import { writeDoc, saveSettings } from "../core/db.js";
import { clone, today, isWeekend, toMin, fromMin, nowHM, addDays, mondayOf, diffDays } from "../core/time.js";
import { calFlag } from "./calendar.js";
import { $t, $tk } from "../core/i18n.js";

export const STATUS = {
  ate: { get label() { return $t("Plana uygun"); }, tone: "good" },
  equiv: { get label() { return $t("Muadil yedim"); }, tone: "good" },
  different: { get label() { return $t("Plan dışı"); }, tone: "warn" },
  skipped: { get label() { return $t("Atladım"); }, tone: "idle" },
};
export const STATUS_ORDER = ["ate", "equiv", "different", "skipped"];
export const REASONS = [
  ["disari", $tk("Dışarıdaydım")],
  ["unuttum", $tk("Yanıma almayı unuttum")],
  ["bulamadim", $tk("Listedekini bulamadım")],
  ["diger", $tk("Diğer")],
];
export const mealOk = (e) => !!e && (e.status === "ate" || e.status === "equiv");

/* ---------- plan ---------- */

export function activePlan(date) {
  if (!S.plans.length) return null;
  const ps = [...S.plans].sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
  return ps.find((p) => p.validFrom <= date) || ps[ps.length - 1];
}
export function listOf(date) {
  const l = (S.meals[date] || {}).list;
  return l === "weekday" || l === "weekend" ? l : isWeekend(date) ? "weekend" : "weekday";
}
export const listLabel = (p, k) =>
  (p && p.labels && p.labels[k]) || (k === "weekend" ? $t("Hafta sonu listesi") : $t("Hafta içi listesi"));
export function mealsFor(date) {
  const p = activePlan(date);
  if (!p) return [];
  return p[listOf(date)] || [];
}
export const dayEntries = (date) => (S.meals[date] || {}).entries || {};
/** Meal display name without a time range in parentheses: "Kahvaltı (11:00–12:00)" → "Kahvaltı". */
export const mealName = (m) => String(m.name || "").replace(/\s*\([^)]*\)\s*$/, "");

/**
 * When a meal is eaten 15+ minutes late, the following meals shift by the same delay,
 * so the day keeps its spacing. A skipped meal resets the shift.
 */
export function shiftedTimes(date) {
  const ms = mealsFor(date),
    en = dayEntries(date);
  let delay = 0;
  const out = {};
  ms.forEach((m) => {
    const plan = toMin(m.time);
    out[m.id] = { plan: m.time, shown: fromMin(plan + delay), shifted: delay >= 15 };
    const e = en[m.id];
    if (e && e.time && (e.status === "ate" || e.status === "equiv" || e.status === "different")) {
      const d = toMin(e.time) - plan;
      delay = d >= 15 ? d : 0;
    } else if (e && e.status === "skipped") delay = 0;
  });
  return out;
}
export function nextMeal(date) {
  const en = dayEntries(date);
  return mealsFor(date).find((m) => !en[m.id]);
}
/**
 * The meal to focus on now: the first unmarked meal that is not more than an hour overdue
 * (an earlier forgotten meal should not hide lunch). Falls back to the last unmarked one.
 */
export function focusMeal(date, nowM) {
  const ms = mealsFor(date),
    en = dayEntries(date),
    sh = shiftedTimes(date);
  const open = ms.filter((m) => !en[m.id]);
  if (!open.length) return null;
  return open.find((m) => toMin(sh[m.id].shown) + 60 >= nowM) || open[open.length - 1];
}
/** Unmarked meals whose time passed more than an hour ago. */
export function overdueMeals(date, nowM) {
  const en = dayEntries(date),
    sh = shiftedTimes(date);
  return mealsFor(date).filter((m) => !en[m.id] && toMin(sh[m.id].shown) + 60 < nowM);
}
export function mealProgress(date) {
  const ms = mealsFor(date),
    en = dayEntries(date);
  return { total: ms.length, marked: ms.filter((m) => en[m.id]).length, ok: ms.filter((m) => mealOk(en[m.id])).length };
}

/* ---------- meal mutations ---------- */

export function saveMeals(date, entries, extra) {
  const plan = activePlan(date);
  const cur = S.meals[date] || {};
  const d = { date, planId: plan ? plan.id : null, dayType: listOf(date), entries, updatedAt: new Date().toISOString() };
  if (cur.list) d.list = cur.list;
  if (cur.note) d.note = cur.note;
  Object.assign(d, extra || {});
  S.meals[date] = d;
  invalidate();
  return writeDoc("meals/" + date, d);
}

/** Mark a meal. Returns the previous entry (for Undo). */
export function markMeal(date, id, status, option) {
  const E = clone(dayEntries(date)) || {};
  const prev = E[id] ? clone(E[id]) : null;
  const e = E[id] || (E[id] = {});
  e.status = status;
  if (!e.time) {
    const m = mealsFor(date).find((x) => x.id === id);
    e.time = date === today() ? nowHM() : m ? m.time : "";
  }
  e.option = option ?? e.option ?? 0;
  if (status === "ate") {
    delete e.reason;
    delete e.note;
  } else if (!e.reason && calFlag(date, "away")) e.reason = "disari";
  saveMeals(date, E);
  return prev;
}
export function setMealField(date, id, patch) {
  const E = clone(dayEntries(date)) || {};
  const e = E[id] || (E[id] = {});
  Object.entries(patch).forEach(([k, v]) => {
    if (v == null || v === "") delete e[k];
    else e[k] = v;
  });
  saveMeals(date, E);
}
export function restoreMeal(date, id, prev) {
  const E = clone(dayEntries(date)) || {};
  if (prev) E[id] = prev;
  else delete E[id];
  saveMeals(date, E);
}
export function clearMeal(date, id) {
  const E = clone(dayEntries(date)) || {};
  const prev = E[id] ? clone(E[id]) : null;
  delete E[id];
  saveMeals(date, E);
  return prev;
}
export function setList(date, k) {
  if (listOf(date) === k) return;
  S.meals[date] = Object.assign({}, S.meals[date] || { date }, { list: k });
  saveMeals(date, dayEntries(date));
}
export function setDayNote(date, note) {
  const n = String(note || "").trim().slice(0, 1000);
  const cur = Object.assign({}, S.meals[date] || { date });
  if (n) cur.note = n;
  else delete cur.note;
  S.meals[date] = cur;
  const d = Object.assign({}, cur);
  delete d.id;
  if (!d.entries) d.entries = {};
  d.dayType = d.dayType || listOf(date);
  d.updatedAt = new Date().toISOString();
  writeDoc("meals/" + date, d);
  invalidate();
}

/** Share of planned meals marked "ok" over a date range (inclusive), counting only days with any mark. */
export function adherence(from, to) {
  let ok = 0,
    tot = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const en = dayEntries(d);
    if (!Object.keys(en).length) continue;
    mealsFor(d).forEach((m) => {
      tot++;
      if (mealOk(en[m.id])) ok++;
    });
  }
  return tot ? ok / tot : null;
}

/* ---------- drinks ---------- */

export const DRINKS = [
  ["americano", "Americano"],
  ["filtre", $tk("Filtre kahve")],
  ["turk", $tk("Türk kahvesi")],
  ["cay", $tk("Çay")],
  ["soda", "Soda"],
];
export const COFFEE = ["americano", "filtre", "turk"];
export const drinkLabel = (k) => $t((DRINKS.find((d) => d[0] === k) || [k, k])[1]);

export const intakeOf = (d) => S.intake[d] || { date: d, water: 0, americano: 0, filtre: 0, lastCoffee: "" };
export const customDrinks = () => (Array.isArray(S.settings.drinks) ? S.settings.drinks : []);
export const coffeeN = (x) => (x ? COFFEE.reduce((a, k) => a + (x[k] || 0), 0) : 0);
export const otherN = (x) => (x && x.other ? Object.values(x.other).reduce((a, v) => a + (+v || 0), 0) : 0);
export function drinkText(x) {
  x = x || {};
  const o = Object.entries(x.other || {})
    .filter((e) => e[1] > 0)
    .map((e) => e[0] + " " + e[1]);
  return (
    "su " + (x.water || 0) + " L, americano " + (x.americano || 0) + ", filtre " + (x.filtre || 0) +
    ", türk kahvesi " + (x.turk || 0) + ", çay " + (x.cay || 0) + ", soda " + (x.soda || 0) +
    (o.length ? ", diğer: " + o.join(", ") : "")
  );
}
/** Daily water target from settings (default 2.5 L, +0.5 L on training days). */
export function waterCfg() {
  const w = S.settings.water || {};
  const base = +w.base > 0 ? +w.base : 2.5;
  const extra = w.extra != null && w.extra !== "" && +w.extra >= 0 ? +w.extra : 0.5;
  return { base, extra };
}
export function waterTarget(d) {
  const c = waterCfg();
  const trained = S.workouts.some((x) => x.date === d) || (S.cur && S.cur.date === d);
  return Math.round((c.base + (trained ? c.extra : 0)) * 100) / 100;
}
/** Linear pace from 09:00 to 21:00, in quarter litres. */
export function waterDue(t, nowM) {
  const tg = waterTarget(t),
    m = nowM ?? toMin(nowHM()),
    f = Math.max(0, Math.min(1, (m - 540) / 720));
  return Math.round(tg * f * 4) / 4;
}

function saveIntake(x) {
  x.updatedAt = new Date().toISOString();
  S.intake[x.date] = x;
  const d = Object.assign({}, x);
  delete d.id;
  invalidate();
  return writeDoc("intake/" + x.date, d);
}
export function addWater(date, liters) {
  const x = clone(intakeOf(date));
  const prev = x.water || 0;
  x.water = Math.max(0, Math.round((prev + liters) * 100) / 100);
  saveIntake(x);
  return prev;
}
export function setWater(date, liters) {
  const x = clone(intakeOf(date));
  const prev = x.water || 0;
  x.water = Math.max(0, Math.round(liters * 100) / 100);
  saveIntake(x);
  return prev;
}
/** Add (+1) or remove (−1) a standard drink. */
export function addDrink(date, k, v = 1) {
  const x = clone(intakeOf(date));
  x[k] = Math.max(0, (x[k] || 0) + v);
  if (v > 0 && COFFEE.includes(k) && date === today()) x.lastCoffee = nowHM();
  saveIntake(x);
}
export function addOther(date, name, v = 1) {
  const x = clone(intakeOf(date));
  x.other = x.other || {};
  x.other[name] = Math.max(0, (x.other[name] || 0) + v);
  if (!x.other[name]) delete x.other[name];
  saveIntake(x);
}
/** Register a custom drink name (max 10). Returns { key } for a standard drink, { name } or { error }. */
export function ensureCustomDrink(raw) {
  const n = String(raw || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 24);
  if (!n) return { error: $t("İçeceğin adını yaz.") };
  const lower = n.toLocaleLowerCase("tr");
  const std = DRINKS.find((d) => d[1].toLocaleLowerCase("tr") === lower || $t(d[1]).toLocaleLowerCase("tr") === lower);
  if (std) return { key: std[0] };
  const list = customDrinks().slice(),
    ex = list.find((v) => v.toLocaleLowerCase("tr") === lower);
  if (ex) return { name: ex };
  if (list.length >= 10) return { error: $t("En fazla 10 özel içecek tutuluyor. Önce birini listeden kaldır.") };
  list.push(n);
  saveSettings({ drinks: list });
  return { name: n };
}
export function removeCustomDrink(n) {
  saveSettings({ drinks: customDrinks().filter((v) => v !== n) });
}

/** Days this week (Mon..t) with any meal marked / water target reached. */
export function weekNutrition(t) {
  const mon = mondayOf(t),
    n = diffDays(mon, t) + 1;
  let meal = 0,
    water = 0;
  for (let i = 0; i < n; i++) {
    const d = addDays(mon, i);
    if (Object.keys(dayEntries(d)).length) meal++;
    const x = S.intake[d];
    if (x && (x.water || 0) >= waterTarget(d)) water++;
  }
  return { n, meal, water };
}

/* ---------- plan editing ---------- */
// The editor works on a draft where each option's lines are one text block (a line per row).
// Meal ids are kept, so marks already made for a meal stay attached after edits.

const PLAN_KEYS = ["weekday", "weekend"];
const mealUid = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const RE_HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_YMD = /^\d{4}-\d{2}-\d{2}$/;

export const newPlanMeal = (time = "12:00") => ({ id: mealUid(), name: "", time, options: [{ label: "", text: "" }] });

const toDraftList = (ms) =>
  (ms || []).map((m) => ({
    id: m.id || mealUid(),
    name: m.name || "",
    time: m.time || "12:00",
    options: (m.options && m.options.length ? m.options : [{ label: "", lines: [] }]).map((o) => ({
      label: o.label || "",
      text: (o.lines || []).join("\n"),
      note: o.note || "",
    })),
  }));

/**
 * Draft for the plan editor. mode "edit" edits the active plan in place; "new" starts a new
 * plan valid from today (the old one stays for past days); with no plan yet, an empty one.
 */
export function planDraft(mode) {
  const cur = activePlan(today());
  if (!cur || mode === "blank")
    return {
      id: null,
      title: $t("Beslenme planım"),
      by: "",
      validFrom: today(),
      listNote: "",
      weekday: [newPlanMeal("08:30"), newPlanMeal("13:00"), newPlanMeal("19:30")],
      weekend: [],
      split: false,
      keep: {},
    };
  const { id, title, by, validFrom, listNote, weekday, weekend, ...keep } = clone(cur);
  const wd = toDraftList(weekday);
  const we = toDraftList(weekend);
  const same = JSON.stringify(weekday || []) === JSON.stringify(weekend || []);
  return {
    id: mode === "new" ? null : id,
    title: title || "",
    by: by || "",
    validFrom: mode === "new" ? today() : validFrom || today(),
    listNote: listNote || "",
    weekday: wd,
    weekend: same ? [] : we,
    split: !same && we.length > 0,
    keep,
  };
}

/** Validate and save a plan draft. Returns an error message or null. */
export function savePlan(D) {
  if (!RE_YMD.test(D.validFrom || "")) return $t("Geçerlilik tarihini seç.");
  const fix = (ms, which) => {
    const out = [];
    for (const m of ms) {
      const name = String(m.name || "").trim();
      const opts = (m.options || [])
        .map((o) => {
          const lines = String(o.text || "")
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean);
          const o2 = { label: String(o.label || "").trim(), lines };
          const note = String(o.note || "").trim();
          if (note) o2.note = note;
          return o2;
        })
        .filter((o) => o.label || o.lines.length);
      if (!name && !opts.length) continue;
      if (!name) return { error: $t("{list}: adı boş bir öğün var.", { list: which }) };
      if (!RE_HM.test(m.time || "")) return { error: $t("{list}: “{name}” için saat seç.", { list: which, name }) };
      opts.forEach((o, i) => {
        if (!o.label) o.label = opts.length > 1 ? $t("Seçenek {n}", { n: i + 1 }) : $t("Plan");
      });
      if (!opts.length) opts.push({ label: $t("Plan"), lines: [] });
      out.push({ id: m.id || mealUid(), name, time: m.time, options: opts });
    }
    out.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    return { list: out };
  };
  const wd = fix(D.weekday, $t("Hafta içi"));
  if (wd.error) return wd.error;
  if (!wd.list.length) return $t("En az bir öğün ekle.");
  let we = { list: clone(wd.list) };
  if (D.split) {
    we = fix(D.weekend, $t("Hafta sonu"));
    if (we.error) return we.error;
    if (!we.list.length) return $t("Hafta sonu listesi boş. Ayrı listeyi kapat ya da öğün ekle.");
  }
  const id = D.id || D.validFrom;
  const doc = Object.assign({}, D.keep || {}, {
    validFrom: D.validFrom,
    title: String(D.title || "").trim() || $t("Beslenme planı"),
    by: String(D.by || "").trim(),
    listNote: String(D.listNote || "").trim(),
    weekday: wd.list,
    weekend: we.list,
  });
  const i = S.plans.findIndex((p) => p.id === id);
  const full = Object.assign({ id }, doc);
  if (i >= 0) S.plans[i] = full;
  else S.plans.push(full);
  writeDoc("plans/" + id, doc);
  invalidate();
  return null;
}
export { PLAN_KEYS };
