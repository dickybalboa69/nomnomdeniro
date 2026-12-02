// İlerleme: weight against the goal path, body composition, strength, consistency and sleep.
// Numbers are shown with their noise: one weekly measurement swings with water, so the
// screen leads with the trend, not the latest point.

import { S, invalidate } from "../core/state.js";
import { html } from "../core/dom.js";
import { registerView, registerActions } from "../core/render.js";
import { isLoaded } from "../core/db.js";
import { today, addDays, diffDays, fd, fdLong, n1, sign, mondayOf, pd, TR_DAY_S, fhm, toMin } from "../core/time.js";
import { head, section, seg, badge, empty, err } from "../ui/kit.js";
import { lineChart, barChart } from "../ui/charts.js";
import { openSheet, closeSheet, registerSheet, patchSheet } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";
import { icon } from "../ui/icons.js";
import * as L from "../domain/life.js";
import * as T from "../domain/training.js";
import * as N from "../domain/nutrition.js";
import { $t, $tk } from "../core/i18n.js";

const METRICS = [
  ["weight", $tk("Kilo"), "kg"],
  ["fatKg", $tk("Yağ"), "kg"],
  ["muscleKg", $tk("Kas"), "kg"],
  ["waist", $tk("Bel"), "cm"],
];

function weightHero() {
  const ms = S.measurements.filter((m) => m.weight);
  if (!ms.length)
    return html`<div class="card">${empty($t("Henüz ölçüm yok. Tartıldığında ya da vücut analizinden sonra buradan ekle."), "scale")}
      <button type="button" class="btn block mt12" data-a="measureAdd">${$t("Ölçüm ekle")}</button></div>`;
  const metric = S.ui.progMetric || "weight";
  const [mk, mlabel, unit] = METRICS.find((x) => x[0] === metric) || METRICS[0];
  const first = ms[0],
    last = ms[ms.length - 1];
  const G = L.goal();
  const tr = L.trend();
  const need = L.neededPace();
  const hasG = !!G && last.date < G.d;
  const pts = ms.filter((m) => m[mk] != null).map((m) => ({ d: m.date, v: +m[mk], tip: `${fd(m.date)} · ${n1(m[mk])} ${unit}` }));
  const isW = mk === "weight";
  const delta = last[mk] != null && first[mk] != null ? last[mk] - first[mk] : null;
  const chart = pts.length
    ? lineChart({
        id: "body-" + mk,
        pts,
        goal: isW && hasG ? { from: { d: last.date, v: last.weight }, to: { d: G.d, v: G.w } } : null,
        proj: isW && tr && hasG ? { from: { d: last.date, v: last.weight }, to: { d: G.d, v: tr.proj(G.d) } } : null,
        fmt: (v) => n1(v),
        xfmt: (d) => fd(d),
        tone: isW ? "var(--ink)" : mk === "fatKg" ? "var(--accent)" : mk === "muscleKg" ? "var(--good)" : "var(--ink)",
        label: $t("{x} grafiği", { x: $t(mlabel) }),
        minSpan: isW ? 6 : 2,
      })
    : empty($t("Bu ölçü için kayıt yok."));
  const projAtGoal = tr && hasG ? tr.proj(G.d) : null;
  return html`<div class="card hero-card" data-key="hero">
    <div class="spread">
      <div>
        <div class="card-label">${$t(mlabel)} · ${fd(last.date)}</div>
        <div class="metric xl mt8 num">${last[mk] != null ? n1(last[mk]) : "–"}<span class="unit">${unit}</span></div>
        ${delta != null ? html`<div class="card-sub num">${sign(delta)} ${unit} · ${$t("{date} tarihinden beri", { date: fd(first.date) })}</div>` : ""}
      </div>
    </div>
    <div class="mt16">${seg(METRICS.map((m) => [m[0], $t(m[1])]), metric, "progMetric")}</div>
    <div class="mt16">${chart}</div>
    ${isW
      ? html`<div class="legend">
          <span><i class="sw"></i>${$t("Ölçümler")}</span>
          ${hasG ? html`<span><i class="sw goal"></i>${$t("Hedefe yol ({kg} kg · {date})", { kg: n1(G.w), date: fd(G.d) })}</span>` : ""}
          ${tr && hasG ? html`<span><i class="sw proj"></i>${$t("Bu gidişle")}</span>` : ""}
        </div>
        <div class="pace mt16">
          ${tr ? html`<div class="pace-row"><span>${$t("Son 8 haftanın eğilimi")}</span><b class="num">${sign(tr.perWeek)} ${$t("kg/hafta")}</b></div>` : ""}
          ${need != null && hasG && last.weight > G.w ? html`<div class="pace-row"><span>${$t("{kg} kg için gereken", { kg: n1(G.w) })}</span><b class="num">${sign(need)} ${$t("kg/hafta")}</b></div>` : ""}
          ${projAtGoal != null ? html`<div class="pace-row"><span>${$t("Bu gidişle {date}", { date: fd(G.d) })}</span><b class="num">≈ ${n1(projAtGoal)} kg</b></div>` : ""}
        </div>
        ${need != null && tr && need < tr.perWeek - 0.15
          ? html`<p class="note mt12">${$t("Hedef tarihine göre biraz gerideyiz. Bunu tek başına daha sert kısıtlamayla kapatmaya çalışma; hızı ve tarihi diyetisyeninle ya da doktorunla birlikte konuş.")}</p>`
          : tr && need != null
            ? html`<p class="note mt12">${$t("Eğilim hedef yolunda. Haftalık ölçümler suyla oynar; tek bir ölçüme değil eğilime bak.")}</p>`
            : ""}`
      : html`<p class="note mt12">${mk === "muscleKg" ? $t("Kilo verirken kası korumak ana hedef: haftalık küçük düşüşler normal, uzun eğilime bak.") : $t("Haftalık ölçümler suyla oynar; tek ölçüme değil eğilime bak.")}</p>`}
  </div>`;
}

