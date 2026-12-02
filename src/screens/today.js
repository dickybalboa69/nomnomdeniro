// Bugün: the day at a glance. The dial shows the shape of the day; the "Şimdi" card
// holds the one thing worth doing next; below are the day's meals, drinks and the
// rest of the day in short rows.

import { S, invalidate as invalidateNow, lsGet, lsSet } from "../core/state.js";
import { html, raw } from "../core/dom.js";
import { registerView, registerActions, registerInputs, go, haptic } from "../core/render.js";
import { isLoaded, saveSettings } from "../core/db.js";
import {
  today, toMin, fromMin, nowMin, nowHM, n1, n2, fhm, TR_DAY, fdLong, addDays, mondayOf, pd, TR_DAY_S, greeting, diffDays,
} from "../core/time.js";
import { icon } from "../ui/icons.js";
import { dial } from "../ui/dial.js";
import { head, section, li, badge } from "../ui/kit.js";
import { toast } from "../ui/toast.js";
import * as N from "../domain/nutrition.js";
import * as T from "../domain/training.js";
import * as L from "../domain/life.js";
import { calOn, calFlag, calName } from "../domain/calendar.js";
import { IS_ANDROID } from "../platform/target.js";
import { loadExamples } from "../domain/examples.js";

/* ---------- model ---------- */

function mealStates(t, nowM) {
  const ms = N.mealsFor(t),
    en = N.dayEntries(t),
    sh = N.shiftedTimes(t);
  const next = N.focusMeal(t, nowM);
  return ms.map((m) => {
    const e = en[m.id];
    const min = toMin(e && e.time && e.status !== "skipped" ? e.time : sh[m.id].shown);
    let state;
    if (e) state = N.mealOk(e) ? "ok" : e.status === "skipped" ? "skip" : "off";
    else if (next && next.id === m.id) state = "next";
    else state = min < nowM - 60 ? "late" : "due";
    return { id: m.id, min, state, meal: m, entry: e, shown: sh[m.id].shown, shifted: sh[m.id].shifted };
  });
}

function dialModel(t, nowM) {
  const m = { now: nowM, meals: mealStates(t, nowM) };
  const sl = S.sleep[t];
  if (sl && sl.bed && sl.wake) m.sleep = { from: toMin(sl.bed), to: toMin(sl.wake) };
  else if (L.on("uyku")) {
    const d = L.sleepDefaults(t);
    m.sleep = { planned: [toMin(L.sleepTarget()), toMin(d.wake)] };
  }
  const wo = S.cur && S.cur.date === t ? S.cur : S.workouts.find((w) => w.date === t && w.status === "done" && !w.manual);
  if (wo && wo.startedAt) {
    const st = new Date(wo.startedAt);
    const a = st.getHours() * 60 + st.getMinutes();
    let b = nowM;
    if (wo.finishedAt) {
      const fi = new Date(wo.finishedAt);
      b = fi.getHours() * 60 + fi.getMinutes();
      const dm = T.wMin(wo);
      if (dm) b = a + dm;
    }
    m.train = { from: a, to: Math.max(a + 5, b), live: wo === S.cur };
  } else if (T.trainingDueToday() && nowM < 8 * 60 + 30) m.train = { planned: [7 * 60, 8 * 60] };
  if (L.on("mesai")) {
    const r = S.work[t],
      ws = L.wset();
    if (r && r.in && !r.off) {
      const a = toMin(r.in);
      const b = r.out ? toMin(r.out) : Math.max(a + 1, nowM);
      m.work = { from: a, to: b, live: !r.out };
      if (!r.out) m.work.planned = [a, a + (r.target || ws.dayMin)];
    }
  }
  const x = N.intakeOf(t);
  m.water = (x.water || 0) / N.waterTarget(t);
  return m;
}

