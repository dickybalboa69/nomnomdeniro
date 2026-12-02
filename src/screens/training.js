// Antrenman: the next workout, the live session (immersive), the summary afterwards,
// history, manual entries and the program editor.

import { S, invalidate } from "../core/state.js";
import { html, raw } from "../core/dom.js";
import { registerView, registerActions, registerInputs, go, haptic } from "../core/render.js";
import { isLoaded } from "../core/db.js";
import { today, addDays, pd, TR_DAY_S, TR_DAY, fd, fdDay, relDay, n1, num, mondayOf, clone } from "../core/time.js";
import { icon } from "../ui/icons.js";
import { head, section, badge, empty, err, seg, li, switchBtn } from "../ui/kit.js";
import { ring } from "../ui/charts.js";
import { toast } from "../ui/toast.js";
import { openSheet, closeSheet, registerSheet, patchSheet } from "../ui/sheet.js";
import * as T from "../domain/training.js";
import { exampleProgram, blankProgram } from "../domain/examples.js";
import { IS_ANDROID } from "../platform/target.js";
import { calFlag, calName } from "../domain/calendar.js";
import { $t } from "../core/i18n.js";

const fmtSet = (s, it) => (it && it.type === "bodyweight" ? $t("{n} tekrar", { n: s.reps }) : `${s.kg == null || s.kg === "" ? "?" : n1(s.kg)}×${s.reps}`);
const fmtSets = (ss, it) => ss.map((s) => fmtSet(s, it)).join(" · ");
const kgLabel = (it) => (it.type === "assisted" ? $t("Yardım · kg") : $t("Ağırlık · kg"));

/* ================= overview ================= */

function nextCard(p) {
  const t = today();
  const day = T.nextDay();
  const pairs = T.dayPairs(p, day);
  const wk = T.weekNo(p, t);
  const sets = T.setsFor(p, wk);
  const nEx = pairs.reduce((a, pr) => a + pr.items.length, 0);
  const keys = T.dayKeys(p);
  const other = keys.length > 1 ? keys[(keys.indexOf(day) + 1) % keys.length] : null;
  const noTrain = calFlag(t, "noTrain");
  return html`<div class="card next-card" data-key="next">
    <div class="spread">
      <div>
        <div class="card-label">${$t("Sıradaki")}</div>
        <div class="metric lg mt8">${$t("{d} günü", { d: day })}</div>
      </div>
      <div class="next-meta muted num">${$t("{a} tur · {b} bölüm · {c} hareket", { a: sets, b: pairs.length, c: nEx })}</div>
    </div>
    <div class="ex-list mt16">
      ${pairs.map((pr, pi) => {
        const f = T.floorOf(pr);
        return html`<div class="ex-pair ${pr.items.length > 1 ? "is-super" : ""}" data-key="xp-${day}-${pi}">
          ${pr.items.map((it) => {
            const perf = T.lastPerf(it.id);
            const sg = T.suggestion(it, perf, p);
            return html`<div class="ex-row">
              <span class="ex-name">${T.exName(it)}</span>
              <span class="ex-last num">${perf ? fmtSets(perf.sets.slice(0, 2), it) : "ilk kez"}</span>
              ${sg
                ? T.suspiciousStep(it)
                  ? badge($t("adımı kontrol et"), "warn")
                  : badge(it.type === "assisted" ? $t("yardım −{v}", { v: n1(it.step || 5) }) : "+" + n1(it.step || 5) + " kg", "accent")
                : ""}
            </div>`;
          })}
          ${f ? html`<span class="ex-floor">${T.FLOOR[f]}</span>` : ""}
        </div>`;
      })}
      ${p.optional && (p.optional.items || []).length
        ? html`<div class="ex-pair is-opt"><div class="ex-row"><span class="ex-name muted">${p.optional.name || $t("Zaman kalırsa")}: ${p.optional.items.map((i) => T.exName(i)).join(", ")}</span></div></div>`
        : ""}
      ${p.treadmill ? html`<div class="ex-pair is-opt"><div class="ex-row"><span class="ex-name muted">${$t("Sonunda eğimli yürüyüş")}</span></div></div>` : ""}
    </div>
    ${noTrain ? html`<p class="note mt12">${$t("Takvimde bugün antrenman yok: {x}.", { x: calName(t, "noTrain") })}</p>` : ""}
    <button type="button" class="btn primary block mt16" data-a="trStart" data-day="${day}">${icon("play", 18)}${$t("Antrenmanı başlat")}</button>
    ${other ? html`<button type="button" class="btn ghost block mt8" data-a="trSwap">${$t("Bunun yerine {d} gününü yap", { d: other })}</button>` : ""}
  </div>`;
}

function weekCard(p) {
  const t = today(),
    mon = mondayOf(t);
  const td = T.trainDays(p);
  const flex = T.isFlex(p);
  const done = T.weekDone(t),
    goal = T.perWeek(p);
  return html`<button type="button" class="card week-train" data-a="schedSheet" data-key="wt">
    <div class="spread">
      <div class="row">
        ${ring({ size: 52, stroke: 5, pct: done / goal, key: "wt", tone: "var(--ink)" })}
        <div>
          <div class="card-title num">${done}/${goal} antrenman</div>
          <div class="card-sub">${flex ? $t("Esnek düzen · gün sabit değil") : $t("Sabit günler") + ": " + td.map((g) => TR_DAY_S[g]).join(", ")}</div>
        </div>
      </div>
      ${icon("chevR", 18)}
    </div>
    <div class="days7 mt16">
      ${Array.from({ length: 7 }, (_, i) => {
        const d = addDays(mon, i);
        const g = pd(d).getDay();
        const isDone = S.workouts.some((w) => w.date === d && w.status === "done");
        const planned = !flex && td.includes(g);
        return html`<span class="d7 ${isDone ? "is-done" : ""} ${planned ? "is-planned" : ""} ${d === t ? "is-today" : ""}">
          <span>${TR_DAY_S[g].slice(0, 2)}</span><i>${isDone ? icon("check", 12) : ""}</i>
        </span>`;
      })}
    </div>
  </button>`;
}

function treadCard(p) {
  if (!p.treadmill) return "";
  const ts = T.treadSuggest(p);
  const b = ts.base;
  return section(
    $t("Eğimli yürüyüş"),
    html`<div class="card">
      <div class="tiles t3">
        <div class="tile"><span class="tile-label">${$t("Süre")}</span><span class="metric md num">${$t("{m} dk", { m: b.min })}</span></div>
        <div class="tile"><span class="tile-label">${$t("Eğim")}</span><span class="metric md num">${n1(b.incline)}</span></div>
        <div class="tile"><span class="tile-label">${$t("Hız")}</span><span class="metric md num">${n1(b.speed)}</span></div>
      </div>
      <p class="note mt12">${ts.text}</p>
    </div>`
  );
}