function composition() {
  const ms = S.measurements.filter((m) => m.weight);
  if (ms.length < 1) return "";
  const last = ms[ms.length - 1],
    prev = ms.length > 1 ? ms[ms.length - 2] : null,
    first = ms[0];
  const tile = (label, k, unit, goodDown) => {
    if (last[k] == null) return "";
    const dp = prev && prev[k] != null ? last[k] - prev[k] : null;
    const df = first[k] != null && first !== last ? last[k] - first[k] : null;
    const flat = dp != null && Math.abs(dp) < 0.05;
    const tone = dp == null || flat || goodDown == null ? "" : (goodDown ? dp < 0 : dp > 0) ? "good" : "warn";
    return html`<div class="tile">
      <span class="tile-label">${label}</span>
      <span class="metric md num">${n1(last[k])}<span class="unit">${unit}</span></span>
      ${dp != null ? html`<span>${badge(flat ? $t("değişmedi") : (sign(dp) + " " + unit).trim(), tone)}</span>` : ""}
      ${df != null ? html`<span class="tile-sub num">${$t("başlangıçtan {d}", { d: sign(df) })}</span>` : ""}
    </div>`;
  };
  const waterNote =
    prev && last.water != null && prev.water != null && last.weight - prev.weight < 0 && last.water - prev.water < -1
      ? html`<p class="note mt12">${$t("Son haftadaki düşüşün bir kısmı su ({w} kg). Bu normal; yağdaki değişim {f}.", { w: sign(last.water - prev.water), f: prev.fatKg != null && last.fatKg != null ? sign(last.fatKg - prev.fatKg) + " kg" : $t("ayrıca izleniyor") })}</p>`
      : "";
  return section(
    $t("Vücut analizi"),
    html`<div class="card">
      <div class="tiles">
        ${tile($t("Yağ"), "fatKg", "kg", true)}
        ${tile($t("Yağ oranı"), "fatPct", "%", true)}
        ${tile($t("Kas"), "muscleKg", "kg", false)}
        ${tile($t("Su"), "water", "kg", null)}
        ${tile($t("Bel"), "waist", "cm", true)}
        ${tile($t("İç yağlanma"), "visceral", "", true)}
      </div>
      ${waterNote}
      <p class="note mt12">${$t("Son ölçüm: {date}", { date: fdLong(last.date) })}${last.source === "diyetisyen" ? " · " + $t("diyetisyen cihazı") : ""}. ${$t("Rozetler bir önceki ölçüme göre.")}</p>
    </div>`,
    { link: html`<button type="button" class="section-link" data-a="measureList">${$t("Tüm ölçümler")}</button>` }
  );
}