/** Ranked list of what to do now (port of 5.x cardNow, same rules). */
function nowItems(t, nowM) {
  const p = T.activeProgram(),
    g = pd(t).getDay(),
    items = [];
  if (S.cur) {
    const c = T.setCounts(S.cur);
    items.push({
      pri: 0,
      kind: "train",
      label: "Antrenman sürüyor",
      title: `${S.cur.day} günü · ${c.done}/${c.total} set`,
      btns: html`<a class="btn primary block" href="#antrenman">Devam et</a>`,
      short: "antrenman sürüyor",
    });
  }
  const r = S.work[t],
    ws = L.wset();
  if (L.on("mesai") && g >= 1 && g <= 5 && !r && !calFlag(t, "noWork") && nowM >= 420 && nowM < 840)
    items.push({
      pri: nowM < 630 ? 1 : 2,
      kind: "work",
      label: "Mesai",
      title: "İşe vardın mı?",
      sub: "Giriş saatini şimdi kaydet; çıkış saatini uygulama hesaplar.",
      btns: html`<div class="btns"><button class="btn primary" data-a="workIn">Giriş yap</button><button class="btn" data-a="workEdit" data-date="${t}">Saati gir</button></div>`,
      short: "mesai girişi",
    });
  if (L.on("mesai") && r && r.in && !r.out && !r.off) {
    const ex = toMin(r.in) + (r.target || ws.dayMin);
    if (nowM >= ex)
      items.push({
        pri: 1,
        kind: "work",
        label: "Mesai",
        title: "Çıkış saatin geldi",
        sub: `Giriş ${r.in} · en erken çıkış ${fromMin(ex)}`,
        btns: html`<button class="btn primary block" data-a="workOut">Çıkış yap</button>`,
        short: "mesai çıkışı",
      });
  }
  if (N.activePlan(t)) {
    const m = N.focusMeal(t, nowM);
    if (m) {
      const st = N.shiftedTimes(t)[m.id],
        dt = toMin(st.shown) - nowM;
      const when = dt > 0 ? fhm(dt) + " sonra" : dt > -60 ? "Şimdi" : "Saati geçti; yediysen işaretle";
      const late = N.overdueMeals(t, nowM).filter((x) => x.id !== m.id);
      items.push({
        pri: dt <= 45 ? 1 : 5,
        kind: "meal",
        label: when,
        title: `${N.mealName(m)} · ${st.shown}`,
        sub:
          m.options.map((o) => o.label).join(" / ") +
          (late.length ? ` · ${late.map((x) => N.mealName(x)).join(", ")} işaretlenmedi` : ""),
        btns: html`<div class="btns">
          <button class="btn primary" data-a="mealQuick" data-date="${t}" data-id="${m.id}" data-s="ate">Plana uygun</button>
          <button class="btn" data-a="mealOpen" data-date="${t}" data-id="${m.id}">Diğer</button>
        </div>`,
        short: st.shown + " " + N.mealName(m),
      });
    }
  }
  {
    const x = N.intakeOf(t),
      w = x.water || 0,
      tg = N.waterTarget(t),
      due = N.waterDue(t, nowM);
    if (w < tg && due - w >= 0.5)
      items.push({
        pri: 2,
        kind: "water",
        label: "Su",
        title: `${n2(w)} / ${n1(tg)} L`,
        sub: `Bu saate kadar yaklaşık ${n2(due)} L hedefleniyor.`,
        btns: html`<div class="btns">
          <button class="btn primary" data-a="water" data-v="0.5">+0,5 L</button>
          <button class="btn" data-a="water" data-v="0.25">+0,25 L</button>
        </div>`,
        short: `su ${n2(w)}/${n1(tg)} L`,
      });
  }
  if (p && !S.cur) {
    const done = S.workouts.some((w) => w.date === t && w.status === "done");
    if (!done && !calFlag(t, "noTrain") && nowM < 1290) {
      const ok = T.isFlex(p) ? T.weekDone(t) < T.perWeek(p) : T.trainDays(p).includes(g);
      if (ok)
        items.push({
          pri: T.isFlex(p) ? 4 : 3,
          kind: "train",
          label: "Antrenman",
          title: `${T.nextDay()} günü`,
          sub: T.isFlex(p) ? `Bu hafta ${T.weekDone(t)}/${T.perWeek(p)}. Bugün gidersen sıradaki bu.` : "Bugün antrenman günü.",
          btns: html`<a class="btn primary block" href="#antrenman">Antrenmana git</a>`,
          short: "antrenman " + T.nextDay(),
        });
    }
  }
  return items.sort((a, b) => a.pri - b.pri);
}

/* ---------- pieces ---------- */