function histRow(w) {
  const sets = T.loggedSets(w);
  const m = T.wMin(w);
  return li({
    key: "h-" + w.id,
    a: "histOpen",
    data: { id: w.id },
    icon: html`<span class="day-badge">${w.day || "?"}</span>`,
    title: `${fdDay(w.date)}${w.status !== "done" ? " · " + $t("yarım") : ""}`,
    sub: [sets + " set", m ? $t("{m} dk", { m }) : w.manual ? $t("elle girildi") : "", w.treadmill ? $t("bant {m} dk", { m: w.treadmill.min }) : ""].filter(Boolean).join(" · "),
    end: icon("chevR", 18),
  });
}

function summaryCard(w) {
  const recs = T.newBests(w);
  const m = T.wMin(w);
  return html`<div class="card done-card enter" data-key="done-${w.id}">
    <div class="done-check">${icon("check", 30)}</div>
    <div class="metric lg mt16">${$t("Antrenman bitti")}</div>
    <p class="card-sub">${$t("{d} günü", { d: w.day })} · ${T.loggedSets(w)} set${m ? " · " + $t("{m} dk", { m }) : ""}${w.treadmill ? " · " + $t("bant {m} dk", { m: w.treadmill.min }) : ""}</p>
    ${recs.length
      ? html`<div class="mt16">
          <div class="card-label">${$t("Yeni en iyiler")}</div>
          <div class="list mt8">
            ${recs.map((r) => html`<div class="li"><span class="li-main"><span class="li-title">${r.name}</span></span><span class="li-end">${badge(r.text, "good")}</span></div>`)}
          </div>
        </div>`
      : html`<p class="note mt12">${$t("Kaydın hazır. Bir sonraki antrenmanda ağırlık önerileri bu sete göre gelir.")}</p>`}
    <button type="button" class="btn block mt16" data-a="trSummaryClose">${$t("Kapat")}</button>
  </div>`;
}

function overview() {
  const p = T.activeProgram();
  if (!p)
    return html`<div class="screen">${head({ title: $t("Antrenman") })}<div class="card">
      ${empty($t("Henüz bir antrenman programı yok."), "train")}
      <p class="muted center">${$t("Antrenörünün programını kendin gir ya da örnek bir A/B programıyla başlayıp düzenle.")}${IS_ANDROID ? "" : " " + $t("Programın fotoğrafını Claude'a gönderirsen o da kurabilir.")}</p>
      <div class="btns mt16">
        <button type="button" class="btn primary" data-a="editorNew">${icon("plus", 18)}${$t("Program oluştur")}</button>
        <button type="button" class="btn" data-a="editorExample">${$t("Örnekten başla")}</button>
      </div>
    </div></div>`;
  const t = today();
  const wk = T.weekNo(p, t);
  const fin = S.lastFinished && S.workouts.find((w) => w.id === S.lastFinished);
  const hist = S.workouts.filter((w) => w.status === "done").slice(0, 5);
  return html`<div class="screen training">
    ${head({ kicker: $t("Hafta {n}", { n: wk }) + " · " + $t("{date} tarihinden beri", { date: fd(p.startDate) }), title: $t("Antrenman") })}
    ${fin ? summaryCard(fin) : ""}
    <div class="${fin ? "mt12" : ""}">${nextCard(p)}</div>
    <div class="mt12">${weekCard(p)}</div>
    ${treadCard(p)}
    ${section(
      $t("Geçmiş"),
      html`<div class="card"><div class="list">${hist.length ? hist.map(histRow) : empty($t("Henüz kayıt yok."))}</div></div>`,
      { link: S.workouts.length > 5 ? html`<a class="section-link" href="#antrenman/gecmis">${$t("Tümü")}</a>` : "" }
    )}
    <div class="card mt12">
      <div class="list">
        ${li({ a: "manualNew", icon: icon("plus", 20), title: $t("Geçmiş antrenman ekle"), sub: $t("Uygulamayı açmayı unuttuğun bir gün için"), end: icon("chevR", 18) })}
        ${li({ a: "editorOpen", icon: icon("edit", 20), title: $t("Programı düzenle"), sub: $t("Hareketler, set, tekrar, dinlenme"), end: icon("chevR", 18) })}
      </div>
    </div>
    <p class="note mt16">${T.rulesFor(p).join(" ")}</p>
  </div>`;
}

function historyAll() {
  const list = S.workouts.filter((w) => w.status === "done");
  return html`<div class="screen">
    ${head({ back: { href: "#antrenman", label: $t("Antrenman") }, title: $t("Geçmiş") })}
    <div class="card"><div class="list">${list.length ? list.map(histRow) : empty($t("Henüz kayıt yok."))}</div></div>
  </div>`;
}

/* ================= live session ================= */

function draftFor(w, st, p) {
  const key = st.ex.id + "|" + st.r + "|" + ((w.log || {})[st.ex.id] || []).length;
  if (!S.ui.draft || S.ui.draft.key !== key) {
    const pf = T.prefill(st.ex, st.r, w, p);
    S.ui.draft = { key, kg: pf.kg === "" ? "" : pf.kg, reps: pf.reps, bumped: !!pf.bumped, warnStep: !!pf.warnStep };
  }
  return S.ui.draft;
}

function restBanner() {
  const r = S.rest;
  if (!r) return "";
  const s = T.restElapsed();
  const ready = s >= r.min,
    over = s >= r.max;
  const mm = Math.floor(s / 60),
    ss = String(s % 60).padStart(2, "0");
  return html`<div class="rest ${ready ? "is-ready" : ""} ${over ? "is-over" : ""}" data-key="rest" role="timer" aria-live="off">
    <div class="rest-ring">
      <svg viewBox="0 0 64 64" aria-hidden="true" data-keep data-key="rr-${r.start}" style="--dur:${r.max}s;--delay:-${Math.min(s, r.max)}s">
        <circle cx="32" cy="32" r="28" class="rr-track"></circle>
        <circle cx="32" cy="32" r="28" class="rr-fill" pathLength="100" transform="rotate(-90 32 32)"></circle>
      </svg>
      <span class="rest-clock num">${mm}:${ss}</span>
    </div>
    <div class="grow">
      <div class="rest-title">${over ? $t("Süre doldu") : ready ? $t("Hazırsan başla") : $t("Dinlen")}</div>
      <div class="note">${$t("{a}–{b} sn arası", { a: r.min, b: r.max })}</div>
    </div>
    <button type="button" class="btn sm ${ready ? "primary" : ""}" data-a="restEnd">${$t("Hazırım")}</button>
  </div>`;
}