function strength() {
  const exs = T.chartableExercises();
  if (!exs.length)
    return section($t("Güç"), html`<div class="card"><p class="muted">${$t("İki antrenmandan sonra her hareketin ağırlık grafiği burada belirir.")}</p></div>`);
  let cur = S.ui.chartEx;
  if (!cur || !exs.find((e) => e.id === cur)) cur = exs[0].id;
  const it = exs.find((e) => e.id === cur);
  const ser = T.exSeries(cur);
  const firstV = ser[0].v,
    lastV = ser[ser.length - 1].v;
  return section(
    $t("Güç"),
    html`<div class="card">
      <div class="chips scroll">
        ${exs.map((e) => html`<button type="button" class="chip" aria-pressed="${e.id === cur}" data-a="chartEx" data-id="${e.id}">${T.exName(e)}</button>`)}
      </div>
      <div class="spread mt16">
        <div>
          <div class="card-label">${it.type === "assisted" ? $t("Yardım (az olan iyi)") : $t("Seanstaki en yüksek ağırlık")}</div>
          <div class="metric lg mt8 num">${n1(lastV)}<span class="unit">kg</span></div>
        </div>
        ${badge(sign(lastV - firstV) + " kg", (it.type === "assisted" ? lastV < firstV : lastV > firstV) ? "good" : "")}
      </div>
      <div class="mt12">${lineChart({ id: "ex-" + cur, pts: ser.map((s) => ({ d: s.date, v: s.v, tip: `${fd(s.date)} · ${n1(s.v)} kg × ${s.reps}` })), fmt: (v) => n1(v), xfmt: fd, minSpan: 5, label: T.exName(it) })}</div>
    </div>`
  );
}

function consistency() {
  const n = 8;
  const mon = mondayOf(today());
  const weeks = Array.from({ length: n }, (_, i) => addDays(mon, -7 * (n - 1 - i)));
  const p = T.activeProgram();
  const goalN = p ? T.perWeek(p) : 3;
  const wlabel = (ws) => `${pd(ws).getDate()}`;
  const wo = weeks.map((ws) => ({
    label: wlabel(ws),
    v: S.workouts.filter((w) => w.status === "done" && w.date >= ws && w.date <= addDays(ws, 6)).length,
    tone: ws === mon ? "accent" : "",
  }));
  wo.forEach((b, i) => (b.tip = $t("{date} haftası · {n} antrenman", { date: fd(weeks[i]), n: b.v })));
  const t = today();
  const ad = weeks.map((ws, i) => {
    const to = addDays(ws, 6) > t ? t : addDays(ws, 6);
    const a = N.adherence(ws, to);
    return { label: wlabel(ws), v: a == null ? 0 : Math.round(a * 100), tip: a == null ? $t("{date} haftası · kayıt yok", { date: fd(ws) }) : $t("{date} haftası · %{p} plana uygun", { date: fd(ws), p: Math.round(a * 100) }), tone: i === n - 1 ? "accent" : "" };
  });
  const wa = weeks.map((ws, i) => {
    let c = 0;
    for (let k = 0; k < 7; k++) {
      const d = addDays(ws, k);
      if (d > t) break;
      const x = S.intake[d];
      if (x && (x.water || 0) >= N.waterTarget(d)) c++;
    }
    return { label: wlabel(ws), v: c, tip: $t("{date} haftası · {n} gün su hedefi", { date: fd(ws), n: c }), tone: i === n - 1 ? "water" : "water" };
  });
  const anyAd = ad.some((b) => b.v > 0);
  return section(
    $t("Süreklilik"),
    html`<div class="card">
      <div class="card-label">${$t("Haftalık antrenman · hedef {n}", { n: goalN })}</div>
      <div class="mt12">${barChart({ id: "c-wo", bars: wo, target: goalN, max: Math.max(goalN, 3), fmt: (v) => $t("{n} antrenman", { n: v }) })}</div>
    </div>
    <div class="card">
      <div class="card-label">${$t("Öğünlerin plana uygunluğu · haftalık %")}</div>
      <div class="mt12">${anyAd ? barChart({ id: "c-ad", bars: ad, max: 100, fmt: (v) => "%" + v }) : html`<p class="muted">${$t("Öğün işaretledikçe burada görünür.")}</p>`}</div>
    </div>
    <div class="card">
      <div class="card-label">${$t("Su hedefine ulaşılan gün · haftalık")}</div>
      <div class="mt12">${barChart({ id: "c-wa", bars: wa, max: 7, fmt: (v) => $t("{n} gün", { n: v }) })}</div>
    </div>
    <p class="note mt12">${$t("Haftanın başlangıç günü (Pazartesi) altta yazıyor. Seri tutulmaz; kaçan bir gün hiçbir şeyi sıfırlamaz.")}</p>`
  );
}

