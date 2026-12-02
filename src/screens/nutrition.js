// Beslenme: the dietitian's plan for a day, one card per meal, drinks and the plan itself.
// Marking a meal is one tap; details (option, reason, note, time) are there when needed.

import { S, invalidate } from "../core/state.js";
import { html, raw } from "../core/dom.js";
import { registerView, registerActions, registerInputs, haptic, afterRender } from "../core/render.js";
import { isLoaded } from "../core/db.js";
import { today, addDays, pd, TR_DAY_S, TR_DAY, fd, fdLong, relDay, n1, n2, num, toMin, nowMin, fhm, RE_TIME } from "../core/time.js";
import { icon } from "../ui/icons.js";
import { head, section, seg, badge, empty, err } from "../ui/kit.js";
import { toast } from "../ui/toast.js";
import { openSheet, closeSheet, registerSheet, patchSheet } from "../ui/sheet.js";
import * as N from "../domain/nutrition.js";
import { planEditorView } from "./plan.js";
import { IS_ANDROID } from "../platform/target.js";
import { $t } from "../core/i18n.js";

const optKey = (d, id) => d + "|" + id;

/* ---------- meal editor (shared by the screen and the sheet) ---------- */

function optionsBlock(date, m, e) {
  const k = optKey(date, m.id);
  const cur = e ? e.option ?? 0 : S.ui.mealOpt?.[k] ?? 0;
  const o = m.options[cur] || m.options[0];
  return html`${m.options.length > 1
      ? html`<div class="chips mt12">
          ${m.options.map(
            (op, i) => html`<button type="button" class="chip" aria-pressed="${i === cur}" data-a="mealOpt" data-date="${date}" data-id="${m.id}" data-i="${i}">${op.label}</button>`
          )}
        </div>`
      : html`<div class="opt-label mt12">${o.label}</div>`}
    <ul class="lines">
      ${(o.lines || []).map((l) => html`<li>${l}</li>`)}
    </ul>
    ${o.note ? html`<p class="note">${o.note}</p>` : ""}`;
}

const STATUS_ICON = { ate: "check", equiv: "swap", different: "x", skipped: "skip" };

function statusGrid(date, m, e) {
  return html`<div class="status-grid mt16">
    ${N.STATUS_ORDER.map((s) => {
      const on = e && e.status === s;
      return html`<button type="button" class="status-btn ${on ? "is-on" : ""} is-${s}" aria-pressed="${!!on}" data-a="mealMark" data-date="${date}" data-id="${m.id}" data-s="${s}">
        ${icon(STATUS_ICON[s], 18)}<span>${N.STATUS[s].label}</span>
      </button>`;
    })}
  </div>`;
}

function detailBlock(date, m, e) {
  if (!e) return "";
  const showReason = e.status !== "ate";
  const showNote = e.status === "equiv" || e.status === "different";
  return html`<div class="meal-detail mt16">
    ${showReason
      ? html`<div class="field-label">${$t("Neden? (isteğe bağlı)")}</div>
          <div class="chips mt8">
            ${N.REASONS.map(
              ([k, l]) => html`<button type="button" class="chip" aria-pressed="${e.reason === k}" data-a="mealReason" data-date="${date}" data-id="${m.id}" data-r="${k}">${$t(l)}</button>`
            )}
          </div>`
      : ""}
    ${showNote
      ? html`<div class="field mt16">
          <label>${$t("Ne yedin?")}</label>
          <textarea class="input" rows="3" placeholder="${$t("Kısaca yaz; diyetisyenine gösterirken işine yarar.")}" data-ch="mealNote" data-date="${date}" data-id="${m.id}">${e.note || ""}</textarea>
        </div>`
      : ""}
    <div class="row mt16">
      <div class="field grow">
        <label>${$t("Saat")}</label>
        <input class="input" type="time" value="${e.time || ""}" data-ch="mealTime" data-date="${date}" data-id="${m.id}" />
      </div>
      <button type="button" class="btn ghost" data-a="mealClear" data-date="${date}" data-id="${m.id}">${$t("İşareti kaldır")}</button>
    </div>
  </div>`;
}

export function mealEditor(date, m) {
  const e = N.dayEntries(date)[m.id];
  return html`${optionsBlock(date, m, e)}${statusGrid(date, m, e)}${detailBlock(date, m, e)}`;
}

/* ---------- screen ---------- */

