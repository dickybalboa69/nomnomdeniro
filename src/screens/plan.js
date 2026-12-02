// Plan editor (#beslenme/plan): write your own meal plan — meals with a time and one or
// more options, each option a few lines. The app never computes portions; type the plan
// exactly as your dietitian gave it.

import { S, invalidate } from "../core/state.js";
import { html, raw } from "../core/dom.js";
import { registerActions, registerInputs, go } from "../core/render.js";
import { icon } from "../ui/icons.js";
import { head, seg, err, switchBtn, empty } from "../ui/kit.js";
import { toast } from "../ui/toast.js";
import * as N from "../domain/nutrition.js";
import { examplePlan } from "../domain/examples.js";

const E = () => S.ui.planEd;
const listOf = (D, k) => (k === "weekend" ? D.weekend : D.weekday);

export function openPlanEditor(mode) {
  S.ui.planEd = { D: N.planDraft(mode), list: "weekday", err: null, mode: mode || "edit" };
  go("beslenme", "plan");
}

function optionRow(k, mi, oi, o, n) {
  const d = `data-l="${k}" data-m="${mi}" data-o="${oi}"`;
  return html`<div class="pl-opt mt12" data-key="po-${k}-${mi}-${oi}">
    <div class="row">
      <input class="input grow" maxlength="40" placeholder="${n > 1 ? "Seçenek adı (örn. Yumurtalı)" : "Seçenek adı (isteğe bağlı)"}" value="${o.label}" data-in="plOpt" ${raw(d)} data-f="label" />
      ${n > 1 ? html`<button type="button" class="icon-btn" data-a="plOptDel" ${raw(d)} aria-label="Seçeneği sil">${icon("trash", 18)}</button>` : ""}
    </div>
    <textarea class="input mt8" rows="${Math.max(3, String(o.text || "").split("\n").length + 1)}" placeholder="Her satıra bir kalem (örn. 2 yumurta)" data-in="plOpt" ${raw(d)} data-f="text">${o.text}</textarea>
  </div>`;
}

function mealRow(k, m, mi, n) {
  const d = `data-l="${k}" data-m="${mi}"`;
  return html`<div class="card mt12" data-key="pm-${k}-${m.id}">
    <div class="row">
      <input class="input grow" maxlength="40" placeholder="Öğün adı (örn. Kahvaltı)" value="${m.name}" data-in="plMeal" ${raw(d)} data-f="name" />
      <input class="input num pl-time" type="time" value="${m.time}" data-ch="plMeal" ${raw(d)} data-f="time" aria-label="Saat" />
    </div>
    ${m.options.map((o, oi) => optionRow(k, mi, oi, o, m.options.length))}
    <div class="spread mt12">
      <button type="button" class="btn sm ghost" data-a="plOptAdd" ${raw(d)}>${icon("plus", 16)}Seçenek ekle</button>
      <span class="row">
        ${mi > 0 ? html`<button type="button" class="icon-btn" data-a="plMealUp" ${raw(d)} aria-label="Yukarı taşı">${icon("chevL", 18, "rot90")}</button>` : ""}
        ${n > 1 ? html`<button type="button" class="icon-btn" data-a="plMealDel" ${raw(d)} aria-label="Öğünü sil">${icon("trash", 18)}</button>` : ""}
      </span>
    </div>
  </div>`;
}