function sleepBlock() {
  if (!L.on("uyku")) return "";
  const t = today();
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const recs = days.map((d) => S.sleep[d]);
  if (!recs.some(Boolean))
    return section($t("Uyku"), html`<div class="card"><p class="muted">${$t("Sabahları yatış-kalkış saatini kaydedince son iki haftan burada görünür.")}</p></div>`);
  const bars = days.map((d, i) => {
    const r = recs[i];
    return {
      label: TR_DAY_S[pd(d).getDay()].slice(0, 1),
      v: r ? Math.round((r.min / 60) * 10) / 10 : 0,
      tone: r ? (L.bedOnTarget(r.bed) ? "sleep" : "soft") : "soft",
      tip: r ? `${fd(d)} · ${fhm(r.min)} · ${r.bed}→${r.wake}` : `${fd(d)} · ${$t("kayıt yok")}`,
    };
  });
  const avg = L.sleepAvg(addDays(t, -6), t);
  const onT = recs.filter((r) => r && L.bedOnTarget(r.bed)).length;
  return section(
    $t("Uyku"),
    html`<div class="card">
      <div class="spread">
        <div><div class="card-label">${$t("Son 7 gece ortalama")}</div><div class="metric lg mt8 num">${avg ? fhm(avg.min) : "–"}</div></div>
        <div class="muted num">${$t("{a}/{b} gece {time} öncesi yatış", { a: onT, b: recs.filter(Boolean).length, time: L.sleepTarget() })}</div>
      </div>
      <div class="mt16">${barChart({ id: "c-sl", bars, max: 9, target: 7, fmt: (v) => $t("{h} sa", { h: n1(v) }) })}</div>
      <p class="note mt8">${$t("Mor çubuklar hedef saatte ({time}) ya da öncesinde yatılan geceler. Kesik çizgi 7 saat.", { time: L.sleepTarget() })}</p>
    </div>`,
    { link: html`<button type="button" class="section-link" data-a="sleepSheet" data-date="${t}">${$t("Kaydet")}</button>` }
  );
}

function view() {
  if (!isLoaded("measurements", "workouts", "settings")) return html`<div class="screen">${head({ title: $t("İlerleme") })}<div class="card skel"></div></div>`;
  const G = L.goal();
  const days = G ? diffDays(today(), G.d) : 0;
  return html`<div class="screen progress">
    ${head({
      kicker: !G ? $t("Hedef belirlenmedi · Ayarlar'dan ekleyebilirsin") : days > 0 ? $t("Hedef: {kg} kg · {date} ({n} gün)", { kg: n1(G.w), date: fdLong(G.d), n: days }) : $t("Hedef: {kg} kg", { kg: n1(G.w) }),
      title: $t("İlerleme"),
      action: html`<button type="button" class="icon-btn" data-a="measureAdd" aria-label="${$t("Ölçüm ekle")}">${icon("plus", 22)}</button>`,
    })}
    ${weightHero()}
    ${composition()}
    ${strength()}
    ${consistency()}
    ${sleepBlock()}
  </div>`;
}
registerView("ilerleme", view);

