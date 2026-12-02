// İş (mesai + görevler), Takvim, Sosyal, and the sleep / work sheets used across screens.

import { S, invalidate } from "../core/state.js";
import { html, raw } from "../core/dom.js";
import { registerView, registerActions, registerInputs, haptic } from "../core/render.js";
import { isLoaded } from "../core/db.js";
import { today, addDays, pd, TR_DAY_S, TR_DAY, fd, fdDay, fdLong, relDay, n1, toMin, fromMin, nowMin, fhm, fdays, diffDays, mondayOf, RE_TIME } from "../core/time.js";
import { icon } from "../ui/icons.js";
import { head, section, seg, badge, empty, err, li, switchBtn } from "../ui/kit.js";
import { toast } from "../ui/toast.js";
import { openSheet, closeSheet, registerSheet, patchSheet } from "../ui/sheet.js";
import * as L from "../domain/life.js";
import * as C from "../domain/calendar.js";

const BACK = { href: "#daha", label: "Daha" };

/* ================= İş ================= */

function workToday() {
  const t = today(),
    r = S.work[t],
    ws = L.wset(),
    g = pd(t).getDay();
  const cls = r ? !!r.cls : ws.clsDays.includes(g);
  let body;
  if (!r && C.calFlag(t, "noWork"))
    body = html`<div class="card-title">Bugün izinli</div><p class="card-sub">Takvim: ${C.calName(t, "noWork")}</p>
      <button type="button" class="btn sm mt12" data-a="workIn">Yine de giriş yap</button>`;
  else if (!r)
    body = html`<div class="card-title">Henüz giriş yok</div>
      ${cls ? html`<p class="card-sub">Bugün ders günü · hedef çıkış ${ws.clsOut}</p>` : ""}
      <div class="btns mt16"><button type="button" class="btn primary" data-a="workIn">Giriş yaptım</button><button type="button" class="btn" data-a="workEdit" data-date="${t}">Saati gir</button></div>`;
  else if (r.off)
    body = html`<div class="card-title">İzinli / tatil</div><button type="button" class="btn sm mt12" data-a="workEdit" data-date="${t}">Düzelt</button>`;
  else if (!r.out) {
    const el = Math.max(0, nowMin() - toMin(r.in)),
      tg = r.target || ws.dayMin,
      need = toMin(r.in) + tg;
    const pct = Math.min(1, el / tg);
    body = html`<div class="spread"><div class="metric lg num">${fhm(el)}</div>${badge("Giriş " + r.in, "")}</div>
      <div class="bar mt12"><i style="transform:scaleX(${Math.round(pct * 1000) / 1000})"></i></div>
      <p class="card-sub mt12 num">${n1(tg / 60)} saat için en erken çıkış <b>${fromMin(need)}</b>${r.cls ? ` · ders günü hedefi ${r.clsOut || ws.clsOut}` : ""}</p>
      <div class="btns mt16"><button type="button" class="btn primary" data-a="workOut">Çıkış yaptım</button><button type="button" class="btn" data-a="workEdit" data-date="${t}">Düzelt</button></div>`;
  } else {
    const f = L.wDiffFull(r),
      a = L.wDiffAgreed(r);
    body = html`<div class="metric lg num">${r.in} – ${r.out}</div>
      <p class="card-sub num">${fhm(L.wWorked(r))} çalışıldı</p>
      <div class="chips mt12">${badge(n1((r.target || 540) / 60) + " saate göre " + L.fbal(f), f <= 0 ? "good" : "warn")}${r.cls ? badge("ders günü hedefine göre " + L.fbal(a), a <= 0 ? "good" : "warn") : ""}</div>
      <button type="button" class="btn sm mt12" data-a="workEdit" data-date="${t}">Düzelt</button>`;
  }
  return html`<div class="card" data-key="work-today">
    <div class="spread"><div class="card-label">Bugün${cls ? " · ders günü" : ""}</div><button type="button" class="section-link" data-a="workSettings">Kurallar</button></div>
    <div class="mt8">${body}</div>
  </div>`;
}