export function planEditorView() {
  const st = E();
  if (!st)
    return html`<div class="screen">${head({ back: { href: "#beslenme", label: "Beslenme" }, title: "Plan" })}${empty("Taslak yok.")}</div>`;
  const D = st.D;
  const k = D.split ? st.list : "weekday";
  const ms = listOf(D, k);
  return html`<div class="screen editor plan-editor">
    ${head({ back: { href: "#beslenme", label: "Beslenme" }, title: st.mode === "edit" && D.id ? "Planı düzenle" : "Yeni plan" })}
    <div class="card">
      <div class="field"><label>Plan adı</label><input class="input" maxlength="60" value="${D.title}" data-in="plTop" data-f="title" /></div>
      <div class="grid2 mt12">
        <div class="field"><label>Hazırlayan</label><input class="input" maxlength="60" placeholder="Örn. diyetisyenim" value="${D.by}" data-in="plTop" data-f="by" /></div>
        <div class="field"><label>Başlangıç</label><input class="input" type="date" value="${D.validFrom}" data-in="plTop" data-f="validFrom" /></div>
      </div>
      <div class="field mt12"><label>Not (isteğe bağlı)</label><textarea class="input" rows="2" placeholder="Örn. Ara öğünler yer değiştirebilir." data-in="plTop" data-f="listNote">${D.listNote}</textarea></div>
    </div>
    <div class="card mt12"><div class="li">
      <span class="li-main"><span class="li-title">Hafta sonu ayrı liste</span><span class="li-sub">Kapalıysa hafta sonu da hafta içi listesi kullanılır</span></span>
      ${switchBtn(!!D.split, "plSplit", {}, "Hafta sonu ayrı liste")}
    </div></div>
    ${D.split
      ? html`<div class="mt16">${seg([["weekday", "Hafta içi"], ["weekend", "Hafta sonu"]], k, "plList")}</div>
          ${k === "weekend" && !D.weekend.length
            ? html`<button type="button" class="btn block mt12" data-a="plCopy">Hafta içi listesini kopyala</button>`
            : ""}`
      : ""}
    ${ms.map((m, mi) => mealRow(k, m, mi, ms.length))}
    <button type="button" class="btn ghost block mt12" data-a="plMealAdd">${icon("plus", 16)}Öğün ekle</button>
    ${err(st.err)}
    <p class="note mt16">Porsiyonları diyetisyeninin listesindeki gibi yaz. Uygulama kalori ya da porsiyon hesaplamaz; değişiklik gerekiyorsa diyetisyenine sor.</p>
    <div class="btns mt16">
      <button type="button" class="btn primary" data-a="plSave">Kaydet</button>
      <button type="button" class="btn" data-a="plCancel">Vazgeç</button>
    </div>
    ${st.mode === "blank" ? html`<button type="button" class="btn ghost block mt8" data-a="plExample">Örnek planı doldur</button>` : ""}
  </div>`;
}

const cur = (el) => listOf(E().D, el.dataset.l);

registerActions({
  planEdit() {
    openPlanEditor(S.plans.length ? "edit" : "blank");
  },
  planNew() {
    openPlanEditor(S.plans.length ? "new" : "blank");
  },
  plSplit() {
    const D = E().D;
    D.split = !D.split;
    if (D.split && !D.weekend.length) D.weekend = JSON.parse(JSON.stringify(D.weekday)).map((m) => Object.assign(m, { id: m.id + "w" }));
    E().list = D.split ? "weekend" : "weekday";
    invalidate();
  },
  plList(el) {
    E().list = el.dataset.v;
    invalidate();
  },
  plCopy() {
    const D = E().D;
    D.weekend = JSON.parse(JSON.stringify(D.weekday)).map((m) => Object.assign(m, { id: m.id + "w" }));
    invalidate();
  },
  plMealAdd() {
    const st = E();
    const ms = listOf(st.D, st.D.split ? st.list : "weekday");
    const last = ms[ms.length - 1];
    ms.push(N.newPlanMeal(last ? last.time : "12:00"));
    invalidate();
  },
  plMealDel(el) {
    cur(el).splice(+el.dataset.m, 1);
    invalidate();
  },
  plMealUp(el) {
    const ms = cur(el),
      i = +el.dataset.m;
    if (i > 0) [ms[i - 1], ms[i]] = [ms[i], ms[i - 1]];
    invalidate();
  },
  plOptAdd(el) {
    cur(el)[+el.dataset.m].options.push({ label: "", text: "" });
    invalidate();
  },
  plOptDel(el) {
    const os = cur(el)[+el.dataset.m].options;
    if (os.length > 1) os.splice(+el.dataset.o, 1);
    invalidate();
  },
  plExample() {
    const p = examplePlan();
    const st = E();
    const d = N.planDraft("blank");
    const conv = (ms) => ms.map((m) => ({ id: m.id, name: m.name, time: m.time, options: m.options.map((o) => ({ label: o.label, text: o.lines.join("\n") })) }));
    st.D = Object.assign(d, { title: p.title, listNote: p.listNote, weekday: conv(p.weekday), weekend: conv(p.weekend), split: true });
    st.list = "weekday";
    invalidate();
  },
  plSave() {
    const st = E();
    const e = N.savePlan(st.D);
    if (e) {
      st.err = e;
      return invalidate();
    }
    S.ui.planEd = null;
    S.ui.welcomeSkip = true;
    toast("Plan kaydedildi");
    go("beslenme");
  },
  plCancel() {
    S.ui.planEd = null;
    go("beslenme");
  },
});

registerInputs({
  plTop(el) {
    E().D[el.dataset.f] = el.value;
  },
  plMeal(el) {
    const m = cur(el)[+el.dataset.m];
    if (!m) return;
    m[el.dataset.f] = el.value;
  },
  plOpt(el) {
    const o = (cur(el)[+el.dataset.m] || {}).options?.[+el.dataset.o];
    if (!o) return;
    o[el.dataset.f] = el.value;
  },
});