function setStep(w, st, p) {
  const ex = st.ex;
  const D = draftFor(w, st, p);
  const pairs = T.dayPairs(p, w.day);
  const order = (w.pairOrder || pairs.map((_, i) => i)).filter((i) => pairs[i]);
  const pIdx = st.pi === "opt" ? null : order.indexOf(st.pi) + 1;
  const perf = T.lastPerf(ex.id);
  const sg = T.suggestion(ex, perf, p);
  const own = (w.log || {})[ex.id] || [];
  const floorMove = T.floorChange(w, st, p);
  const after = T.stepAfter(w, st);
  const kicker =
    (st.pi === "opt" ? $t("Zaman kalırsa") : (st.n > 1 ? $t("Süperset") : $t("Bölüm")) + " " + pIdx + "/" + order.length) +
    " · " + $t("Tur {a}/{b}", { a: st.r, b: st.rounds }) +
    (st.n > 1 ? " · " + $t("{n}. hareket", { n: st.ii + 1 }) : "");
  return html`<div class="step-card" data-key="step-${ex.id}">
    <div class="step-kicker">${kicker}</div>
    ${floorMove ? html`<div class="mt8">${badge(floorMove, "accent")}</div>` : ""}
    <h2 class="step-name">${T.exName(ex)}</h2>
    <p class="step-meta">${ex.type === "bodyweight" ? $t("Vücut ağırlığı") + " · " : ex.type === "assisted" ? $t("Yardımlı") + " · " : ""}${$t("{a}–{b} tekrar", { a: p.repMin, b: p.repMax })}${ex.floor ? " · " + $t(T.FLOOR[ex.floor]) : ""}</p>
    ${ex.note ? html`<p class="note mt8">${ex.note}</p>` : ""}
    <p class="step-last mt12">${perf ? html`${$t("Geçen sefer ({date}):", { date: fd(perf.date) })} <span class="num">${fmtSets(perf.sets, ex)}</span>` : $t("Bu hareketi ilk kez kaydediyorsun.")}</p>
    ${D.bumped && sg ? html`<div class="mt8">${badge(sg.text, "accent")}</div>` : ""}
    ${D.warnStep
      ? html`<p class="note warn-note mt8">${$t("Geçen sefer tüm setler {n} tekrardı, ama programda artış adımı {s} kg görünüyor; büyük ihtimalle yanlış girilmiş. Ağırlığı kendin seç, sonra Programı düzenle'den adımı düzelt (2,5 ya da 5 kg gibi).", { n: p.repMax, s: n1(ex.step) })}</p>`
      : ""}
    <div class="${ex.type === "bodyweight" ? "" : "grid2"} mt16 steppers">
      ${ex.type === "bodyweight"
        ? ""
        : html`<div>
            <div class="stepper">
              <button type="button" class="step-btn" data-a="trBump" data-f="kg" data-d="-1" aria-label="${$t("Ağırlık azalt")}">${icon("minus", 22)}</button>
              <input class="step-val" inputmode="decimal" autocomplete="off" value="${D.kg === "" || D.kg == null ? "" : n1(D.kg)}" data-in="trDraft" data-f="kg" aria-label="${kgLabel(ex)}" placeholder="–" />
              <button type="button" class="step-btn" data-a="trBump" data-f="kg" data-d="1" aria-label="${$t("Ağırlık artır")}">${icon("plus", 22)}</button>
            </div>
            <div class="step-unit">${kgLabel(ex)} · ${$t("adım {v}", { v: n1(ex.step || 5) })}</div>
          </div>`}
      <div>
        <div class="stepper">
          <button type="button" class="step-btn" data-a="trBump" data-f="reps" data-d="-1" aria-label="${$t("Tekrar azalt")}">${icon("minus", 22)}</button>
          <input class="step-val" inputmode="numeric" autocomplete="off" value="${D.reps ?? ""}" data-in="trDraft" data-f="reps" aria-label="${$t("Tekrar")}" />
          <button type="button" class="step-btn" data-a="trBump" data-f="reps" data-d="1" aria-label="${$t("Tekrar artır")}">${icon("plus", 22)}</button>
        </div>
        <div class="step-unit">${$t("Tekrar")}</div>
      </div>
    </div>
    <button type="button" class="btn primary block xl mt16" data-a="trSave">${$t("Seti kaydet")}</button>
    ${own.length
      ? html`<div class="chips mt16">
          ${own.map(
            (s, i) => html`<button type="button" class="chip" data-a="setEdit" data-ex="${ex.id}" data-i="${i}">${$t("{n}. set", { n: i + 1 })} <span class="count num">${fmtSet(s, ex)}</span></button>`
          )}
        </div>`
      : ""}
    <div class="step-tools mt16">
      ${st.pi !== "opt" && order.length > 1 && st.r === 1 && st.ii === 0 && !own.length
        ? html`<button type="button" class="btn sm ghost" data-a="trLater" data-pi="${st.pi}">${icon("later", 18)}${$t("Sonraya bırak")}</button>`
        : ""}
      <button type="button" class="btn sm ghost" data-a="trSkip" data-ex="${ex.id}">${icon("skip", 18)}${$t("Hareketi atla")}</button>
    </div>
    ${after ? html`<p class="step-after">${$t("Sırada:")} ${after.kind === "set" ? T.exName(after.ex) + (after.r !== st.r ? " · " + $t("{n}. tur", { n: after.r }) : "") : after.kind === "tread" ? $t("eğimli yürüyüş") : after.kind === "optAsk" ? $t("ek hareketler") : $t("bitiş")}</p>` : ""}
  </div>`;
}

function optStep(p) {
  const o = p.optional;
  return html`<div class="step-card" data-key="step-opt">
    <div class="step-kicker">${$t("Ek bölüm")}</div>
    <h2 class="step-name">${o.name || $t("Zaman kalırsa")}</h2>
    <p class="step-meta">${o.items.map((i) => T.exName(i)).join(" + ")} · ${$t("{n} tur", { n: o.sets || 2 })}</p>
    <div class="btns mt24">
      <button type="button" class="btn primary" data-a="trOpt" data-v="yes">${$t("Yapacağım")}</button>
      <button type="button" class="btn" data-a="trOpt" data-v="no">${$t("Bugün yok")}</button>
    </div>
  </div>`;
}