function dialCenter(t, nowM, ms) {
  if (S.cur) {
    const c = T.setCounts(S.cur);
    return html`<span class="dc-label">Antrenman</span><span class="dc-big num">${c.done}/${c.total}</span><span class="dc-sub">set tamamlandı</span>`;
  }
  const next = ms.find((x) => x.state === "next");
  if (next) {
    const dt = next.min - nowM;
    const when = dt > 0 ? fhm(dt) + " sonra" : dt > -60 ? "şimdi" : "saati geçti";
    return html`<span class="dc-label">${N.mealName(next.meal)}</span><span class="dc-big num">${next.shown}</span><span class="dc-sub">${when}</span>`;
  }
  const x = N.intakeOf(t);
  return html`<span class="dc-label">Su</span><span class="dc-big num"><span data-tick="${x.water || 0}" data-fmt="n2">${n2(x.water || 0)}</span><small> L</small></span><span class="dc-sub">hedef ${n1(N.waterTarget(t))} L</span>`;
}

function legend(t, m) {
  const out = [];
  const sl = S.sleep[t];
  if (sl && sl.min) out.push(html`<span><i class="dot sleep"></i>Uyku ${fhm(sl.min)}</span>`);
  if (m.train && m.train.from != null) out.push(html`<span><i class="dot ink"></i>Antrenman</span>`);
  if (m.work && m.work.from != null) out.push(html`<span><i class="dot work"></i>Mesai ${fromMin(m.work.from)}${S.work[t].out ? "–" + S.work[t].out : "→"}</span>`);
  const pr = N.mealProgress(t);
  if (pr.total) out.push(html`<span><i class="dot accent"></i>Öğün ${pr.marked}/${pr.total}</span>`);
  out.push(html`<span><i class="dot water"></i>Su ${n2(N.intakeOf(t).water || 0)} L</span>`);
  return html`<div class="legend dial-legend">${out}</div>`;
}

function nowCard(items, t) {
  const P = items[0],
    rest = items.slice(1, 4);
  if (!P) {
    const pr = N.mealProgress(t);
    return html`<div class="card now-card is-calm" data-key="now">
      <div class="card-label">Şimdi</div>
      <div class="card-title">Bekleyen bir şey yok</div>
      <div class="card-sub">${pr.total ? `Öğünler ${pr.marked}/${pr.total} işaretli · ` : ""}su ${n2(N.intakeOf(t).water || 0)} L</div>
    </div>`;
  }
  return html`<div class="card now-card" data-key="now" data-kind="${P.kind}">
    <div class="card-label">${P.label}</div>
    <div class="now-title">${P.title}</div>
    ${P.sub ? html`<div class="card-sub">${P.sub}</div>` : ""}
    <div class="mt16">${P.btns}</div>
    ${rest.length ? html`<div class="now-next">Sonra: ${rest.map((x) => x.short).join(" · ")}</div>` : ""}
  </div>`;
}

const STATE_TXT = { ok: "", off: "Plan dışı", skip: "Atlandı", next: "", due: "", late: "İşaretlenmedi" };

function mealsBlock(t, ms, nowM) {
  if (!ms.length)
    return section(
      "Öğünler",
      html`<div class="card"><p class="muted">Aktif bir beslenme planı yok. Diyetisyeninin listesini Beslenme'den öğün öğün girebilirsin.</p>
        <button type="button" class="btn sm mt12" data-a="planEdit">${icon("plus", 16)}Plan oluştur</button></div>`
    );
  const rows = ms.map((x) => {
    const e = x.entry;
    const status = e ? N.STATUS[e.status].label : STATE_TXT[x.state];
    const canQuick = !e && x.min <= nowM + 90;
    return html`<div class="meal-row is-${x.state}" data-key="mr-${x.id}">
      <button type="button" class="meal-row-main" data-a="mealOpen" data-date="${t}" data-id="${x.id}">
        <span class="meal-time num">${e && e.time && e.status !== "skipped" ? e.time : x.shown}</span>
        <span class="meal-mark" aria-hidden="true">${x.state === "ok" ? icon("check", 14) : ""}</span>
        <span class="meal-name">${N.mealName(x.meal)}</span>
        ${status ? html`<span class="meal-status">${status}</span>` : ""}
      </button>
      ${canQuick
        ? html`<button type="button" class="icon-btn filled meal-quick" data-a="mealQuick" data-date="${t}" data-id="${x.id}" data-s="ate" aria-label="${N.mealName(x.meal)}: plana uygun">${icon("check", 20)}</button>`
        : ""}
    </div>`;
  });
  const pr = N.mealProgress(t);
  return section(
    "Öğünler",
    html`<div class="card meals-card">${rows}</div>`,
    { link: html`<a class="section-link" href="#beslenme">${pr.marked}/${pr.total} · Tümü</a>` }
  );
}