function dayStrip(sel) {
  const t = today();
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  return html`<div class="day-strip" data-key="strip" data-scroll-end>
    ${days.map((d) => {
      const pr = N.mealProgress(d);
      const frac = pr.total ? pr.ok / pr.total : 0;
      return html`<button type="button" class="day-pill ${d === sel ? "is-on" : ""} ${d === t ? "is-today" : ""}" data-a="dietDay" data-date="${d}" data-key="dp-${d}" aria-pressed="${d === sel}" aria-label="${relDay(d)}">
        <span class="dp-w">${TR_DAY_S[pd(d).getDay()]}</span>
        <span class="dp-d num">${pd(d).getDate()}</span>
        <span class="dp-bar"><i style="transform:scaleX(${Math.round(frac * 100) / 100})"></i></span>
      </button>`;
    })}
  </div>`;
}

function mealCard(date, m, sh, isOpen) {
  const e = N.dayEntries(date)[m.id];
  const time = e && e.time && e.status !== "skipped" ? e.time : sh.shown;
  const st = e ? N.STATUS[e.status] : null;
  return html`<article class="card meal-card ${isOpen ? "is-open" : ""} ${e ? "is-marked is-" + e.status : ""}" data-key="mc-${date}-${m.id}">
    <button type="button" class="meal-head" data-a="mealToggle" data-date="${date}" data-id="${m.id}" aria-expanded="${isOpen}">
      <span class="meal-time num">${time}</span>
      <span class="meal-name">${N.mealName(m)}</span>
      ${st ? badge(st.label, st.tone === "good" ? "good" : st.tone === "warn" ? "warn" : "") : sh.shifted ? badge($t("kaydı"), "") : ""}
      <span class="meal-chev">${icon("chevD", 18)}</span>
    </button>
    ${isOpen
      ? html`<div class="meal-body">
          ${sh.shifted && !e ? html`<p class="note">${$t("Önceki öğün geç yendiği için saat {plan} yerine {shown}.", { plan: sh.plan, shown: sh.shown })}</p>` : ""}
          ${mealEditor(date, m)}
        </div>`
      : e && e.note
        ? html`<p class="note meal-note-peek">${String(e.note).split("\n")[0]}</p>`
        : ""}
  </article>`;
}

function drinksForDate(date) {
  const x = N.intakeOf(date);
  const parts = [$t("Su {v} L", { v: n2(x.water || 0) })];
  N.DRINKS.forEach(([k, l]) => {
    if (x[k]) parts.push(`${$t(l)} ${x[k]}`);
  });
  Object.entries(x.other || {}).forEach(([k, v]) => {
    if (v) parts.push(`${k} ${v}`);
  });
  return html`<button type="button" class="card li-card" data-a="drinkSheet" data-date="${date}">
    <span class="li-icon">${icon("water", 20)}</span>
    <span class="li-main"><span class="li-title">${$t("İçecekler")}</span><span class="li-sub">${parts.join(" · ")}</span></span>
    <span class="li-end">${icon("chevR", 18)}</span>
  </button>`;
}

function planCard(p) {
  if (!p) return "";
  const open = !!S.ui.fruitsOpen;
  return section(
    $t("Plan"),
    html`<div class="card">
      <div class="card-title">${p.title || $t("Beslenme planı")}</div>
      <div class="card-sub">${[p.by, p.validFrom ? fdLong(p.validFrom) + " tarihinden beri" : ""].filter(Boolean).join(" · ")}</div>
      ${p.goal ? html`<p class="mt12">${p.goal}</p>` : ""}
      ${p.water ? html`<p class="note mt12">${icon("water", 14)} ${p.water}</p>` : ""}
      ${p.listNote ? html`<p class="note mt8">${p.listNote}</p>` : ""}
      ${Array.isArray(p.fruits) && p.fruits.length
        ? html`<button type="button" class="btn sm mt16" data-a="fruitsToggle" aria-expanded="${open}">${open ? $t("Meyve listesini gizle") : $t("Meyve listesi")}</button>
            ${open
              ? html`<div class="fruits mt12">
                  ${p.fruits.map(
                    (f) => html`<div class="fruit"><span class="grow">${f[0]}${f[3] ? html` <span class="badge warn">${$t("GI ↑")}</span>` : ""}</span><span class="muted">${f[1]}</span><span class="faint num">${f[2]} g</span></div>`
                  )}
                  ${p.fruitNote ? html`<p class="note mt12">${p.fruitNote}</p>` : ""}
                </div>`
              : ""}`
        : ""}
      <p class="note mt16">${$t("Porsiyon ya da öğün değişikliği gerekiyorsa diyetisyenine sor; uygulama yalnızca planı gösterir ve ne olduğunu kaydeder.")}</p>
      <div class="btns mt16">
        <button type="button" class="btn sm" data-a="planEdit">${icon("edit", 16)}${$t("Planı düzenle")}</button>
        <button type="button" class="btn sm ghost" data-a="planNew">${$t("Yeni liste geldi")}</button>
      </div>
    </div>`
  );
}