function treadStep(p) {
  const ts = T.treadSuggest(p);
  if (!S.ui.tread) S.ui.tread = { ...ts.base };
  const v = S.ui.tread;
  const st = (f, label, unit, step) => html`<div>
    <div class="stepper sm">
      <button type="button" class="step-btn" data-a="trTread" data-f="${f}" data-d="${-step}" aria-label="${$t("{x} azalt", { x: label })}">${icon("minus", 20)}</button>
      <input class="step-val" inputmode="decimal" value="${n1(v[f])}" data-in="trTreadIn" data-f="${f}" aria-label="${label}" />
      <button type="button" class="step-btn" data-a="trTread" data-f="${f}" data-d="${step}" aria-label="${$t("{x} artır", { x: label })}">${icon("plus", 20)}</button>
    </div>
    <div class="step-unit">${label}${unit ? " · " + unit : ""}</div>
  </div>`;
  return html`<div class="step-card" data-key="step-tread">
    <div class="step-kicker">${$t("Son bölüm")}</div>
    <h2 class="step-name">${$t("Eğimli yürüyüş")}</h2>
    <p class="note mt8">${ts.text}</p>
    ${ts.sug ? html`<button type="button" class="btn sm mt12" data-a="trTreadSug">${$t("Öneriyi uygula")}</button>` : ""}
    <div class="grid3 mt16">${st("min", $t("Süre"), $t("dk"), 5)}${st("incline", $t("Eğim"), "", 0.5)}${st("speed", $t("Hız"), "km/s", 0.5)}</div>
    ${S.settings.bantUrl && /^https:\/\//.test(S.settings.bantUrl)
      ? html`<a class="btn sm ghost mt12" href="${S.settings.bantUrl}" target="_blank" rel="noopener">${icon("link", 16)}${$t("Bant videosu")}</a>`
      : ""}
    <div class="btns mt16">
      <button type="button" class="btn primary" data-a="trTreadSave">${$t("Kaydet")}</button>
      <button type="button" class="btn" data-a="trTreadSkip">${$t("Bugün yok")}</button>
    </div>
  </div>`;
}

function finishStep(w) {
  const c = T.setCounts(w);
  return html`<div class="step-card" data-key="step-finish">
    <div class="step-kicker">${$t("Bitiş")}</div>
    <h2 class="step-name">${$t("Hepsi bu kadar")}</h2>
    <p class="step-meta num">${c.done} set${w.treadmill ? " · " + $t("bant {m} dk", { m: w.treadmill.min }) : ""}</p>
    <button type="button" class="btn primary block xl mt24" data-a="trFinish">${$t("Antrenmanı bitir")}</button>
  </div>`;
}

function session() {
  const w = S.cur;
  const p = T.programById(w.programId);
  const st = T.currentStep(w);
  const c = T.setCounts(w);
  const pct = c.total ? c.done / c.total : 0;
  let body;
  if (st.kind === "set") body = setStep(w, st, p);
  else if (st.kind === "optAsk") body = optStep(p);
  else if (st.kind === "tread") body = treadStep(p);
  else body = finishStep(w);
  return html`<div class="screen session">
    <div class="session-top">
      <button type="button" class="icon-btn" data-a="trMenu" aria-label="${$t("Genel bakış")}">${icon("list", 22)}</button>
      <div class="session-title">
        <span>${$t("{d} günü", { d: w.day })}</span>
        <span class="muted num">${c.done}/${c.total} set</span>
      </div>
      <a class="icon-btn" href="#bugun" aria-label="${$t("Bugün ekranına dön")}">${icon("x", 22)}</a>
    </div>
    <div class="bar mt8"><i style="transform:scaleX(${Math.round(pct * 1000) / 1000})"></i></div>
    ${restBanner()}
    ${body}
    ${S.settings.musicUrl && /^https:\/\//.test(S.settings.musicUrl)
      ? html`<a class="btn sm ghost mt16" href="${S.settings.musicUrl}" target="_blank" rel="noopener">${icon("speaker", 16)}${$t("Müzik")}</a>`
      : ""}
  </div>`;
}

/* ================= manual entry ================= */

function manualView() {
  const M = S.ui.manual;
  if (!M) {
    return html`<div class="screen">${head({ back: { href: "#antrenman", label: $t("Antrenman") }, title: $t("Geçmiş antrenman") })}${empty($t("Taslak yok."))}</div>`;
  }
  const p = T.programById(M.programId);
  const { pairs, opt, other } = T.manualParts(M, p);
  const keys = T.dayKeys(p);
  const exBlock = (it) => {
    const rows = T.manualRows(M, it);
    const bw = it.type === "bodyweight";
    return html`<div class="man-ex" data-key="me-${it.id}">
      <div class="man-name">${T.exName(it)}${it.type === "assisted" ? html` <span class="faint">· ${$t("yardım kg")}</span>` : ""}</div>
      ${rows.map(
        (r, i) => html`<div class="man-row">
          <span class="man-i num">${i + 1}</span>
          ${bw ? "" : html`<input class="input num" inputmode="decimal" placeholder="kg" value="${r.kg}" data-in="manRow" data-ex="${it.id}" data-i="${i}" data-f="kg" />`}
          <input class="input num" inputmode="numeric" placeholder="${$t("tekrar")}" value="${r.reps}" data-in="manRow" data-ex="${it.id}" data-i="${i}" data-f="reps" />
        </div>`
      )}
      <button type="button" class="btn sm ghost" data-a="manAddSet" data-ex="${it.id}">${icon("plus", 16)}${$t("Set ekle")}</button>
    </div>`;
  };
  return html`<div class="screen manual">
    ${head({ back: { href: "#antrenman", label: $t("Antrenman") }, title: M.id ? $t("Kaydı düzenle") : $t("Geçmiş antrenman") })}
    <div class="card">
      <div class="grid2">
        <div class="field"><label>${$t("Tarih")}</label><input class="input" type="date" max="${today()}" value="${M.date}" data-in="manField" data-f="date" /></div>
        <div class="field"><label>${$t("Toplam süre (dk)")}</label><input class="input num" inputmode="numeric" placeholder="${$t("örn. 65")}" value="${M.dur}" data-in="manField" data-f="dur" /></div>
      </div>
      ${keys.length > 1 ? html`<div class="field mt16"><label>${$t("Gün")}</label>${seg(keys.map((k) => [k, $t("{d} günü", { d: k })]), M.day, "manDay")}</div>` : ""}
    </div>
    ${pairs.map(
      (pr, i) => html`<div class="card mt12" data-key="mp-${M.day}-${i}">
        <div class="card-label">${pr.items.length > 1 ? $t("Süperset") : $t("Bölüm")} ${i + 1}</div>
        ${pr.items.map(exBlock)}
      </div>`
    )}
    ${opt.length ? html`<div class="card mt12"><div class="card-label">${p.optional.name || $t("Zaman kalırsa")}</div>${opt.map(exBlock)}</div>` : ""}
    ${other.length ? html`<div class="card mt12"><div class="card-label">${$t("Programda olmayan hareketler")}</div>${other.map(exBlock)}</div>` : ""}
    <div class="card mt12">
      <div class="card-label">${$t("Eğimli yürüyüş")}</div>
      <div class="grid3 mt12">
        <div class="field"><label>${$t("Süre (dk)")}</label><input class="input num" inputmode="decimal" value="${M.tread.min}" data-in="manTread" data-f="min" /></div>
        <div class="field"><label>${$t("Eğim")}</label><input class="input num" inputmode="decimal" value="${M.tread.incline}" data-in="manTread" data-f="incline" /></div>
        <div class="field"><label>${$t("Hız")}</label><input class="input num" inputmode="decimal" value="${M.tread.speed}" data-in="manTread" data-f="speed" /></div>
      </div>
    </div>
    ${err(S.ui.manErr)}
    <div class="btns mt16">
      <button type="button" class="btn primary" data-a="manSave">${$t("Kaydet")}</button>
      <button type="button" class="btn" data-a="manCancel">${$t("Vazgeç")}</button>
    </div>
    ${M.id ? html`<button type="button" class="btn ghost danger block mt8" data-a="histDelete" data-id="${M.id}">${$t("Bu kaydı sil")}</button>` : ""}
  </div>`;
}