function drinksBlock(t) {
  const x = N.intakeOf(t),
    w = x.water || 0,
    tg = N.waterTarget(t);
  const pct = Math.min(1, w / tg);
  const std = N.DRINKS.map(([k, l]) => ({ k, l, n: x[k] || 0 }));
  const cus = N.customDrinks().map((n) => ({ o: n, l: n, n: (x.other || {})[n] || 0 }));
  return section(
    "İçecekler",
    html`<div class="card water-card">
      <div class="spread">
        <button type="button" class="water-num" data-a="drinkSheet" aria-label="Su miktarını düzelt">
          <span class="metric lg num" data-tick="${w}" data-fmt="n2">${n2(w)}</span><span class="water-of">/ ${n1(tg)} L</span>
        </button>
        <div class="row">
          <button type="button" class="btn sm" data-a="water" data-v="0.25">+0,25</button>
          <button type="button" class="btn sm primary" data-a="water" data-v="0.5">+0,5 L</button>
        </div>
      </div>
      <div class="bar water mt12"><i style="transform:scaleX(${Math.round(pct * 1000) / 1000})"></i></div>
      <div class="chips scroll mt16">
        ${std.map(
          (d) => html`<button type="button" class="chip" data-a="drink" data-k="${d.k}" data-key="dk-${d.k}">${d.l}${d.n ? html`<span class="count">${d.n}</span>` : ""}</button>`
        )}
        ${cus.map(
          (d) => html`<button type="button" class="chip" data-a="drink" data-o="${d.o}" data-key="do-${d.o}">${d.l}${d.n ? html`<span class="count">${d.n}</span>` : ""}</button>`
        )}
        <button type="button" class="chip" data-a="drinkSheet">${icon("plus", 16)}Diğer</button>
      </div>
      ${x.lastCoffee ? html`<p class="note mt12">Son kahve ${x.lastCoffee}</p>` : ""}
    </div>`
  );
}

