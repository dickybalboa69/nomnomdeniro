// Domain unit tests: run with `node --test test/`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { S } from "../src/core/state.js";
import { setClock, n1, n2, sign, fhm, mondayOf, addDays, diffDays, toMin, fromMin, num } from "../src/core/time.js";
import * as N from "../src/domain/nutrition.js";
import * as T from "../src/domain/training.js";
import * as L from "../src/domain/life.js";
import { html, raw, esc } from "../src/core/dom.js";

const at = (iso) => setClock(() => new Date(iso));

test("time helpers format Turkish numbers and durations", () => {
  assert.equal(n1(78.3), "78,3");
  assert.equal(n1(95), "95");
  assert.equal(n2(2.75), "2,75");
  assert.equal(sign(-1.94), "−1,9");
  assert.equal(sign(0.04), "0");
  assert.equal(fhm(65), "1 sa 5 dk");
  assert.equal(fhm(40), "40 dk");
  assert.equal(mondayOf("2026-11-29"), "2026-11-23");
  assert.equal(mondayOf("2026-11-30"), "2026-11-30");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(diffDays("2026-11-29", "2027-01-01"), 33);
  assert.equal(toMin("19:30"), 1170);
  assert.equal(fromMin(1440 + 30), "00:30");
  assert.equal(num("2,5"), 2.5);
  assert.equal(num(""), null);
});

test("html escapes values and keeps nested templates", () => {
  const evil = '<img src=x onerror="alert(1)">';
  const out = String(html`<p title="${evil}">${evil}${html`<b>${"ok"}</b>`}${raw("<i>t</i>")}</p>`);
  assert.ok(!out.includes("<img"));
  assert.ok(out.includes("&lt;img"));
  assert.ok(out.includes("<b>ok</b>"));
  assert.ok(out.includes("<i>t</i>"));
  assert.equal(String(html`<b aria-pressed="${true}">`), '<b aria-pressed="true">');
  assert.equal(esc(`"'&`), "&quot;&#39;&amp;");
});

const PLAN = {
  id: "p1",
  validFrom: "2026-11-29",
  weekday: [
    { id: "kahvalti", name: "Kahvaltı", time: "09:00", options: [{ label: "A", lines: [] }] },
    { id: "ogle", name: "Öğle", time: "12:00", options: [{ label: "A", lines: [] }] },
    { id: "ara2", name: "Ara öğün", time: "16:30", options: [{ label: "A", lines: [] }] },
  ],
  weekend: [{ id: "kahvalti", name: "Kahvaltı (11:00–12:00)", time: "11:00", options: [{ label: "A", lines: [] }] }],
};

test("meals shift after a late meal and reset after a skipped one", () => {
  S.plans = [PLAN];
  S.meals = {
    "2026-11-30": { entries: { kahvalti: { status: "equiv", time: "09:40" } } },
  };
  const sh = N.shiftedTimes("2026-11-30");
  assert.equal(sh.ogle.shown, "12:40");
  assert.equal(sh.ogle.shifted, true);
  S.meals["2026-11-30"].entries.ogle = { status: "skipped" };
  assert.equal(N.shiftedTimes("2026-11-30").ara2.shown, "16:30");
  assert.equal(N.listOf("2026-11-29"), "weekend");
  assert.equal(N.mealName(PLAN.weekend[0]), "Kahvaltı");
});

test("water target defaults to 2.5 L (+0.5 on a training day) and follows settings; due pace is linear 09–21", () => {
  S.settings = {};
  S.workouts = [];
  S.cur = null;
  assert.equal(N.waterTarget("2026-11-30"), 2.5);
  S.workouts = [{ id: "w", date: "2026-11-30", status: "done" }];
  assert.equal(N.waterTarget("2026-11-30"), 3);
  S.settings = { water: { base: 3, extra: 0.5 } };
  assert.equal(N.waterTarget("2026-11-30"), 3.5);
  S.workouts = [];
  assert.equal(N.waterDue("2026-11-30", 9 * 60), 0);
  assert.equal(N.waterDue("2026-11-30", 15 * 60), 1.5);
  assert.equal(N.waterDue("2026-11-30", 22 * 60), 3);
});