/* ================= program editor ================= */

function editorView() {
  const E = S.ui.editor;
  if (!E) return html`<div class="screen">${head({ back: { href: "#antrenman", label: $t("Antrenman") }, title: $t("Program") })}${empty($t("Taslak yok."))}</div>`;
  const { P, G } = E;
  const keys = T.dayKeys(P);
  const itemRow = (it, d, pi, i) => html`<div class="pe-item" data-key="pe-${it.id}">
    <div class="row">
      <input class="input grow" placeholder="${$t("Hareket adı")}" value="${it.name}" data-in="peField" data-d="${d}" data-p="${pi}" data-i="${i}" data-f="name" />
      <button type="button" class="icon-btn" data-a="peUp" data-d="${d}" data-p="${pi}" data-i="${i}" aria-label="${$t("Yukarı taşı")}">${icon("chevL", 18, "rot90")}</button>
      <button type="button" class="icon-btn" data-a="peDel" data-d="${d}" data-p="${pi}" data-i="${i}" aria-label="${$t("Sil")}">${icon("trash", 18)}</button>
    </div>
    <div class="grid2 mt8">
      <label class="mini">${$t("Tür")}
        <select class="input" data-ch="peField" data-d="${d}" data-p="${pi}" data-i="${i}" data-f="type">
          ${T.EX_TYPES.map(([v, l]) => html`<option value="${v}" ${(it.type || "weight") === v ? raw("selected") : ""}>${$t(l)}</option>`)}
        </select>
      </label>
      <label class="mini">${$t("Kat")}
        <select class="input" data-ch="peField" data-d="${d}" data-p="${pi}" data-i="${i}" data-f="floor">
          <option value="">${$t("Belirtilmedi")}</option>
          <option value="1" ${+it.floor === 1 ? raw("selected") : ""}>${$t("Alt kat")}</option>
          <option value="2" ${+it.floor === 2 ? raw("selected") : ""}>${$t("Üst kat")}</option>
        </select>
      </label>
    </div>
    ${it.type === "bodyweight"
      ? ""
      : html`<div class="grid2 mt8">
          <label class="mini">${$t("Artış adımı (kg)")}
            <input class="input num" inputmode="decimal" value="${it.step ?? 5}" data-in="peField" data-d="${d}" data-p="${pi}" data-i="${i}" data-f="step" data-live />
          </label>
          <span></span>
        </div>
        ${+it.step > 10 ? html`<p class="note warn-note mt8">${$t("{v} kg tek seferde büyük bir artış; ağırlık yerine adım mı yazıldı? Genelde 2,5 ya da 5 kg.", { v: n1(it.step) })}</p>` : ""}`}
    <input class="input mt8" placeholder="${$t("Not (isteğe bağlı)")}" value="${it.note || ""}" data-in="peField" data-d="${d}" data-p="${pi}" data-i="${i}" data-f="note" />
  </div>`;
  const num2 = (label, f) => html`<div class="field"><label>${label}</label><input class="input num" inputmode="numeric" value="${G[f] ?? ""}" data-in="peG" data-f="${f}" /></div>`;
  return html`<div class="screen editor">
    ${head({ back: { href: "#antrenman", label: $t("Antrenman") }, title: $t("Programı düzenle") })}
    <div class="card">
      <div class="field"><label>${$t("Program adı")}</label><input class="input" maxlength="40" placeholder="${$t("Örn. Tam vücut")}" value="${P.name || ""}" data-in="peTop" data-f="name" /></div>
      <div class="grid2 mt12">${num2($t("1. hafta set"), "s1")}${num2($t("Sonraki haftalar set"), "s2")}</div>
      <div class="grid2 mt12">${num2($t("Tekrar (en az)"), "repMin")}${num2($t("Tekrar (en çok)"), "repMax")}</div>
      <div class="grid2 mt12">${num2($t("Dinlenme (sn, en az)"), "rest0")}${num2($t("Dinlenme (sn, en çok)"), "rest1")}</div>
    </div>
    ${keys.map(
      (k) => html`<div class="card mt12" data-key="pd-${k}">
        <div class="spread"><div class="card-title">${$t("{d} günü", { d: k })}</div>
          ${keys.length > 1 ? html`<button type="button" class="btn sm ghost danger" data-a="peDelDay" data-d="${k}">${$t("Günü sil")}</button>` : ""}
        </div>
        ${P.days[k].pairs.map(
          (pr, pi) => html`<div class="pe-pair mt12" data-key="pp-${k}-${pi}">
            <div class="spread"><span class="card-label">${pr.items.length > 1 ? $t("Süperset") : $t("Bölüm")} ${pi + 1}</span>
              <span class="row">
                <button type="button" class="icon-btn" data-a="pePairUp" data-d="${k}" data-p="${pi}" aria-label="${$t("Bölümü yukarı taşı")}">${icon("chevL", 18, "rot90")}</button>
                <button type="button" class="icon-btn" data-a="pePairDel" data-d="${k}" data-p="${pi}" aria-label="${$t("Bölümü sil")}">${icon("trash", 18)}</button>
              </span>
            </div>
            ${pr.items.map((it, i) => itemRow(it, k, pi, i))}
            <button type="button" class="btn sm ghost" data-a="peAdd" data-d="${k}" data-p="${pi}">${icon("plus", 16)}${$t("Bu bölüme hareket ekle")}</button>
          </div>`
        )}
        <button type="button" class="btn sm mt12" data-a="pePairAdd" data-d="${k}">${icon("plus", 16)}${$t("Bölüm ekle")}</button>
      </div>`
    )}
    <div class="card mt12">
      <div class="card-title">${(P.optional && P.optional.name) || $t("Zaman kalırsa")}</div>
      ${((P.optional || {}).items || []).map((it, i) => itemRow(it, "opt", 0, i))}
      <button type="button" class="btn sm mt12" data-a="peAdd" data-d="opt" data-p="0">${icon("plus", 16)}${$t("Ek hareket ekle")}</button>
    </div>
    <div class="card mt12"><div class="li">
      <span class="li-main"><span class="li-title">${$t("Sonda eğimli yürüyüş")}</span><span class="li-sub">${$t("Koşu bandında süre, eğim ve hız kaydı; haftalık tek değişken önerisi")}</span></span>
      ${switchBtn(!!P.treadmill, "peTread", {}, $t("Sonda eğimli yürüyüş"))}
    </div></div>
    ${keys.length < 8 ? html`<button type="button" class="btn ghost block mt12" data-a="peDayAdd">${icon("plus", 16)}${$t("Yeni gün ekle")}</button>` : ""}
    ${err(S.ui.peErr)}
    <div class="btns mt16">
      <button type="button" class="btn primary" data-a="peSave">${$t("Kaydet")}</button>
      <button type="button" class="btn" data-a="peCancel">${$t("Vazgeç")}</button>
    </div>
  </div>`;
}