function dayRows(t, nowM) {
  const rows = [];
  // calendar
  calOn(t).forEach((e) =>
    rows.push(
      li({
        key: "cal-" + e.id,
        href: "#takvim",
        icon: icon("cal", 20),
        title: e.title,
        sub: [e.time, e.away ? "şehir dışı" : "", e.noWork ? "mesai yok" : "", e.noTrain ? "antrenman yok" : ""].filter(Boolean).join(" · ") || "Bugün",
        end: icon("chevR", 18),
      })
    )
  );
  // training
  const p = T.activeProgram();
  if (p) {
    const done = S.workouts.find((w) => w.date === t && w.status === "done");
    if (done)
      rows.push(
        li({
          key: "tr",
          href: "#antrenman",
          icon: icon("train", 20),
          title: `Antrenman ${done.day} tamam`,
          sub: [T.loggedSets(done) + " set", T.wMin(done) ? T.wMin(done) + " dk" : "", done.treadmill ? "bant " + done.treadmill.min + " dk" : ""].filter(Boolean).join(" · "),
          end: badge("Bitti", "good"),
        })
      );
    else if (!S.cur) {
      const due = T.trainingDueToday();
      const up = T.upcoming(p, 1)[0];
      rows.push(
        li({
          key: "tr",
          href: "#antrenman",
          icon: icon("train", 20),
          title: due ? `Bugün antrenman: ${T.nextDay()} günü` : "Sıradaki antrenman",
          sub: due
            ? T.isFlex(p)
              ? `Bu hafta ${T.weekDone(t)}/${T.perWeek(p)}`
              : "Programdaki gün"
            : calFlag(t, "noTrain")
              ? "Bugün antrenman yok · " + calName(t, "noTrain")
              : up
                ? `${TR_DAY[pd(up.date).getDay()]} · ${up.day} günü`
                : T.isFlex(p)
                  ? `Bu hafta ${T.weekDone(t)}/${T.perWeek(p)} · ${T.nextDay()} günü sırada`
                  : `${T.nextDay()} günü sırada`,
          end: icon("chevR", 18),
        })
      );
    }
  }
  // sleep
  if (L.on("uyku")) {
    const sl = S.sleep[t];
    rows.push(
      li({
        key: "sl",
        a: "sleepSheet",
        data: { date: t },
        icon: icon("moon", 20),
        title: sl ? `Uyku ${fhm(sl.min)}` : "Dün gece nasıl uyudun?",
        sub: sl ? `${sl.bed} → ${sl.wake}${sl.feel ? " · " + L.FEEL[sl.feel] : ""}` : "Yatış ve kalkış saatini kaydet",
        end: sl ? icon("chevR", 18) : html`<span class="btn sm">Kaydet</span>`,
      })
    );
  }
  // work
  if (L.on("mesai")) {
    const r = S.work[t],
      ws = L.wset(),
      g = pd(t).getDay();
    if (r || (g >= 1 && g <= 5)) {
      let title, sub, end;
      if (!r && calFlag(t, "noWork")) {
        title = "Bugün izinli";
        sub = calName(t, "noWork");
        end = icon("chevR", 18);
      } else if (!r) {
        title = "Mesai";
        sub = ws.clsDays.includes(g) ? `Ders günü · hedef çıkış ${ws.clsOut}` : "Henüz giriş yok";
        end = html`<span class="btn sm" data-a="workIn">Giriş</span>`;
      } else if (r.off) {
        title = "İzinli / tatil";
        sub = "Mesai sayılmıyor";
        end = icon("chevR", 18);
      } else if (!r.out) {
        const el = Math.max(0, nowM - toMin(r.in)),
          need = toMin(r.in) + (r.target || ws.dayMin);
        title = `Mesai · ${fhm(el)}`;
        sub = `Giriş ${r.in} · en erken çıkış ${fromMin(need)}`;
        end = html`<span class="btn sm" data-a="workOut">Çıkış</span>`;
      } else {
        const f = L.wDiffFull(r);
        title = `Mesai ${r.in}–${r.out}`;
        sub = `${fhm(L.wWorked(r))} · ${L.fbal(f)}`;
        end = icon("chevR", 18);
      }
      rows.push(li({ key: "wk", href: "#is", icon: icon("work", 20), title, sub, end }));
    }
  }
  // tasks
  if (L.on("gorevler")) {
    const open = L.tasksToday(),
      done = L.tasksDoneToday();
    if (open.length || done.length)
      rows.push(
        li({
          key: "tk",
          href: "#is",
          icon: icon("task", 20),
          title: open.length ? `${open.length} iş bekliyor` : "Bugünün işleri bitti",
          sub: open.length ? open.slice(0, 2).map((x) => x.title).join(" · ") : `${done.length} iş tamamlandı`,
          end: icon("chevR", 18),
        })
      );
  }
  // social today
  if (L.on("sosyal")) {
    S.meets
      .filter((m) => m.date === t && m.status === "plan")
      .forEach((m) =>
        rows.push(
          li({
            key: "mt-" + m.id,
            href: "#sosyal",
            icon: icon("people", 20),
            title: m.title || "Buluşma",
            sub: [m.time, L.meetWho(m), m.place].filter(Boolean).join(" · "),
            end: icon("chevR", 18),
          })
        )
      );
  }
  if (!rows.length) return "";
  return section("Günün geri kalanı", html`<div class="card"><div class="list">${rows}</div></div>`);
}

function weekBlock(t) {
  const mon = mondayOf(t);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const cols = days.map((d) => {
    const fut = d > t;
    const en = N.dayEntries(d);
    const ms = N.mealsFor(d);
    const okN = ms.filter((m) => N.mealOk(en[m.id])).length;
    const meal = !fut && ms.length && okN / ms.length >= 0.6;
    const x = S.intake[d];
    const water = !fut && x && (x.water || 0) >= N.waterTarget(d);
    const wo = S.workouts.some((w) => w.date === d && w.status === "done");
    return html`<div class="wd ${d === t ? "is-today" : ""} ${fut ? "is-future" : ""}" data-key="wd-${d}">
      <span class="wd-name">${TR_DAY_S[pd(d).getDay()]}</span>
      <span class="wd-dots">
        <i class="wdot ${meal ? "on accent" : ""}"></i>
        <i class="wdot ${water ? "on water" : ""}"></i>
        <i class="wdot ${wo ? "on ink" : ""}"></i>
      </span>
    </div>`;
  });
  const ws = N.weekNutrition(t);
  const wo = T.weekDone(t);
  const p = T.activeProgram();
  return section(
    "Bu hafta",
    html`<div class="card">
      <div class="week">${cols}</div>
      <div class="legend mt12">
        <span><i class="dot accent"></i>Öğünlerin çoğu planda</span>
        <span><i class="dot water"></i>Su hedefi</span>
        <span><i class="dot ink"></i>Antrenman</span>
      </div>
      <p class="note mt12">${ws.meal}/${ws.n} gün öğün kaydı · ${ws.water} gün su hedefi · ${wo}${p ? "/" + T.perWeek(p) : ""} antrenman. Seri yok, sıfırlanan bir şey yok: her gün yeni bir gün.</p>
    </div>`
  );
}