function noPlan() {
  return html`<div class="card">
    ${empty($t("Henüz bir beslenme planı yok."), "food")}
    <p class="muted center">${$t("Diyetisyeninin listesini öğün öğün gir; sonra her öğünü tek dokunuşla işaretlersin.")}${IS_ANDROID ? "" : " " + $t("Listenin fotoğrafını Claude'a gönderirsen o da ekleyebilir.")}</p>
    <div class="btns mt16"><button type="button" class="btn primary" data-a="planEdit">${icon("plus", 18)}${$t("Plan oluştur")}</button></div>
  </div>`;
}

function view() {
  if (!isLoaded("plans", "meals")) return html`<div class="screen">${head({ title: $t("Beslenme") })}<div class="card skel"></div></div>`;
  if (S.route.sub === "plan") return planEditorView();
  const t = today();
  let d = S.ui.dietDate || t;
  if (d > t) d = S.ui.dietDate = t;
  const p = N.activePlan(d);
  const ms = N.mealsFor(d);
  const sh = N.shiftedTimes(d);
  const en = N.dayEntries(d);
  let open = S.ui.openMeal;
  if (open === undefined || (open && !open.startsWith(d + "|"))) {
    const nx = d === t ? N.focusMeal(d, nowMin()) : null;
    open = nx ? optKey(d, nx.id) : "";
  }
  const pr = N.mealProgress(d);
  const list = N.listOf(d);
  return html`<div class="screen nutrition">
    ${head({ kicker: d === t ? $t("Bugün") + ", " + fdLong(d) : TR_DAY[pd(d).getDay()] + ", " + fdLong(d), title: $t("Beslenme") })}
    ${dayStrip(d)}
    ${p
      ? html`<div class="spread mt16">
          <span class="muted">${N.listLabel(p, list)} · ${$t("{a}/{b} işaretli", { a: pr.marked, b: pr.total })}</span>
        </div>
        ${p.weekday && p.weekend ? html`<div class="mt12">${seg([["weekday", $t("Hafta içi")], ["weekend", $t("Hafta sonu")]], list, "dietList", { date: d })}</div>` : ""}`
      : ""}
    <div class="stack mt16 meals">
      ${ms.length
        ? ms.map((m) => mealCard(d, m, sh[m.id], open === optKey(d, m.id)))
        : S.plans.length
          ? html`<div class="card">${empty($t("Bu gün için plan yok."), "food")}</div>`
          : noPlan()}
    </div>
    ${section($t("İçecekler"), drinksForDate(d))}
    ${section(
      $t("Günün notu"),
      html`<div class="card"><textarea class="input" rows="3" placeholder="${$t("Bugün nasıl geçti? Diyetisyenine söylemek istediğin bir şey…")}" data-ch="dayNote" data-date="${d}">${(S.meals[d] || {}).note || ""}</textarea></div>`
    )}
    ${planCard(p)}
    ${Object.keys(en).length === 0 && d < t ? html`<p class="note mt16">${$t("Bu günü sonradan da doldurabilirsin; saatler plandaki saat olarak kaydedilir.")}</p>` : ""}
  </div>`;
}

registerView("beslenme", view);

// Keep the selected day in view in the day strip (instant on entry, smooth on change).
let stripFor = null;
afterRender(() => {
  if (S.route.v !== "beslenme") {
    stripFor = null;
    return;
  }
  const sel = S.ui.dietDate || today();
  if (stripFor === sel) return;
  const strip = document.querySelector(".day-strip");
  const pill = strip && strip.querySelector(".day-pill.is-on");
  if (!pill) return;
  const first = stripFor === null;
  stripFor = sel;
  const left = pill.offsetLeft - strip.clientWidth / 2 + pill.offsetWidth / 2;
  strip.scrollTo({ left: Math.max(0, left), behavior: first ? "auto" : "smooth" });
});