/* ================= view ================= */

function view(route) {
  if (!isLoaded("programs", "workouts")) return html`<div class="screen">${head({ title: $t("Antrenman") })}<div class="card skel"></div></div>`;
  if (S.cur) return session();
  if (route.sub === "elle") return manualView();
  if (route.sub === "program") return editorView();
  if (route.sub === "gecmis") return historyAll();
  return overview();
}
registerView("antrenman", view);

/* ================= sheets ================= */

registerSheet("hist", {
  title: (sh) => {
    const w = S.workouts.find((x) => x.id === sh.id);
    return w ? `${fdDay(w.date)} · ${$t("{d} günü", { d: w.day })}` : $t("Antrenman");
  },
  render(sh) {
    const w = S.workouts.find((x) => x.id === sh.id);
    if (!w) return empty($t("Kayıt bulunamadı."));
    const p = T.programById(w.programId);
    const items = T.allItems(p);
    const m = T.wMin(w);
    return html`<p class="muted">${T.loggedSets(w)} set${m ? " · " + $t("{m} dk", { m }) : ""}${w.manual ? " · " + $t("elle girildi") : ""}</p>
      <div class="list mt12">
        ${Object.entries(w.log || {}).map(
          ([id, ss]) => html`<div class="li"><span class="li-main"><span class="li-title">${T.exName(items[id] || { name: id })}</span><span class="li-sub num">${fmtSets(ss, items[id])}</span></span></div>`
        )}
        ${w.treadmill
          ? html`<div class="li"><span class="li-main"><span class="li-title">${$t("Eğimli yürüyüş")}</span><span class="li-sub num">${$t("{m} dk · eğim {i} · hız {s}", { m: w.treadmill.min, i: n1(w.treadmill.incline), s: n1(w.treadmill.speed) })}</span></span></div>`
          : ""}
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn" data-a="histEdit" data-id="${w.id}">${$t("Düzenle")}</button>
        <button type="button" class="btn ghost danger" data-a="histDelete" data-id="${w.id}">${$t("Sil")}</button>
      </div>`;
  },
});

registerSheet("setEdit", {
  title: () => $t("Seti düzenle"),
  render(sh) {
    const s = ((S.cur && S.cur.log[sh.ex]) || [])[sh.i];
    if (!s) return empty($t("Set bulunamadı."));
    const p = T.programById(S.cur.programId);
    const it = T.allItems(p)[sh.ex] || {};
    return html`<p class="muted">${T.exName(it)} · ${$t("{n}. set", { n: sh.i + 1 })}</p>
      <div class="grid2 mt16">
        ${it.type === "bodyweight" ? "" : html`<div class="field"><label>${kgLabel(it)}</label><input class="input num" inputmode="decimal" value="${sh.form.kg}" data-in="form" data-f="kg" /></div>`}
        <div class="field"><label>${$t("Tekrar")}</label><input class="input num" inputmode="numeric" value="${sh.form.reps}" data-in="form" data-f="reps" /></div>
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn primary" data-a="setEditSave">${$t("Kaydet")}</button>
        <button type="button" class="btn ghost danger" data-a="setEditDel">${$t("Seti sil")}</button>
      </div>`;
  },
});

registerSheet("trMenu", {
  title: () => $t("Genel bakış"),
  tall: false,
  render() {
    const w = S.cur;
    if (!w) return "";
    const p = T.programById(w.programId);
    const pairs = T.dayPairs(p, w.day);
    const order = (w.pairOrder || pairs.map((_, i) => i)).filter((i) => pairs[i]);
    const skipped = Object.keys(w.skipped || {});
    const items = T.allItems(p);
    return html`<div class="list">
        ${order.map((pi, k) => {
          const pr = pairs[pi];
          return html`<div class="li"><span class="li-main">
            <span class="li-title">${k + 1}. ${pr.items.map((it) => T.exName(it)).join(" + ")}</span>
            <span class="li-sub num">${pr.items.map((it) => `${((w.log || {})[it.id] || []).length}/${w.skipped?.[it.id] ? $t("atlandı") : w.sets}`).join(" · ")}</span>
          </span></div>`;
        })}
      </div>
      ${skipped.length
        ? html`<div class="mt16"><div class="field-label">${$t("Atlanan hareketler")}</div><div class="chips mt8">
            ${skipped.map((id) => html`<button type="button" class="chip" data-a="trUnskip" data-ex="${id}">${T.exName(items[id] || { name: id })} · ${$t("geri al")}</button>`)}
          </div></div>`
        : ""}
      <div class="mt24">
        ${S.sheet && S.sheet.confirm
          ? html`<p class="muted">${$t("Bu antrenmanın kayıtları silinir. Emin misin?")}</p>
              <div class="btns mt12"><button type="button" class="btn danger" data-a="trCancelYes">${$t("Evet, iptal et")}</button><button type="button" class="btn" data-a="trCancelNo">${$t("Vazgeç")}</button></div>`
          : html`<button type="button" class="btn ghost danger block" data-a="trCancelAsk">${$t("Antrenmanı iptal et")}</button>`}
      </div>`;
  },
});

registerSheet("finDur", {
  title: () => $t("Antrenman kaç dakika sürdü?"),
  render(sh) {
    return html`<p class="muted">${$t("Antrenman {n} dakikadır açık; büyük ihtimalle bitirmeyi unuttun. Gerçek süreyi yaz ya da boş bırak.", { n: sh.open })}</p>
      <div class="field mt16"><label>${$t("Süre (dk)")}</label><input class="input num" inputmode="numeric" placeholder="${$t("örn. 65")}" value="${sh.form.v}" data-in="form" data-f="v" autofocus /></div>
      ${err(sh.err)}
      <div class="sheet-actions"><button type="button" class="btn primary" data-a="trFinishDur">${$t("Bitir")}</button></div>`;
  },
});