/** Android: invite to turn on reminders (at most once a week after "Şimdi değil"). */
function notifInvite() {
  const n = IS_ANDROID && window.__nnd && window.__nnd.notify;
  if (!n) return "";
  const st = n.notifState();
  if (st !== "prompt" && st !== "prompt-with-rationale") return "";
  const later = lsGet("nnd-notif-later", "");
  if (later && diffDays(later, today()) < 7) return "";
  return html`<div class="card mt24" data-key="notif-invite">
    <div class="card-label">Bildirimler</div>
    <p class="mt8">Öğünden 30 dakika önce ve su gerisinde kalınca telefonuna haber vereyim mi? İnternet gerekmez.</p>
    <div class="btns mt16">
      <button type="button" class="btn primary" data-a="phoneNotif">İzin ver</button>
      <button type="button" class="btn ghost" data-a="notifLater">Şimdi değil</button>
    </div>
  </div>`;
}

function lapseBlock() {
  const x = L.lapse();
  if (!x) return "";
  return html`<div class="card mt24" data-key="lapse">
    <div class="card-label">${L.modName(x.k)}</div>
    <p class="mt8">Son kayıt ${x.gap} gün önce. Kullanmıyorsan bu alanı gizleyebilirsin; Ayarlar'dan açınca kayıtların olduğu gibi geri gelir.</p>
    <div class="btns mt16">
      <button class="btn" data-a="lapseHide" data-k="${x.k}">Gizle</button>
      <button class="btn ghost" data-a="lapseKeep" data-k="${x.k}">Kalsın</button>
    </div>
  </div>`;
}

function skeleton() {
  return html`<div class="screen today is-loading">
    ${head({ kicker: TR_DAY[pd(today()).getDay()] + ", " + fdLong(today()), title: greeting() })}
    <div class="dial-wrap">${dial({ now: nowMin(), meals: [], water: 0 })}<div class="dial-center"><span class="dc-label">Yükleniyor</span></div></div>
    <div class="card skel mt24"></div>
    <div class="card skel mt12"></div>
  </div>`;
}

/** First run: nothing recorded yet and the welcome was never finished. */
function isFresh() {
  if (S.settings.onboarded || S.ui.welcomeSkip) return false;
  if (!isLoaded("programs", "measurements")) return false;
  return !S.plans.length && !S.programs.length && !S.workouts.length && !S.measurements.length && !Object.keys(S.meals).length;
}

function welcome() {
  const F = S.ui.forms.welcome || (S.ui.forms.welcome = { name: "" });
  return html`<div class="screen today">
    ${head({ kicker: "Nomnomdeniro", title: "Hoş geldin" })}
    <div class="card welcome-card">
      <p>Beslenme planını, antrenmanını, kilonu, suyunu ve uykunu tek yerde takip et. ${IS_ANDROID ? "Uygulama internetsiz çalışır; kayıtların yalnızca bu telefonda durur." : "Kayıtların claude.ai'daki kendi veritabanında durur."}</p>
      <div class="field mt16"><label>Adın (isteğe bağlı)</label><input class="input" maxlength="30" autocomplete="given-name" placeholder="Selamlarken kullanılır" value="${F.name}" data-in="welcomeName" /></div>
      <button type="button" class="btn primary block mt16" data-a="welcomeExample">Örnek verilerle başla</button>
      <p class="note mt8">Örnek bir beslenme planı ve başlangıç seviyesinde bir A/B programı eklenir. İkisi de yalnızca denemek içindir; kendi planınla değiştir.</p>
      <button type="button" class="btn block mt16" data-a="welcomeSkip">Boş başla</button>
      <div class="card-label mt24">Kayıtların var mı?</div>
      <div class="btns mt8">
        <label class="btn ghost file-btn">${icon("download", 18)}Yedek dosyası seç<input type="file" accept=".json,application/json,text/plain" data-ch="importFile" /></label>
        <button type="button" class="btn ghost" data-a="importPaste">Kod yapıştır</button>
      </div>
    </div>
  </div>`;
}