/* ---------- sheets ---------- */

registerSheet("meal", {
  title: (sh) => {
    const m = N.mealsFor(sh.date).find((x) => x.id === sh.id);
    return m ? N.mealName(m) : $t("Öğün");
  },
  render(sh) {
    const m = N.mealsFor(sh.date).find((x) => x.id === sh.id);
    if (!m) return empty($t("Öğün bulunamadı."));
    const s = N.shiftedTimes(sh.date)[m.id];
    const e = N.dayEntries(sh.date)[m.id];
    return html`<p class="muted">${relDay(sh.date)} · ${s.shown}${s.shifted ? ` (plan ${s.plan})` : ""}${e ? " · " + N.STATUS[e.status].label : ""}</p>
      ${mealEditor(sh.date, m)}
      <div class="sheet-actions"><button type="button" class="btn primary" data-a="sheetClose">${$t("Tamam")}</button></div>`;
  },
});

registerSheet("drinks", {
  title: (sh) => (sh.date === today() ? $t("Bugünün içecekleri") : relDay(sh.date) + " · " + $t("içecekler")),
  render(sh) {
    const d = sh.date;
    const x = N.intakeOf(d);
    const row = (label, val, aMinus, aPlus, data, extra = "") => html`<div class="li drink-li">
      <span class="li-main"><span class="li-title">${label}</span></span>
      <span class="drink-step">
        <button type="button" class="icon-btn filled" data-a="${aMinus}" data-v="-1" ${raw(data)} aria-label="${$t("{x} azalt", { x: label })}">${icon("minus", 18)}</button>
        <span class="drink-n num">${val}</span>
        <button type="button" class="icon-btn filled" data-a="${aPlus}" data-v="1" ${raw(data)} aria-label="${$t("{x} artır", { x: label })}">${icon("plus", 18)}</button>
        ${extra}
      </span>
    </div>`;
    return html`<div class="water-edit">
        <div class="field-label">${$t("Su")}</div>
        <div class="row mt8">
          <button type="button" class="icon-btn filled" data-a="waterStep" data-v="-0.25" aria-label="${$t("Su azalt")}">${icon("minus", 18)}</button>
          <div class="grow center"><span class="metric lg num" data-tick="${x.water || 0}" data-fmt="n2">${n2(x.water || 0)}</span><span class="water-of"> L</span></div>
          <button type="button" class="icon-btn filled" data-a="waterStep" data-v="0.25" aria-label="${$t("Su artır")}">${icon("plus", 18)}</button>
        </div>
        <p class="note center mt8">${$t("Hedef {v} L · ±0,25 L adımlarla", { v: n1(N.waterTarget(d)) })}</p>
      </div>
      <div class="list mt16">
        ${N.DRINKS.map(([k, l]) => row($t(l), x[k] || 0, "drinkStep", "drinkStep", `data-k="${k}" data-date="${d}"`))}
        ${N.customDrinks().map((n) =>
          row(
            n,
            (x.other || {})[n] || 0,
            "drinkStep",
            "drinkStep",
            `data-o="${n.replace(/"/g, "&quot;")}" data-date="${d}"`,
            html`<button type="button" class="icon-btn" data-a="drinkRemove" data-o="${n}" aria-label="${$t("{x} listeden kaldır", { x: n })}">${icon("trash", 18)}</button>`
          )
        )}
      </div>
      <div class="field mt16">
        <label>${$t("Yeni içecek")}</label>
        <div class="inline-add">
          <input class="input" placeholder="${$t("Örn. Ayran")}" maxlength="24" data-in="form" data-f="name" data-enter="drinkAdd" value="${sh.form?.name || ""}" />
          <button type="button" class="btn" data-a="drinkAdd">${$t("Ekle")}</button>
        </div>
        ${err(sh.err)}
      </div>`;
  },
});

/* ---------- actions ---------- */

export const openMeal = (date, id) => openSheet("meal", { date, id });

registerActions({
  mealOpen(el) {
    openMeal(el.dataset.date, el.dataset.id);
  },
  mealQuick(el) {
    const { date, id, s } = el.dataset;
    const m = N.mealsFor(date).find((x) => x.id === id);
    const prev = N.markMeal(date, id, s, S.ui.mealOpt?.[optKey(date, id)]);
    haptic(12);
    toast(`${m ? N.mealName(m) : $t("Öğün")}: ${N.STATUS[s].label}`, { undo: () => N.restoreMeal(date, id, prev) });
  },
  mealMark(el) {
    const { date, id, s } = el.dataset;
    const e = N.dayEntries(date)[id];
    if (e && e.status === s) return;
    const prev = N.markMeal(date, id, s, S.ui.mealOpt?.[optKey(date, id)]);
    haptic(10);
    const m = N.mealsFor(date).find((x) => x.id === id);
    if (s === "ate") {
      toast(`${m ? N.mealName(m) : $t("Öğün")}: ${N.STATUS[s].label}`, { undo: () => N.restoreMeal(date, id, prev) });
      if (S.sheet && S.sheet.type === "meal") closeSheet();
      else {
        const nx = date === today() ? N.focusMeal(date, nowMin()) : N.nextMeal(date);
        S.ui.openMeal = nx ? optKey(date, nx.id) : "";
      }
    }
  },
  mealOpt(el) {
    const { date, id } = el.dataset,
      i = +el.dataset.i;
    S.ui.mealOpt = Object.assign({}, S.ui.mealOpt, { [optKey(date, id)]: i });
    const e = N.dayEntries(date)[id];
    if (e) N.setMealField(date, id, { option: i });
    else invalidate();
  },
  mealReason(el) {
    const { date, id, r } = el.dataset;
    const e = N.dayEntries(date)[id] || {};
    N.setMealField(date, id, { reason: e.reason === r ? null : r });
  },
  mealClear(el) {
    const { date, id } = el.dataset;
    const prev = N.clearMeal(date, id);
    toast($t("İşaret kaldırıldı"), { undo: () => N.restoreMeal(date, id, prev) });
  },
  mealToggle(el) {
    const k = optKey(el.dataset.date, el.dataset.id);
    const cur = S.ui.openMeal;
    S.ui.openMeal = cur === k ? "" : k;
    invalidate();
  },
  dietDay(el) {
    S.ui.dietDate = el.dataset.date;
    S.ui.openMeal = undefined;
    invalidate();
  },
  dietList(el) {
    N.setList(el.dataset.date, el.dataset.v);
    S.ui.openMeal = undefined;
  },
  fruitsToggle() {
    S.ui.fruitsOpen = !S.ui.fruitsOpen;
    invalidate();
  },
  drinkSheet(el) {
    openSheet("drinks", { date: el.dataset.date || today(), form: { name: "" } });
  },
  waterStep(el) {
    const d = S.sheet ? S.sheet.date : today();
    N.addWater(d, +el.dataset.v);
    haptic(6);
  },
  drinkStep(el) {
    const d = el.dataset.date || today();
    const v = +el.dataset.v || 1;
    if (el.dataset.k) N.addDrink(d, el.dataset.k, v);
    else if (el.dataset.o) N.addOther(d, el.dataset.o, v);
    haptic(6);
  },
  drinkRemove(el) {
    const n = el.dataset.o;
    N.removeCustomDrink(n);
    toast($t("{x} listeden kaldırıldı", { x: n }), {
      undo: () => {
        N.ensureCustomDrink(n);
        invalidate();
      },
    });
  },
  drinkAdd() {
    const sh = S.sheet;
    if (!sh) return;
    const r = N.ensureCustomDrink(sh.form?.name);
    if (r.error) return patchSheet({ err: r.error });
    if (r.key) N.addDrink(sh.date, r.key, 1);
    else N.addOther(sh.date, r.name, 1);
    patchSheet({ err: null, form: { name: "" } });
    toast(`${r.key ? N.drinkLabel(r.key) : r.name} eklendi`);
  },
});

registerInputs({
  mealNote(el) {
    N.setMealField(el.dataset.date, el.dataset.id, { note: String(el.value || "").slice(0, 1000) });
  },
  mealTime(el) {
    if (!RE_TIME.test(el.value)) return;
    N.setMealField(el.dataset.date, el.dataset.id, { time: el.value });
  },
  dayNote(el) {
    N.setDayNote(el.dataset.date, el.value);
    toast($t("Not kaydedildi"));
  },
});

void fd;
void num;
void toMin;
void nowMin;
void fhm;