/* ---------- sheets ---------- */

registerSheet("measure", {
  title: (sh) => (sh.form.existing ? $t("Ölçümü düzenle") : $t("Ölçüm ekle")),
  render(sh) {
    const F = sh.form;
    const inp = (label, k, ph) => html`<div class="field"><label>${label}</label><input class="input num" inputmode="decimal" placeholder="${ph || ""}" value="${F[k] ?? ""}" data-in="form" data-f="${k}" /></div>`;
    return html`<div class="field"><label>${$t("Tarih")}</label><input class="input" type="date" max="${today()}" value="${F.date}" data-in="form" data-f="date" /></div>
      <div class="grid2 mt12">${inp($t("Kilo (kg)"), "weight", $t("örn. 82,5"))}${inp($t("Yağ oranı (%)"), "fatPct")}</div>
      <div class="grid2 mt12">${inp($t("Yağ (kg)"), "fatKg")}${inp($t("Kas (kg)"), "muscleKg")}</div>
      <div class="grid2 mt12">${inp($t("Su (kg)"), "water")}${inp($t("Bel (cm)"), "waist")}</div>
      ${err(sh.err)}
      <p class="note mt12">${$t("Diyetisyen ölçümlerinde cihazın verdiği diğer değerler (metabolik yaş, bazal metabolizma) korunur.")}</p>
      <div class="sheet-actions"><button type="button" class="btn primary" data-a="measureSave">${$t("Kaydet")}</button></div>`;
  },
});

registerSheet("measureList", {
  title: () => $t("Tüm ölçümler"),
  render() {
    const ms = [...S.measurements].reverse();
    return html`<div class="list">
      ${ms.map(
        (m) => html`<button type="button" class="li" data-a="measureEdit" data-date="${m.date}">
          <span class="li-main"><span class="li-title num">${fdLong(m.date)} · ${n1(m.weight)} kg</span>
          <span class="li-sub num">${[m.fatPct != null ? $t("yağ %{v}", { v: n1(m.fatPct) }) : "", m.muscleKg != null ? $t("kas {v}", { v: n1(m.muscleKg) }) : "", m.waist != null ? $t("bel {v}", { v: n1(m.waist) }) : ""].filter(Boolean).join(" · ")}</span></span>
          <span class="li-end">${icon("chevR", 18)}</span>
        </button>`
      )}
    </div>`;
  },
});

registerActions({
  progMetric(el) {
    S.ui.progMetric = el.dataset.v;
    invalidate();
  },
  chartEx(el) {
    S.ui.chartEx = el.dataset.id;
    invalidate();
  },
  measureAdd() {
    openSheet("measure", { form: { date: today(), weight: "", fatPct: "", fatKg: "", muscleKg: "", water: "", waist: "" } });
  },
  measureList() {
    openSheet("measureList");
  },
  measureEdit(el) {
    const m = S.measurements.find((x) => x.date === el.dataset.date);
    if (!m) return;
    const f = (v) => (v == null ? "" : n1(v));
    openSheet("measure", {
      form: { existing: true, date: m.date, weight: f(m.weight), fatPct: f(m.fatPct), fatKg: f(m.fatKg), muscleKg: f(m.muscleKg), water: f(m.water), waist: f(m.waist) },
    });
  },
  measureSave() {
    const e = L.saveMeasurement(S.sheet.form);
    if (e) return patchSheet({ err: e });
    closeSheet();
    toast($t("Ölçüm kaydedildi"));
  },
});

void toMin;