registerSheet("sched", {
  title: () => $t("Antrenman düzeni"),
  render() {
    const p = T.activeProgram();
    if (!p) return "";
    const flex = T.isFlex(p);
    const td = T.trainDays(p);
    return html`${seg([["flex", $t("Esnek")], ["fixed", $t("Sabit günler")]], flex ? "flex" : "fixed", "schedSet")}
      <p class="note mt12">${flex ? $t("Haftalık hedef sayısı var, gün sabit değil. Listeler (A, B) sırayla gelir.") : $t("Seçtiğin günler antrenman günü sayılır; o günler hatırlatılır.")}</p>
      ${flex
        ? html`<div class="field mt16"><label>${$t("Haftada kaç antrenman?")}</label>
            <div class="chips">${[1, 2, 3, 4, 5, 6].map((n) => html`<button type="button" class="chip" aria-pressed="${T.perWeek(p) === n}" data-a="perWeekSet" data-n="${n}">${n}</button>`)}</div></div>`
        : html`<div class="field mt16"><label>${$t("Günler")}</label>
            <div class="chips">${[1, 2, 3, 4, 5, 6, 0].map((g) => html`<button type="button" class="chip" aria-pressed="${td.includes(g)}" data-a="trainDay" data-g="${g}">${TR_DAY[g]}</button>`)}</div></div>`}
      <div class="sheet-actions"><button type="button" class="btn primary" data-a="sheetClose">${$t("Tamam")}</button></div>`;
  },
});

/* ================= actions ================= */