const PROG = {
  id: "p",
  startDate: "2026-11-16",
  dayOrder: ["A", "B"],
  days: {
    A: { pairs: [{ items: [{ id: "bench", name: "Bench", step: 2.5 }, { id: "curl", name: "Curl", step: 40 }] }] },
    B: { pairs: [{ items: [{ id: "chin", name: "Chin", step: 5, type: "assisted" }] }] },
  },
  repMin: 10,
  repMax: 12,
  restSec: [60, 75],
  sets: [
    { count: 2, fromWeek: 1 },
    { count: 3, fromWeek: 2 },
  ],
  treadmill: { start: { min: 25, incline: 6.5, speed: 5 }, inclineTarget: 10, speedMax: 6, inclineMax: 12, minMax: 35 },
};

test("progression: +1 step only when every set reached repMax; suspicious steps never auto-bump", () => {
  at("2026-11-30T08:00:00");
  S.programs = [PROG];
  S.cur = null;
  S.workouts = [
    {
      id: "w2",
      date: "2026-11-28",
      day: "A",
      sets: 2,
      status: "done",
      startedAt: "2026-11-28T05:00:00Z",
      log: {
        bench: [
          { kg: 40, reps: 12 },
          { kg: 40, reps: 12 },
        ],
        curl: [
          { kg: 30, reps: 12 },
          { kg: 30, reps: 12 },
        ],
      },
    },
  ];
  const w = { log: {} };
  const bench = PROG.days.A.pairs[0].items[0];
  const curl = PROG.days.A.pairs[0].items[1];
  assert.deepEqual(T.prefill(bench, 1, w, PROG), { kg: 42.5, reps: 10, bumped: true });
  const pc = T.prefill(curl, 1, w, PROG);
  assert.equal(pc.kg, 30);
  assert.equal(pc.warnStep, true);
  S.workouts[0].log.bench[1].reps = 11;
  assert.equal(T.prefill(bench, 1, w, PROG).bumped, undefined);
  assert.equal(T.nextDay(), "B");
  assert.equal(T.setsFor(PROG, 1), 2);
  assert.equal(T.setsFor(PROG, 3), 3);
});

test("session steps walk supersets round by round, then treadmill and finish", () => {
  S.programs = [PROG];
  const w = { programId: "p", day: "A", sets: 2, pairOrder: [0], log: {}, skipped: {}, optional: null, treadmill: null };
  const st = T.steps(w).map((s) => (s.kind === "set" ? s.ex.id + s.r : s.kind));
  assert.deepEqual(st, ["bench1", "curl1", "bench2", "curl2", "tread", "finish"]);
  w.log.bench = [{ kg: 40, reps: 10 }];
  assert.equal(T.currentStep(w).ex.id, "curl");
  w.skipped.curl = true;
  assert.equal(T.currentStep(w).ex.id, "bench");
  assert.equal(T.currentStep(w).r, 2);
  assert.deepEqual(T.setCounts(w), { total: 2, done: 1 });
});

test("treadmill: one change at a time, only after a week and two sessions", () => {
  at("2026-11-30T08:00:00");
  S.cur = null;
  S.workouts = [
    { id: "b", date: "2026-11-28", treadmill: { min: 25, incline: 7, speed: 5.5 } },
    { id: "a", date: "2026-11-21", treadmill: { min: 25, incline: 7, speed: 5.5 } },
  ];
  const ts = T.treadSuggest(PROG);
  assert.deepEqual(ts.sug, { min: 25, incline: 8, speed: 5.5 });
  S.workouts[1].treadmill.incline = 6;
  assert.equal(T.treadSuggest(PROG).sug, null);
});