function workBalance() {
  const t = today(),
    ws = L.wset();
  const m = L.wSum(t.slice(0, 8) + "01", t),
    w = L.wSum(mondayOf(t), t),
    all = L.wSum("0000-00-00", t);
  if (!all.n) return section("Eksik / fazla", html`<div class="card"><p class="muted">İlk giriş ve çıkış kaydından sonra birikmiş süre burada görünür.</p></div>`);
  const hh = n1(ws.dayMin / 60);
  const tile = (lab, v, sub) => html`<div class="tile"><span class="tile-label">${lab}</span><span class="metric md">${L.fbal(v)}</span><span class="tile-sub">${sub}</span></div>`;
  return section(
    "Eksik / fazla",
    html`<div class="card">
      <div class="card-label">${hh} saat hesabıyla</div>
      <div class="tiles mt8">${tile("Bu ay", m.full, m.n + " gün")}${tile("Bu hafta", w.full, w.n + " gün")}</div>
      ${ws.clsDays.length || m.agreed !== m.full
        ? html`<div class="card-label mt16">Ders günü anlaşmasıyla</div>
            <div class="tiles mt8">${tile("Bu ay", m.agreed, "ders günlerinde hedef çıkışa göre")}${tile("Bu hafta", w.agreed, "")}</div>
            <p class="note mt12">İlk satır çalıştığın her gün için ${hh} saat sayar. İkinci satır, ders günlerinde hedef çıkışa (${ws.clsOut}) kadar kaldıysan o günü tam sayar. Çıkışı girilmemiş günler hesaba katılmaz. Resmi kayıt işyerinin kendi sistemi; bu senin takibin.</p>`
        : html`<p class="note mt12">Çalıştığın her gün için ${hh} saat sayılır; çıkışı girilmemiş günler hesaba katılmaz. Okuyorsan Kurallar'dan ders günlerini ekleyebilirsin.</p>`}
    </div>`
  );
}

function workDays() {
  const t = today(),
    first = Object.keys(S.work).sort()[0];
  const rows = [];
  for (let i = 1; i < 15; i++) {
    const d = addDays(t, -i),
      r = S.work[d],
      g = pd(d).getDay(),
      wk = g >= 1 && g <= 5;
    if (!r && (!wk || !first || d < first)) continue;
    let sub, end;
    if (!r && C.calFlag(d, "noWork")) {
      sub = "izinli · " + C.calName(d, "noWork");
      end = "";
    } else if (!r) {
      sub = "kayıt yok";
      end = badge("ekle");
    } else if (r.off) {
      sub = "izinli / tatil";
      end = "";
    } else if (!r.out) {
      sub = `${r.in} → çıkış girilmedi`;
      end = badge("eksik", "warn");
    } else {
      const f = L.wDiffFull(r);
      sub = `${r.in}–${r.out} · ${fhm(L.wWorked(r))}${r.cls ? " · ders" : ""}`;
      end = html`<span class="num ${f <= 0 ? "pos" : "neg"}">${f > 0 ? "−" : f < 0 ? "+" : ""}${f ? fhm(f) : "tam"}</span>`;
    }
    rows.push(li({ key: "wd-" + d, a: "workEdit", data: { date: d }, title: fdDay(d), sub, end }));
  }
  return section(
    "Son 14 gün",
    html`<div class="card"><div class="list">${rows.length ? rows : empty("Henüz kayıt yok.")}</div></div>`,
    { link: html`<button type="button" class="section-link" data-a="workEdit">Başka gün ekle</button>` }
  );
}

function taskRow(x, mode) {
  const done = x.status === "done";
  return html`<div class="li task-li ${done ? "is-done" : ""}" data-key="tk-${x.id}">
    <button type="button" class="check ${done ? "is-on" : ""}" data-a="taskToggle" data-id="${x.id}" aria-label="${done ? "Geri al" : "Bitti"}" aria-pressed="${done}">${icon("check", 16)}</button>
    <span class="li-main"><span class="li-title">${x.title}</span>${mode !== "proj" && x.projectId ? html`<span class="li-sub">${L.projName(x.projectId)}</span>` : ""}</span>
    <span class="li-end">
      ${!done && mode === "today" ? html`<button type="button" class="icon-btn" data-a="taskLater" data-id="${x.id}" aria-label="Sonraki iş gününe al">${icon("later", 18)}</button>` : ""}
      ${!done && mode === "proj" ? html`<button type="button" class="icon-btn" data-a="taskToday" data-id="${x.id}" aria-label="Bugüne al">${icon("today", 18)}</button>` : ""}
      <button type="button" class="icon-btn" data-a="taskDel" data-id="${x.id}" aria-label="Sil">${icon("trash", 18)}</button>
    </span>
  </div>`;
}

function addRow(key, ph, scope, pid) {
  return html`<div class="inline-add mt12">
    <input class="input" placeholder="${ph}" maxlength="140" data-in="draft" data-k="${key}" value="${(S.ui.forms.draft || {})[key] || ""}" data-enter="taskAdd" data-scope="${scope}" data-pid="${pid || ""}" />
    <button type="button" class="btn" data-a="taskAdd" data-scope="${scope}" data-pid="${pid || ""}" aria-label="Ekle">${icon("plus", 20)}</button>
  </div>`;
}

function tasksBlock() {
  if (!L.on("gorevler")) return "";
  const todayL = L.tasksToday(),
    doneL = L.tasksDoneToday();
  const projs = L.wProjects();
  const learn = L.learnList();
  const openP = S.ui.openProj;
  return html`${section(
      "Bugünün işleri",
      html`<div class="card">
        <div class="list">${todayL.length || doneL.length ? [...todayL.map((x) => taskRow(x, "today")), ...doneL.map((x) => taskRow(x, "today"))] : html`<p class="muted">Bugün için iş seçilmedi. Projelerden ekle ya da yaz.</p>`}</div>
        ${addRow("today", "Bugün ne yapacaksın?", "today")}
      </div>`
    )}
    ${section(
      "Projeler",
      html`<div class="stack">
        ${[{ id: "", name: "Ufak işler" }, ...projs].map((p) => {
          const open = L.openTasks(p.id);
          const k = p.id || "_ufak";
          const isOpen = openP === k;
          return html`<div class="card" data-key="pj-${k}">
            <button type="button" class="spread proj-head" data-a="projToggle" data-k="${k}" aria-expanded="${isOpen}">
              <span class="card-title">${p.name}</span><span class="row muted num">${open.length} açık ${icon("chevD", 18)}</span>
            </button>
            ${isOpen
              ? html`<div class="list mt8">${open.length ? open.map((x) => taskRow(x, "proj")) : html`<p class="muted">Açık iş yok.</p>`}</div>
                  ${addRow("p_" + k, "İş ekle", "proj", p.id)}
                  ${p.id ? html`<div class="row mt12"><button type="button" class="btn sm ghost" data-a="projRename" data-id="${p.id}">Adını değiştir</button><button type="button" class="btn sm ghost" data-a="projArchive" data-id="${p.id}">Arşivle</button></div>` : ""}`
              : ""}
          </div>`;
        })}
        <div class="inline-add">
          <input class="input" placeholder="Yeni proje" maxlength="40" data-in="draft" data-k="proj" value="${(S.ui.forms.draft || {}).proj || ""}" data-enter="projAdd" />
          <button type="button" class="btn" data-a="projAdd">Ekle</button>
        </div>
      </div>`
    )}
    ${section(
      "Öğrenilecekler",
      html`<div class="card">
        <div class="list">${learn.length ? learn.map((x) => taskRow(x, "learn")) : html`<p class="muted">Merak ettiğin konuları buraya not et.</p>`}</div>
        ${addRow("learn", "Öğrenmek istediğin bir şey", "learn")}
      </div>`
    )}`;
}

function workView() {
  if (!isLoaded("work", "wtasks", "settings")) return html`<div class="screen">${head({ back: BACK, title: "İş" })}<div class="card skel"></div></div>`;
  return html`<div class="screen work">
    ${head({ back: BACK, title: "İş" })}
    ${L.on("mesai") ? html`${workToday()}${workBalance()}${workDays()}` : ""}
    ${tasksBlock()}
    ${!L.on("mesai") && !L.on("gorevler") ? html`<div class="card"><p class="muted">Mesai ve görevler kapalı. Ayarlar'dan açabilirsin.</p></div>` : ""}
  </div>`;
}
registerView("is", workView);

/* ================= Takvim ================= */

function calRow(e) {
  const fl = C.calFlags(e);
  const n = diffDays(today(), e.start);
  return li({
    key: "ce-" + e.id,
    a: "calEdit",
    data: { id: e.id },
    icon: html`<span class="date-badge"><b class="num">${pd(e.start).getDate()}</b><span>${TR_DAY_S[pd(e.start).getDay()]}</span></span>`,
    title: e.title,
    sub: [C.calRange(e), ...fl, e.gcal ? "Google Takvim'de" : ""].filter(Boolean).join(" · "),
    end: n > 0 && n <= 14 ? badge(fdays(n)) : n <= 0 && (e.end || e.start) >= today() ? badge(C.calMulti(e) ? "sürüyor" : "bugün", "accent") : "",
  });
}

function calView() {
  if (!isLoaded("cal")) return html`<div class="screen">${head({ back: BACK, title: "Takvim" })}<div class="card skel"></div></div>`;
  const { up, past } = C.calLists();
  const showPast = !!S.ui.calPast;
  return html`<div class="screen cal">
    ${head({ back: BACK, title: "Takvim", action: html`<button type="button" class="icon-btn filled" data-a="calNew" aria-label="Etkinlik ekle">${icon("plus", 22)}</button>` })}
    <div class="card"><div class="list">${up.length ? up.map(calRow) : empty("Yaklaşan etkinlik yok.", "cal")}</div></div>
    <p class="note mt12">Şehir dışı, mesai yok ve antrenman yok işaretleri uygulamanın geri kalanına da yansır: o günlerde mesai ve antrenman hatırlatılmaz.</p>
    ${past.length
      ? section(
          "Geçmiş",
          showPast ? html`<div class="card"><div class="list">${past.slice(0, 30).map(calRow)}</div></div>` : "",
          { link: html`<button type="button" class="section-link" data-a="calPast">${showPast ? "Gizle" : past.length + " etkinlik"}</button>` }
        )
      : ""}
  </div>`;
}
registerView("takvim", calView);

/* ================= Sosyal ================= */

function meetRow(m) {
  const t = today();
  const who = L.meetWho(m);
  let end;
  if (m.status === "plan" && m.date < t)
    end = html`<span class="row"><button type="button" class="btn sm" data-a="meetStatus" data-id="${m.id}" data-s="done">Oldu</button><button type="button" class="btn sm ghost" data-a="meetStatus" data-id="${m.id}" data-s="cancel">Olmadı</button></span>`;
  else end = m.status === "done" ? badge("oldu", "good") : m.status === "cancel" ? badge("olmadı") : m.date === t ? badge("bugün", "accent") : badge(fdays(diffDays(t, m.date)));
  return html`<div class="li" data-key="mt-${m.id}">
    <button type="button" class="li-main" data-a="meetEdit" data-id="${m.id}">
      <span class="li-title ${m.status === "cancel" ? "faint" : ""}">${m.title || "Buluşma"}</span>
      <span class="li-sub">${[TR_DAY_S[pd(m.date).getDay()] + " " + fd(m.date), m.time, who, m.place].filter(Boolean).join(" · ")}</span>
    </button>
    <span class="li-end">${end}</span>
  </div>`;
}

function ideaCard(i) {
  return html`<div class="card idea" data-key="id-${i.id}">
    <div class="spread"><div class="card-title">${i.title}</div>${i.kind === "etkinlik" ? badge("tarihli", "accent") : ""}</div>
    ${i.note ? html`<p class="note mt8 pre">${i.note}</p>` : ""}
    <div class="row wrap mt12">
      ${i.url && /^https:\/\//.test(i.url) ? html`<a class="btn sm" href="${i.url}" target="_blank" rel="noopener">${icon("link", 16)}${i.urlLabel || "Bağlantı"}</a>` : ""}
      <button type="button" class="btn sm" data-a="meetNew" data-idea="${i.id}">Plan yap</button>
      ${i.status === "fikir"
        ? html`<button type="button" class="btn sm ghost" data-a="ideaSet" data-id="${i.id}" data-s="denedim">Denedim</button><button type="button" class="btn sm ghost" data-a="ideaSet" data-id="${i.id}" data-s="istemiyorum">İlgimi çekmedi</button>`
        : html`<button type="button" class="btn sm ghost" data-a="ideaSet" data-id="${i.id}" data-s="fikir">Listeye geri al</button>`}
    </div>
  </div>`;
}

function socialView() {
  if (!isLoaded("meets", "people", "ideas")) return html`<div class="screen">${head({ back: BACK, title: "Sosyal" })}<div class="card skel"></div></div>`;
  const t = today();
  const up = S.meets.filter((m) => m.date >= t || (m.status === "plan" && m.date >= addDays(t, -7))).sort((a, b) => (a.date + (a.time || "") < b.date + (b.time || "") ? -1 : 1));
  const past = S.meets.filter((m) => !up.includes(m)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const ideas = S.ideas.filter((i) => i.status === "fikir");
  const tried = S.ideas.filter((i) => i.status !== "fikir");
  const per = L.meetsPerWeek(6);
  return html`<div class="screen social">
    ${head({ back: BACK, title: "Sosyal", action: html`<button type="button" class="icon-btn filled" data-a="meetNew" aria-label="Plan ekle">${icon("plus", 22)}</button>` })}
    <div class="card">
      <div class="card-label">Son 6 hafta</div>
      <div class="weeks6 mt12">${per.map((w) => html`<span class="w6"><i style="--n:${Math.min(4, w.n)}"></i><span class="num">${w.n}</span></span>`)}</div>
    </div>
    ${section("Planlar", html`<div class="card"><div class="list">${up.length ? up.map(meetRow) : empty("Planlanmış buluşma yok.", "people")}</div></div>`)}
    ${section(
      "Arkadaşlar",
      html`<div class="card">
        <div class="chips">${S.people.map((p) => html`<span class="chip person">${p.name}<button type="button" class="chip-x" data-a="personDel" data-id="${p.id}" aria-label="${p.name} kişisini sil">${icon("x", 14)}</button></span>`)}</div>
        <div class="inline-add mt12"><input class="input" placeholder="İsim ekle" maxlength="40" data-in="draft" data-k="person" value="${(S.ui.forms.draft || {}).person || ""}" data-enter="personAdd" /><button type="button" class="btn" data-a="personAdd">Ekle</button></div>
      </div>`
    )}
    ${section(
      "Fikirler",
      html`<div class="stack">
        ${ideas.length ? ideas.map(ideaCard) : html`<div class="card"><p class="muted">Denemek istediğin yerleri ve etkinlikleri buraya ekle.</p></div>`}
        <div class="inline-add"><input class="input" placeholder="Yeni fikir" maxlength="100" data-in="draft" data-k="idea" value="${(S.ui.forms.draft || {}).idea || ""}" data-enter="ideaAdd" /><button type="button" class="btn" data-a="ideaAdd">Ekle</button></div>
      </div>`
    )}
    ${past.length || tried.length
      ? section(
          "Geçmiş",
          S.ui.socPast
            ? html`${past.length ? html`<div class="card"><div class="list">${past.slice(0, 30).map(meetRow)}</div></div>` : ""}
                ${tried.length ? html`<div class="stack mt12">${tried.map(ideaCard)}</div>` : ""}`
            : "",
          { link: html`<button type="button" class="section-link" data-a="socPast">${S.ui.socPast ? "Gizle" : "Göster"}</button>` }
        )
      : ""}
  </div>`;
}
registerView("sosyal", socialView);

/* ================= sheets ================= */

registerSheet("sleep", {
  title: (sh) => (sh.form.date === today() ? "Dün gece" : fdDay(sh.form.date) + " sabahı"),
  render(sh) {
    const F = sh.form;
    const m = L.durMin(F.bed, F.wake);
    return html`<div class="grid2">
        <div class="field"><label>Yatış</label><input class="input num" type="time" value="${F.bed}" data-in="form" data-f="bed" data-live /></div>
        <div class="field"><label>Kalkış</label><input class="input num" type="time" value="${F.wake}" data-in="form" data-f="wake" data-live /></div>
      </div>
      <p class="center mt16"><span class="metric lg num">${m ? fhm(m) : "–"}</span></p>
      ${F.bed && !L.bedOnTarget(F.bed) ? html`<p class="note center mt8">Yatış hedefin ${L.sleepTarget()}.</p>` : ""}
      <div class="field mt16"><label>Nasıl uyandın?</label>
        <div class="chips">${Object.entries(L.FEEL).map(([k, l]) => html`<button type="button" class="chip" aria-pressed="${F.feel === k}" data-a="sleepFeel" data-k="${k}">${l}</button>`)}</div>
      </div>
      <div class="field mt16"><label>Tarih (uyandığın sabah)</label><input class="input" type="date" max="${today()}" value="${F.date}" data-in="form" data-f="date" data-live /></div>
      ${err(sh.err)}
      <div class="sheet-actions"><button type="button" class="btn primary" data-a="sleepSave">Kaydet</button></div>`;
  },
});

registerSheet("work", {
  title: (sh) => (sh.form.isNew ? "Mesai ekle" : "Mesaiyi düzelt"),
  render(sh) {
    const F = sh.form;
    return html`${F.pick ? html`<div class="field"><label>Tarih</label><input class="input" type="date" max="${today()}" value="${F.date}" data-in="form" data-f="date" data-live /></div>` : html`<p class="muted">${fdDay(F.date)}</p>`}
      <div class="li mt8"><span class="li-main"><span class="li-title">İzinli / tatil</span><span class="li-sub">Bu gün mesai sayılmaz</span></span>${switchBtn(F.off, "formToggle", { f: "off" }, "İzinli")}</div>
      ${F.off
        ? ""
        : html`<div class="grid2 mt12">
            <div class="field"><label>Giriş</label><input class="input num" type="time" value="${F.in}" data-in="form" data-f="in" /></div>
            <div class="field"><label>Çıkış</label><input class="input num" type="time" value="${F.out}" data-in="form" data-f="out" /></div>
          </div>
          <div class="li mt8"><span class="li-main"><span class="li-title">Ders günü</span><span class="li-sub">Hedef çıkış ${F.clsOut}</span></span>${switchBtn(F.cls, "formToggle", { f: "cls" }, "Ders günü")}</div>`}
      ${err(sh.err)}
      <div class="sheet-actions">
        <button type="button" class="btn primary" data-a="workSave">Kaydet</button>
        ${!F.isNew ? html`<button type="button" class="btn ghost danger" data-a="workDel" data-date="${F.date}">Sil</button>` : ""}
      </div>`;
  },
});

registerSheet("workSettings", {
  title: "Mesai kuralları",
  render(sh) {
    const F = sh.form;
    return html`<div class="field"><label>Günlük hedef (saat, öğle arası dahil)</label><input class="input num" inputmode="decimal" value="${F.hours}" data-in="form" data-f="hours" /></div>
      <div class="field mt16"><label>Ders günleri</label>
        <div class="chips">${[1, 2, 3, 4, 5].map((g) => html`<button type="button" class="chip" aria-pressed="${F.clsDays.includes(g)}" data-a="wsDay" data-g="${g}">${TR_DAY[g]}</button>`)}</div>
      </div>
      <div class="field mt16"><label>Ders günü hedef çıkış</label><input class="input num" type="time" value="${F.clsOut}" data-in="form" data-f="clsOut" /></div>
      ${err(sh.err)}
      <div class="sheet-actions"><button type="button" class="btn primary" data-a="wsSave">Kaydet</button></div>`;
  },
});

registerSheet("cal", {
  title: (sh) => (sh.form.id ? "Etkinliği düzenle" : "Yeni etkinlik"),
  render(sh) {
    const F = sh.form;
    const flag = (f, t, s) => html`<div class="li"><span class="li-main"><span class="li-title">${t}</span><span class="li-sub">${s}</span></span>${switchBtn(F[f], "formToggle", { f }, t)}</div>`;
    return html`<div class="field"><label>Başlık</label><input class="input" maxlength="80" value="${F.title}" data-in="form" data-f="title" placeholder="örn. Doktor randevusu" autofocus /></div>
      <div class="grid2 mt12">
        <div class="field"><label>Başlangıç</label><input class="input" type="date" value="${F.start}" data-in="form" data-f="start" /></div>
        <div class="field"><label>Bitiş (dönemse)</label><input class="input" type="date" value="${F.end}" data-in="form" data-f="end" /></div>
      </div>
      <div class="field mt12"><label>Saat (isteğe bağlı)</label><input class="input num" type="time" value="${F.time}" data-in="form" data-f="time" /></div>
      <div class="list mt12">
        ${flag("away", "Şehir dışı", "Öğün işaretlerinde ‘dışarıdaydım’ önerilir")}
        ${flag("noWork", "Mesai yok", "Mesai hatırlatılmaz, izinli sayılır")}
        ${flag("noTrain", "Antrenman yok", "Antrenman hatırlatılmaz")}
        ${S.mcp ? flag("gcal", "Google Takvim'e de ekle", "Saatliyse 30 dk önce bildirim") : ""}
      </div>
      ${err(sh.err)}
      <div class="sheet-actions">
        <button type="button" class="btn primary" data-a="calSave">Kaydet</button>
        ${F.id ? html`<button type="button" class="btn ghost danger" data-a="calDel" data-id="${F.id}">Sil</button>` : ""}
      </div>`;
  },
});

registerSheet("meet", {
  title: (sh) => (sh.form.id ? "Planı düzenle" : "Yeni plan"),
  render(sh) {
    const F = sh.form;
    return html`<div class="field"><label>Ne yapacaksınız?</label><input class="input" maxlength="100" value="${F.title}" data-in="form" data-f="title" placeholder="örn. Kahve" /></div>
      <div class="grid2 mt12">
        <div class="field"><label>Tarih</label><input class="input" type="date" value="${F.date}" data-in="form" data-f="date" /></div>
        <div class="field"><label>Saat</label><input class="input num" type="time" value="${F.time}" data-in="form" data-f="time" /></div>
      </div>
      <div class="field mt12"><label>Yer</label><input class="input" maxlength="80" value="${F.place}" data-in="form" data-f="place" placeholder="isteğe bağlı" /></div>
      <div class="field mt12"><label>Kimlerle?</label>
        <div class="chips">${S.people.length ? S.people.map((p) => html`<button type="button" class="chip" aria-pressed="${F.who.includes(p.id)}" data-a="meetWho" data-id="${p.id}">${p.name}</button>`) : html`<span class="muted">Önce Sosyal ekranından arkadaş ekle.</span>`}</div>
      </div>
      ${F.id ? html`<div class="field mt12"><label>Durum</label>${seg([["plan", "Plan"], ["done", "Oldu"], ["cancel", "Olmadı"]], F.status, "meetSt")}</div>` : ""}
      ${err(sh.err)}
      <div class="sheet-actions">
        <button type="button" class="btn primary" data-a="meetSave">Kaydet</button>
        ${F.id ? html`<button type="button" class="btn ghost danger" data-a="meetDel" data-id="${F.id}">Sil</button>` : ""}
      </div>`;
  },
});

registerSheet("projRename", {
  title: "Projenin adı",
  render(sh) {
    return html`<div class="field"><input class="input" maxlength="40" value="${sh.form.name}" data-in="form" data-f="name" autofocus /></div>
      <div class="sheet-actions"><button type="button" class="btn primary" data-a="projRenameSave">Kaydet</button></div>`;
  },
});

/* ================= actions ================= */

registerActions({
  sleepSheet(el) {
    const d = el.dataset.date || today();
    const r = S.sleep[d];
    const def = L.sleepDefaults(d);
    openSheet("sleep", { form: { date: d, bed: r ? r.bed : def.bed, wake: r ? r.wake : def.wake, feel: r ? r.feel || null : null } });
  },
  sleepFeel(el) {
    const F = S.sheet.form;
    F.feel = F.feel === el.dataset.k ? null : el.dataset.k;
    invalidate();
  },
  sleepSave() {
    const F = S.sheet.form;
    const e = L.saveSleep({ date: F.date, bed: F.bed, wake: F.wake, feel: F.feel });
    if (e) return patchSheet({ err: e });
    closeSheet();
    toast(`Uyku kaydedildi · ${fhm(L.durMin(F.bed, F.wake))}`);
  },
  workIn() {
    const r = L.clockIn();
    if (r) {
      haptic(12);
      toast(`Giriş ${r.in}`, { undo: () => L.deleteWorkDay(r.date) });
    }
  },
  workOut() {
    const prev = Object.assign({}, S.work[today()]);
    const e = L.clockOut();
    if (e) return toast(e, { kind: "error" });
    haptic(12);
    toast(`Çıkış ${S.work[today()].out} · ${fhm(L.wWorked(S.work[today()]))}`, { undo: () => L.restoreWorkDay(prev) });
  },
  workEdit(el) {
    openSheet("work", { form: L.workDraft(el.dataset.date) });
  },
  formToggle(el) {
    const F = S.sheet && S.sheet.form;
    if (!F) return;
    F[el.dataset.f] = !F[el.dataset.f];
    invalidate();
  },
  workSave() {
    const e = L.saveWorkDay(S.sheet.form);
    if (e) return patchSheet({ err: e });
    closeSheet();
    toast("Mesai kaydedildi");
  },
  workDel(el) {
    const r = L.deleteWorkDay(el.dataset.date);
    closeSheet();
    toast("Mesai kaydı silindi", { undo: () => L.restoreWorkDay(r) });
  },
  workSettings() {
    const ws = L.wset();
    openSheet("workSettings", { form: { hours: n1(ws.dayMin / 60), clsDays: ws.clsDays.slice(), clsOut: ws.clsOut } });
  },
  wsDay(el) {
    const F = S.sheet.form,
      g = +el.dataset.g,
      i = F.clsDays.indexOf(g);
    if (i >= 0) F.clsDays.splice(i, 1);
    else F.clsDays.push(g);
    invalidate();
  },
  wsSave() {
    const F = S.sheet.form;
    const e = L.saveWorkSettings(F.hours, F.clsDays, F.clsOut);
    if (e) return patchSheet({ err: e });
    closeSheet();
    toast("Kurallar kaydedildi");
  },
  taskAdd(el) {
    const sc = el.dataset.scope,
      pid = el.dataset.pid || "";
    const key = sc === "today" ? "today" : sc === "learn" ? "learn" : "p_" + (pid || "_ufak");
    const D = S.ui.forms.draft || (S.ui.forms.draft = {});
    const title = String(D[key] || "").trim();
    if (!title) return;
    L.addTask({ title, kind: sc === "learn" ? "learn" : "task", projectId: sc === "proj" ? pid : "", day: sc === "today" ? today() : null });
    D[key] = "";
    haptic(8);
    invalidate();
  },
  taskToggle(el) {
    const x = L.toggleTask(el.dataset.id);
    if (x && x.status === "done") haptic(14);
  },
  taskLater(el) {
    const x = S.wtasks.find((y) => y.id === el.dataset.id);
    const prev = x ? x.day : null;
    L.moveTask(el.dataset.id, L.nextWorkday(today()));
    toast("Sonraki iş gününe alındı", { undo: () => L.moveTask(el.dataset.id, prev) });
  },
  taskToday(el) {
    L.moveTask(el.dataset.id, today());
    toast("Bugüne alındı");
  },
  taskDel(el) {
    const x = L.deleteTask(el.dataset.id);
    toast("İş silindi", { undo: () => L.restoreTask(x) });
  },
  projToggle(el) {
    S.ui.openProj = S.ui.openProj === el.dataset.k ? null : el.dataset.k;
    invalidate();
  },
  projAdd() {
    const D = S.ui.forms.draft || (S.ui.forms.draft = {});
    const id = L.addProject(D.proj);
    if (!id) return;
    D.proj = "";
    S.ui.openProj = id;
    invalidate();
  },
  projRename(el) {
    const p = S.wprojects.find((x) => x.id === el.dataset.id);
    if (p) openSheet("projRename", { id: p.id, form: { name: p.name } });
  },
  projRenameSave() {
    const sh = S.sheet;
    const name = String(sh.form.name || "").trim().slice(0, 40);
    if (name) L.updateProject(sh.id, { name });
    closeSheet();
  },
  projArchive(el) {
    const id = el.dataset.id;
    L.updateProject(id, { archived: true });
    S.ui.openProj = null;
    toast("Proje arşivlendi", { undo: () => L.updateProject(id, { archived: false }) });
  },
  calNew(el) {
    openSheet("cal", { form: { id: null, title: "", start: el.dataset.date || today(), end: "", time: "", away: false, noWork: false, noTrain: false, gcal: C.gcalDefault() } });
  },
  calEdit(el) {
    const e = S.cal.find((x) => x.id === el.dataset.id);
    if (!e) return;
    openSheet("cal", {
      form: { id: e.id, title: e.title, start: e.start, end: C.calMulti(e) ? e.end : "", time: e.time || "", away: !!e.away, noWork: !!e.noWork, noTrain: !!e.noTrain, gcal: !!(e.gcal || e.gcalId) },
    });
  },
  calSave() {
    const e = C.saveEvent(S.sheet.form);
    if (e) return patchSheet({ err: e });
    closeSheet();
    toast("Takvime kaydedildi");
  },
  calDel(el) {
    const e = C.deleteEvent(el.dataset.id);
    closeSheet();
    toast("Etkinlik silindi", { undo: () => C.restoreEvent(e) });
  },
  calPast() {
    S.ui.calPast = !S.ui.calPast;
    invalidate();
  },
  meetNew(el) {
    const idea = el.dataset.idea ? S.ideas.find((x) => x.id === el.dataset.idea) : null;
    openSheet("meet", { form: L.meetDraft(null, idea) });
  },
  meetEdit(el) {
    const m = S.meets.find((x) => x.id === el.dataset.id);
    if (m) openSheet("meet", { form: L.meetDraft(m) });
  },
  meetWho(el) {
    const F = S.sheet.form,
      i = F.who.indexOf(el.dataset.id);
    if (i >= 0) F.who.splice(i, 1);
    else F.who.push(el.dataset.id);
    invalidate();
  },
  meetSt(el) {
    S.sheet.form.status = el.dataset.v;
    invalidate();
  },
  meetSave() {
    const e = L.saveMeet(S.sheet.form);
    if (e) return patchSheet({ err: e });
    closeSheet();
    toast("Plan kaydedildi");
  },
  meetDel(el) {
    const m = L.deleteMeet(el.dataset.id);
    closeSheet();
    toast("Plan silindi", { undo: () => L.restoreMeet(m) });
  },
  meetStatus(el) {
    L.setMeetStatus(el.dataset.id, el.dataset.s);
  },
  personAdd() {
    const D = S.ui.forms.draft || (S.ui.forms.draft = {});
    if (L.addPerson(D.person)) {
      D.person = "";
      invalidate();
    }
  },
  personDel(el) {
    const p = L.deletePerson(el.dataset.id);
    toast(`${p ? p.name : "Kişi"} silindi`, { undo: () => L.restorePerson(p) });
  },
  ideaAdd() {
    const D = S.ui.forms.draft || (S.ui.forms.draft = {});
    if (L.addIdea(D.idea)) {
      D.idea = "";
      invalidate();
    }
  },
  ideaSet(el) {
    L.setIdeaStatus(el.dataset.id, el.dataset.s);
  },
  socPast() {
    S.ui.socPast = !S.ui.socPast;
    invalidate();
  },
});

registerInputs({
  draft(el) {
    const D = S.ui.forms.draft || (S.ui.forms.draft = {});
    D[el.dataset.k] = el.value;
  },
});

void raw;
void relDay;
void fdLong;
void RE_TIME;