registerActions({
  trStart(el) {
    T.primeAudio();
    T.startWorkout(el.dataset.day);
    S.ui.draft = null;
    S.ui.tread = null;
    haptic(14);
    window.scrollTo(0, 0);
  },
  trSwap() {
    S.swap = ((S.swap || 0) + 1) % T.dayKeys(T.activeProgram()).length;
    invalidate();
  },
  trBump(el) {
    const st = T.currentStep(S.cur);
    if (!st || st.kind !== "set") return;
    const f = el.dataset.f,
      d = +el.dataset.d;
    const D = S.ui.draft;
    const step = f === "kg" ? st.ex.step || 5 : 1;
    let v = num(D[f]);
    if (v == null) v = f === "kg" ? 0 : T.activeProgram().repMin || 10;
    D[f] = Math.max(0, Math.round((v + d * step) * 10) / 10);
    D.bumped = false;
    haptic(5);
    invalidate();
  },
  trSave() {
    T.primeAudio();
    const D = S.ui.draft || {};
    const e = T.logSet(D.kg, D.reps);
    if (e) return toast(e, { kind: "error" });
    haptic(16);
    window.scrollTo({ top: 0, behavior: "smooth" });
  },
  trSkip(el) {
    const id = el.dataset.ex;
    T.skipEx(id);
    toast($t("Hareket atlandı"), { undo: () => T.unskip(id) });
  },
  trUnskip(el) {
    T.unskip(el.dataset.ex);
  },
  trLater(el) {
    const before = S.cur.pairOrder.slice();
    T.pairLater(+el.dataset.pi);
    toast($t("Bu bölüm sona alındı"), {
      undo: () => {
        S.cur.pairOrder = before;
        T.saveCur();
        invalidate();
      },
    });
  },
  trOpt(el) {
    T.setOptional(el.dataset.v);
  },
  trTread(el) {
    const v = S.ui.tread;
    const f = el.dataset.f;
    v[f] = Math.max(0, Math.round(((num(v[f]) || 0) + +el.dataset.d) * 10) / 10);
    haptic(5);
    invalidate();
  },
  trTreadSug() {
    const ts = T.treadSuggest(T.programById(S.cur.programId));
    if (ts.sug) S.ui.tread = { ...ts.sug };
    invalidate();
  },
  trTreadSave() {
    const e = T.saveTread(S.ui.tread || {});
    if (e) return toast(e, { kind: "error" });
    haptic(12);
  },
  trTreadSkip() {
    T.skipTread();
  },
  trFinish() {
    const w = S.cur;
    const { open, est } = T.openMinutes(w);
    if (open > 150) return openSheet("finDur", { open, form: { v: est == null ? "" : String(est) } });
    T.finishWorkout();
    haptic(30);
    window.scrollTo(0, 0);
  },
  trFinishDur() {
    const sh = S.sheet;
    const raw0 = String(sh.form.v ?? "").trim();
    let dm = null;
    if (raw0 !== "") {
      dm = num(raw0);
      if (dm == null || dm < 1 || dm > 600) return patchSheet({ err: $t("Süreyi dakika olarak yaz, örn. 65.") });
    }
    closeSheet();
    T.finishWorkout(dm == null ? null : Math.round(dm));
    window.scrollTo(0, 0);
  },
  trSummaryClose() {
    S.lastFinished = null;
    invalidate();
  },
  trMenu() {
    openSheet("trMenu", { confirm: false });
  },
  trCancelAsk() {
    patchSheet({ confirm: true });
  },
  trCancelNo() {
    patchSheet({ confirm: false });
  },
  trCancelYes() {
    closeSheet();
    T.cancelWorkout();
    toast($t("Antrenman iptal edildi"));
  },
  restEnd() {
    T.endRest();
  },
  setEdit(el) {
    const s = S.cur.log[el.dataset.ex][+el.dataset.i];
    openSheet("setEdit", { ex: el.dataset.ex, i: +el.dataset.i, form: { kg: s.kg == null ? "" : n1(s.kg), reps: s.reps } });
  },
  setEditSave() {
    const sh = S.sheet;
    T.editSet(sh.ex, sh.i, sh.form.kg, sh.form.reps);
    S.ui.draft = null;
    closeSheet();
  },
  setEditDel() {
    const sh = S.sheet;
    T.deleteSet(sh.ex, sh.i);
    S.ui.draft = null;
    closeSheet();
  },
  histOpen(el) {
    openSheet("hist", { id: el.dataset.id });
  },
  histEdit(el) {
    const w = S.workouts.find((x) => x.id === el.dataset.id);
    if (!w) return;
    S.ui.manual = T.manualFrom(w);
    S.ui.manErr = null;
    closeSheet();
    go("antrenman", "elle");
  },
  histDelete(el) {
    const id = el.dataset.id;
    const w = T.deleteWorkout(id);
    if (S.sheet) closeSheet();
    if (S.route.sub === "elle") {
      S.ui.manual = null;
      go("antrenman");
    }
    toast($t("Antrenman kaydı silindi"), { undo: () => T.restoreWorkout(w) });
  },
  manualNew() {
    if (S.cur) return toast($t("Önce devam eden antrenmanı bitir."), { kind: "error" });
    S.ui.manual = T.manualNew();
    S.ui.manErr = null;
    go("antrenman", "elle");
  },
  manDay(el) {
    S.ui.manual.day = el.dataset.v;
    invalidate();
  },
  manAddSet(el) {
    const M = S.ui.manual;
    (M.rows[el.dataset.ex] = M.rows[el.dataset.ex] || []).push({ kg: "", reps: "" });
    invalidate();
  },
  manSave() {
    const r = T.saveManual(S.ui.manual);
    if (r.error) {
      S.ui.manErr = r.error;
      return invalidate();
    }
    S.ui.manual = null;
    S.ui.manErr = null;
    toast($t("Antrenman kaydedildi"));
    go("antrenman");
  },
  manCancel() {
    S.ui.manual = null;
    go("antrenman");
  },
  editorOpen() {
    if (S.cur) return toast($t("Önce devam eden antrenmanı bitir ya da iptal et."), { kind: "error" });
    S.ui.editor = T.editorDraft();
    S.ui.peErr = null;
    go("antrenman", "program");
  },
  editorNew() {
    S.ui.editor = T.editorDraft(Object.assign({ id: "p" + Date.now().toString(36) }, blankProgram()));
    S.ui.peErr = null;
    go("antrenman", "program");
  },
  editorExample() {
    S.ui.editor = T.editorDraft(Object.assign({ id: "p" + Date.now().toString(36) }, exampleProgram()));
    S.ui.peErr = null;
    go("antrenman", "program");
  },
  peTread() {
    const P = S.ui.editor.P;
    if (P.treadmill) delete P.treadmill;
    else P.treadmill = T.DEFAULT_TREAD();
    invalidate();
  },
  peAdd(el) {
    T.peItems(S.ui.editor.P, el.dataset.d, +el.dataset.p).push(T.newItem());
    invalidate();
  },
  peDel(el) {
    const P = S.ui.editor.P,
      its = T.peItems(P, el.dataset.d, +el.dataset.p);
    const r = its.splice(+el.dataset.i, 1)[0];
    if (r) T.peArchive(P, r);
    invalidate();
  },
  peUp(el) {
    const its = T.peItems(S.ui.editor.P, el.dataset.d, +el.dataset.p),
      i = +el.dataset.i;
    if (i > 0) [its[i - 1], its[i]] = [its[i], its[i - 1]];
    invalidate();
  },
  pePairAdd(el) {
    S.ui.editor.P.days[el.dataset.d].pairs.push({ items: [T.newItem()] });
    invalidate();
  },
  pePairDel(el) {
    const P = S.ui.editor.P,
      ps = P.days[el.dataset.d].pairs;
    const r = ps.splice(+el.dataset.p, 1)[0];
    if (r) r.items.forEach((it) => T.peArchive(P, it));
    invalidate();
  },
  pePairUp(el) {
    const ps = S.ui.editor.P.days[el.dataset.d].pairs,
      i = +el.dataset.p;
    if (i > 0) [ps[i - 1], ps[i]] = [ps[i], ps[i - 1]];
    invalidate();
  },
  peDayAdd() {
    const P = S.ui.editor.P;
    const nl = "ABCDEFGH".split("").find((c) => !P.days[c]);
    if (!nl) return;
    const ks = T.dayKeys(P);
    P.days[nl] = { pairs: [{ items: [T.newItem()] }] };
    P.dayOrder = ks.concat([nl]);
    invalidate();
  },
  peDelDay(el) {
    const P = S.ui.editor.P,
      d = el.dataset.d;
    const ks = T.dayKeys(P);
    if (ks.length < 2) return;
    P.days[d].pairs.forEach((pr) => pr.items.forEach((it) => T.peArchive(P, it)));
    delete P.days[d];
    P.dayOrder = ks.filter((k) => k !== d);
    invalidate();
  },
  peSave() {
    const E = S.ui.editor;
    const e = T.saveProgram(E.P, E.G);
    if (e) {
      S.ui.peErr = e;
      return invalidate();
    }
    S.ui.editor = null;
    S.ui.peErr = null;
    toast($t("Program kaydedildi"));
    go("antrenman");
  },
  peCancel() {
    S.ui.editor = null;
    go("antrenman");
  },
  schedSheet() {
    openSheet("sched");
  },
  schedSet(el) {
    const p = T.activeProgram();
    T.updateProgram({ schedule: el.dataset.v === "fixed" ? "fixed" : "flex", perWeek: p.perWeek || T.perWeek(p) });
  },
  perWeekSet(el) {
    T.updateProgram({ perWeek: Math.max(1, Math.min(7, +el.dataset.n || 3)) });
  },
  trainDay(el) {
    T.toggleTrainDay(+el.dataset.g);
  },
});

registerInputs({
  trDraft(el) {
    if (!S.ui.draft) return;
    S.ui.draft[el.dataset.f] = el.value;
    S.ui.draft.bumped = false;
  },
  trTreadIn(el) {
    if (S.ui.tread) S.ui.tread[el.dataset.f] = num(el.value) ?? el.value;
  },
  manField(el) {
    const M = S.ui.manual;
    if (!M) return;
    M[el.dataset.f] = el.value;
    if (el.dataset.f === "date" && !M.id) {
      const p = T.programById(M.programId);
      M.day = T.dayAfter(p, M.date);
      M.sets = T.setsFor(p, T.weekNo(p, M.date));
      invalidate();
    }
  },
  manRow(el) {
    const M = S.ui.manual;
    const rows = M.rows[el.dataset.ex] || (M.rows[el.dataset.ex] = []);
    const i = +el.dataset.i;
    while (rows.length <= i) rows.push({ kg: "", reps: "" });
    rows[i][el.dataset.f] = el.value;
  },
  manTread(el) {
    S.ui.manual.tread[el.dataset.f] = el.value;
  },
  peField(el) {
    const E = S.ui.editor;
    const its = T.peItems(E.P, el.dataset.d, +el.dataset.p);
    const it = its[+el.dataset.i];
    if (!it) return;
    it[el.dataset.f] = el.value;
    if (el.dataset.f === "type" || el.dataset.f === "floor" || el.dataset.f === "step") invalidate();
  },
  peG(el) {
    S.ui.editor.G[el.dataset.f] = el.value;
  },
  peTop(el) {
    S.ui.editor.P[el.dataset.f] = el.value.slice(0, 40);
  },
});

void relDay;
void clone;