test("weight trend is a least-squares weekly rate; goal pace uses the last measurement", () => {
  S.settings = {};
  S.measurements = [
    { date: "2026-10-24", weight: 84.0 },
    { date: "2026-11-07", weight: 81.9 },
    { date: "2026-11-21", weight: 80.2 },
    { date: "2026-11-29", weight: 78.3 },
  ];
  const tr = L.trend();
  assert.ok(tr.perWeek < -1 && tr.perWeek > -1.3, String(tr.perWeek));
  assert.equal(L.goal(), null);
  assert.equal(L.neededPace(), null);
  S.settings = { goal: { w: 72.5, d: "2027-01-01" } };
  const need = L.neededPace();
  assert.ok(need < -1.1 && need > -1.3, String(need));
  assert.equal(L.goal().w, 72.5);
});

test("work balance: full-day rule and class-day agreement", () => {
  S.work = {
    "2026-11-23": { date: "2026-11-23", in: "09:00", out: "18:00", target: 540, cls: false },
    "2026-11-24": { date: "2026-11-24", in: "09:00", out: "17:00", target: 540, cls: true, clsOut: "17:00" },
  };
  const s = L.wSum("2026-11-23", "2026-11-29");
  assert.equal(s.n, 2);
  assert.equal(s.full, 60);
  assert.equal(s.agreed, 0);
  assert.equal(L.fbal(60), "1 sa eksik");
});

test("plan editor: draft round-trips, saves sorted meals and keeps meal ids", () => {
  at("2026-12-02T10:00:00");
  const written = [];
  S.db = { doc: (p) => ({ set: async (d) => written.push([p, d]) }) };
  S.plans = [];
  const D = N.planDraft("blank");
  assert.equal(D.weekday.length, 3);
  D.weekday[0].name = "Kahvaltı";
  D.weekday[0].options[0].text = "Yumurta\n\n Peynir ";
  D.weekday[1].name = "Akşam";
  D.weekday[1].time = "19:30";
  D.weekday[2].name = "Öğle";
  D.weekday[2].time = "13:00";
  assert.equal(N.savePlan(D), null);
  const p = S.plans[0];
  assert.equal(p.id, "2026-12-02");
  assert.deepEqual(p.weekday.map((m) => m.name), ["Kahvaltı", "Öğle", "Akşam"]);
  assert.deepEqual(p.weekday[0].options[0].lines, ["Yumurta", "Peynir"]);
  assert.equal(p.weekday[0].options[0].label, "Plan");
  assert.deepEqual(p.weekend, p.weekday);
  assert.equal(written[0][0], "plans/2026-12-02");
  const E = N.planDraft("edit");
  assert.equal(E.id, "2026-12-02");
  assert.equal(E.weekday[0].id, p.weekday[0].id);
  E.weekday[0].name = "";
  E.weekday[0].options[0].text = "x";
  assert.match(N.savePlan(E), /adı boş/);
  S.db = null;
});

test("examples: a sample plan and program in the app's shapes, no personal data", async () => {
  at("2026-12-02T10:00:00");
  const X = await import("../src/domain/examples.js");
  const p = X.examplePlan();
  assert.ok(p.weekday.length && p.weekend.length);
  p.weekday.forEach((m) => assert.match(m.time, /^\d\d:\d\d$/));
  const g = X.exampleProgram();
  assert.deepEqual(T.dayKeys(g), ["A", "B"]);
  assert.ok(T.dayPairs(g, "A").length > 0);
  const txt = JSON.stringify([p, g]);
  assert.ok(!/"by":"[^"]/.test(JSON.stringify(p)), "example plan has no author");
});

test("a program without treadmill has no treadmill step", () => {
  S.workouts = [];
  S.cur = null;
  S.programs = [{ id: "q", startDate: "2026-01-01", dayOrder: ["A"], days: { A: { pairs: [{ items: [{ id: "a", name: "Row", step: 5 }] }] } }, repMin: 8, repMax: 12, restSec: [60, 90], sets: [{ count: 1, fromWeek: 1 }] }];
  const w = { id: "w1", programId: "q", day: "A", sets: 1, log: {} };
  assert.deepEqual(T.steps(w).map((s) => s.kind), ["set", "finish"]);
  S.programs[0].treadmill = T.DEFAULT_TREAD();
  assert.deepEqual(T.steps(w).map((s) => s.kind), ["set", "tread", "finish"]);
});
