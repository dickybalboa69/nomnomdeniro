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
import { $t } from "../core/i18n.js";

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
      <input class="input grow" maxlength="40" placeholder="${n > 1 ? $t("Seçenek adı (örn. Yumurtalı)") : $t("Seçenek adı (isteğe bağlı)")}" value="${o.label}" data-in="plOpt" ${raw(d)} data-f="label" />
      ${n > 1 ? html`<button type="button" class="icon-btn" data-a="plOptDel" ${raw(d)} aria-label="${$t("Seçeneği sil")}">${icon("trash", 18)}</button>` : ""}
    </div>
    <textarea class="input mt8" rows="${Math.max(3, String(o.text || "").split("\n").length + 1)}" placeholder="${$t("Her satıra bir kalem (örn. 2 yumurta)")}" data-in="plOpt" ${raw(d)} data-f="text">${o.text}</textarea>
  </div>`;
}

function mealRow(k, m, mi, n) {
  const d = `data-l="${k}" data-m="${mi}"`;
  return html`<div class="card mt12" data-key="pm-${k}-${m.id}">
    <div class="row">
      <input class="input grow" maxlength="40" placeholder="${$t("Öğün adı (örn. Kahvaltı)")}" value="${m.name}" data-in="plMeal" ${raw(d)} data-f="name" />
      <input class="input num pl-time" type="time" value="${m.time}" data-ch="plMeal" ${raw(d)} data-f="time" aria-label="${$t("Saat")}" />
    </div>
    ${m.options.map((o, oi) => optionRow(k, mi, oi, o, m.options.length))}
    <div class="spread mt12">
      <button type="button" class="btn sm ghost" data-a="plOptAdd" ${raw(d)}>${icon("plus", 16)}${$t("Seçenek ekle")}</button>
      <span class="row">
        ${mi > 0 ? html`<button type="button" class="icon-btn" data-a="plMealUp" ${raw(d)} aria-label="${$t("Yukarı taşı")}">${icon("chevL", 18, "rot90")}</button>` : ""}
        ${n > 1 ? html`<button type="button" class="icon-btn" data-a="plMealDel" ${raw(d)} aria-label="${$t("Öğünü sil")}">${icon("trash", 18)}</button>` : ""}
      </span>
    </div>
  </div>`;
}

export function planEditorView() {
  const st = E();
  if (!st)
    return html`<div class="screen">${head({ back: { href: "#beslenme", label: $t("Beslenme") }, title: $t("Plan") })}${empty($t("Taslak yok."))}</div>`;
  const D = st.D;
  const k = D.split ? st.list : "weekday";
  const ms = listOf(D, k);
  return html`<div class="screen editor plan-editor">
    ${head({ back: { href: "#beslenme", label: $t("Beslenme") }, title: st.mode === "edit" && D.id ? $t("Planı düzenle") : $t("Yeni plan") })}
    <div class="card">
      <div class="field"><label>${$t("Plan adı")}</label><input class="input" maxlength="60" value="${D.title}" data-in="plTop" data-f="title" /></div>
      <div class="grid2 mt12">
        <div class="field"><label>${$t("Hazırlayan")}</label><input class="input" maxlength="60" placeholder="${$t("Örn. diyetisyenim")}" value="${D.by}" data-in="plTop" data-f="by" /></div>
        <div class="field"><label>${$t("Başlangıç")}</label><input class="input" type="date" value="${D.validFrom}" data-in="plTop" data-f="validFrom" /></div>
      </div>
      <div class="field mt12"><label>${$t("Not (isteğe bağlı)")}</label><textarea class="input" rows="2" placeholder="${$t("Örn. Ara öğünler yer değiştirebilir.")}" data-in="plTop" data-f="listNote">${D.listNote}</textarea></div>
    </div>
    <div class="card mt12"><div class="li">
      <span class="li-main"><span class="li-title">${$t("Hafta sonu ayrı liste")}</span><span class="li-sub">${$t("Kapalıysa hafta sonu da hafta içi listesi kullanılır")}</span></span>
      ${switchBtn(!!D.split, "plSplit", {}, $t("Hafta sonu ayrı liste"))}
    </div></div>
    ${D.split
      ? html`<div class="mt16">${seg([["weekday", $t("Hafta içi")], ["weekend", $t("Hafta sonu")]], k, "plList")}</div>
          ${k === "weekend" && !D.weekend.length
            ? html`<button type="button" class="btn block mt12" data-a="plCopy">${$t("Hafta içi listesini kopyala")}</button>`
            : ""}`
      : ""}
    ${ms.map((m, mi) => mealRow(k, m, mi, ms.length))}
    <button type="button" class="btn ghost block mt12" data-a="plMealAdd">${icon("plus", 16)}${$t("Öğün ekle")}</button>
    ${err(st.err)}
    <p class="note mt16">${$t("Porsiyonları diyetisyeninin listesindeki gibi yaz. Uygulama kalori ya da porsiyon hesaplamaz; değişiklik gerekiyorsa diyetisyenine sor.")}</p>
    <div class="btns mt16">
      <button type="button" class="btn primary" data-a="plSave">${$t("Kaydet")}</button>
      <button type="button" class="btn" data-a="plCancel">${$t("Vazgeç")}</button>
    </div>
    ${st.mode === "blank" ? html`<button type="button" class="btn ghost block mt8" data-a="plExample">${$t("Örnek planı doldur")}</button>` : ""}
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
    toast($t("Plan kaydedildi"));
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