function finishWelcome() {
  const name = String((S.ui.forms.welcome || {}).name || "").trim().slice(0, 30);
  S.ui.welcomeSkip = true;
  saveSettings({ onboarded: true, profile: Object.assign({}, S.settings.profile || {}, name ? { name } : {}) });
}

function noDb() {
  return html`<div class="screen">
    ${head({ title: "Nomnomdeniro" })}
    <div class="card"><p>Kayıtlara ulaşılamadı. Bu sayfa claude.ai içinde, kendi hesabınla açıldığında verilerini gösterir.</p></div>
  </div>`;
}

/* ---------- view ---------- */

function view() {
  if (S.dbState === "none") return noDb();
  if (!isLoaded("plans", "meals", "intake", "settings", "workouts")) return skeleton();
  if (isFresh()) return welcome();
  const t = today(),
    nowM = nowMin();
  const m = dialModel(t, nowM);
  const items = nowItems(t, nowM);
  const name = L.userName();
  return html`<div class="screen today">
    ${head({
      kicker: TR_DAY[pd(t).getDay()] + ", " + fdLong(t),
      title: greeting() + (name ? ", " + name : ""),
      action: html`<a class="icon-btn" href="#ayarlar" aria-label="Ayarlar">${icon("settings", 22)}</a>`,
    })}
    <div class="dial-wrap" data-key="dial">
      ${dial(m)}
      <div class="dial-center">${dialCenter(t, nowM, m.meals)}</div>
    </div>
    ${legend(t, m)}
    <div class="mt24">${nowCard(items, t)}</div>
    ${mealsBlock(t, m.meals, nowM)}
    ${drinksBlock(t)}
    ${dayRows(t, nowM)}
    ${weekBlock(t)}
    ${notifInvite()}
    ${lapseBlock()}
  </div>`;
}

registerView("bugun", view);

registerActions({
  water(el) {
    const v = +el.dataset.v;
    const t = today();
    const prev = N.addWater(t, v);
    haptic(10);
    const x = N.intakeOf(t);
    toast(`Su ${n2(x.water)} L`, { undo: () => N.setWater(t, prev) });
  },
  drink(el) {
    const t = today();
    if (el.dataset.k) {
      N.addDrink(t, el.dataset.k, 1);
      const n = N.intakeOf(t)[el.dataset.k];
      toast(`${N.drinkLabel(el.dataset.k)} · bugün ${n}`, { undo: () => N.addDrink(t, el.dataset.k, -1) });
    } else if (el.dataset.o) {
      N.addOther(t, el.dataset.o, 1);
      const n = (N.intakeOf(t).other || {})[el.dataset.o];
      toast(`${el.dataset.o} · bugün ${n}`, { undo: () => N.addOther(t, el.dataset.o, -1) });
    }
    haptic(8);
  },
  lapseHide(el) {
    L.setMod(el.dataset.k, false);
    toast(L.modName(el.dataset.k) + " gizlendi. Ayarlar'dan yeniden açabilirsin.", { undo: () => L.setMod(el.dataset.k, true) });
  },
  lapseKeep(el) {
    L.lapseKeep(el.dataset.k);
  },
  notifLater() {
    lsSet("nnd-notif-later", today());
    invalidateNow();
  },
  welcomeSkip() {
    finishWelcome();
  },
  welcomeExample() {
    loadExamples();
    finishWelcome();
    toast("Örnek plan ve program eklendi. Beslenme ve Antrenman'dan düzenleyebilirsin.");
  },
});

export { mealStates, nowItems };
void raw;
void diffDays;
void nowHM;
void go;

registerInputs({
  welcomeName(el) {
    (S.ui.forms.welcome || (S.ui.forms.welcome = {})).name = el.value;
  },
});
