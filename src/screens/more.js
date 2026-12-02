// Daha (hub for the optional areas) and Ayarlar (settings).

import { S, invalidate } from "../core/state.js";
import { html } from "../core/dom.js";
import { registerView, registerActions, registerInputs } from "../core/render.js";
import { saveSettings, onCapability } from "../core/db.js";
import { today, addDays, fd, fdLong, n1, fhm, toMin, nowMin, RE_TIME } from "../core/time.js";
import { icon } from "../ui/icons.js";
import { head, section, seg, li, switchBtn, err, badge } from "../ui/kit.js";
import { toast } from "../ui/toast.js";
import * as L from "../domain/life.js";
import * as C from "../domain/calendar.js";
import * as T from "../domain/training.js";
import * as N from "../domain/nutrition.js";
import * as SYS from "../domain/system.js";
import * as X from "../domain/transfer.js";
import { IS_ANDROID } from "../platform/target.js";
import { openSheet, closeSheet, registerSheet, patchSheet } from "../ui/sheet.js";
import { $t, LANGS, langPref, setLangPref } from "../core/i18n.js";

/* global __NND_VERSION__ */
export const VERSION = typeof __NND_VERSION__ === "string" ? __NND_VERSION__.replace(/\.0$/, "") : "1.0";

/* ---------- hub ---------- */

function hub() {
  const t = today();
  const rows = [];
  if (L.on("mesai") || L.on("gorevler")) {
    const r = S.work[t];
    const open = L.tasksToday().length;
    const sub = [
      L.on("mesai") ? (r ? (r.off ? $t("bugün izinli") : r.out ? $t("mesai {a}–{b}", { a: r.in, b: r.out }) : $t("giriş {t}", { t: r.in })) : $t("bugün giriş yok")) : "",
      L.on("gorevler") ? (open ? $t("{n} iş bekliyor", { n: open }) : $t("bugün iş yok")) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    rows.push(li({ key: "is", href: "#is", icon: icon("work", 20), title: $t("İş"), sub, end: icon("chevR", 18) }));
  }
  if (L.on("takvim")) {
    const { up } = C.calLists();
    const n = up[0];
    rows.push(li({ key: "cal", href: "#takvim", icon: icon("cal", 20), title: $t("Takvim"), sub: n ? `${n.title} · ${C.calRange(n)}` : $t("Yaklaşan etkinlik yok"), end: icon("chevR", 18) }));
  }
  if (L.on("sosyal")) {
    const nx = S.meets.filter((m) => m.status === "plan" && m.date >= t).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    rows.push(li({ key: "so", href: "#sosyal", icon: icon("people", 20), title: $t("Sosyal"), sub: nx ? `${nx.title || $t("Buluşma")} · ${fd(nx.date)}` : $t("Plan yok"), end: icon("chevR", 18) }));
  }
  if (L.on("asistan")) rows.push(li({ key: "as", href: "#asistan", icon: icon("spark", 20), title: $t("Asistan"), sub: $t("Sor ya da cümleyle kaydet"), end: icon("chevR", 18) }));
  return html`<div class="screen more">
    ${head({ title: $t("Daha") })}
    ${rows.length ? html`<div class="card"><div class="list">${rows}</div></div>` : ""}
    ${L.on("asistan")
      ? html`<button type="button" class="card brief-card mt12" data-a="brief">
          <span class="li-icon">${icon("spark", 20)}</span>
          <span class="li-main"><span class="li-title">${$t("Günün özeti")}</span><span class="li-sub">${$t("Takvim, dünün kayıtları ve bugün için tek küçük öneri")}</span></span>
          <span class="li-end">${icon("chevR", 18)}</span>
        </button>`
      : ""}
    <div class="card mt12"><div class="list">
      ${li({ key: "set", href: "#ayarlar", icon: icon("settings", 20), title: $t("Ayarlar"), sub: $t("Görünüm, alanlar, hedef, hatırlatıcılar, yedek"), end: icon("chevR", 18) })}
    </div></div>
    <p class="note center mt24">Nomnomdeniro ${VERSION}</p>
  </div>`;
}
registerView("daha", hub);

/* ---------- settings ---------- */

let installSt = "unavailable";
onCapability((name) => {
  if (name !== "desktop") return;
  SYS.installState().then((s) => {
    installSt = s;
    invalidate();
  });
  SYS.startReminders();
});

/* ---------- Android: reminders, updates, backup ---------- */

function phoneBlock() {
  const n = window.__nnd && window.__nnd.notify;
  if (!IS_ANDROID || !n) return "";
  const st = n.notifState();
  const pr = SYS.remPrefs();
  return section(
    $t("Bildirimler"),
    html`<div class="card">
      ${st === "granted"
        ? html`<div class="list">
            <div class="li"><span class="li-main"><span class="li-title">${$t("Öğünden 30 dk önce")}</span><span class="li-sub">${$t("İşaretlenmemiş öğünler için")}</span></span>${switchBtn(pr.meal, "remToggle", { k: "meal" }, $t("Öğün hatırlatıcısı"))}</div>
            <div class="li"><span class="li-main"><span class="li-title">${$t("Su gerisinde kalınca")}</span><span class="li-sub">${$t("10:00–21:00 arası")}</span></span>${switchBtn(pr.water, "remToggle", { k: "water" }, $t("Su hatırlatıcısı"))}</div>
          </div>
          <p class="note mt12">${$t("Bildirimler internet olmadan çalışır. Öğünü işaretleyince o öğünün bildirimi iptal olur.")}</p>
          ${n.exactOn()
            ? ""
            : html`<p class="note mt12">${$t("Android pil tasarrufu için bildirimi birkaç dakika geciktirebilir. Tam saatinde gelsin istersen “Alarmlar ve hatırlatıcılar” iznini aç.")}</p>
                <button type="button" class="btn sm mt8" data-a="phoneExact">${$t("Tam saatinde gelsin")}</button>`}`
        : st === "denied"
          ? html`<p class="muted">${$t("Bildirim izni kapalı. Telefonun Ayarlar > Uygulamalar > Nomnomdeniro > Bildirimler bölümünden açabilirsin.")}</p>
              <button type="button" class="btn mt12" data-a="phoneNotif">${$t("Tekrar dene")}</button>`
          : html`<p class="muted">${$t("Öğünden 30 dakika önce ve su gerisinde kalınca telefonuna bildirim gelsin.")}</p>
              <button type="button" class="btn primary mt12" data-a="phoneNotif">${icon("bell", 18)}${$t("Bildirimlere izin ver")}</button>`}
    </div>`
  );
}

function transferBlock() {
  if (!IS_ANDROID) return "";
  return section(
    $t("Güncelleme ve yedek"),
    html`<div class="card">
      <p class="muted">${$t("Yedek dosyasını ya da bir güncelleme paketini (yeni plan, ölçüm, program; biçimi README'de) buradan yükle. Diyetisyeninin listesini bir yapay zekâ asistanına bu biçimde dönüştürtebilirsin.")}</p>
      <div class="btns mt12">
        <label class="btn primary file-btn">${icon("download", 18)}${$t("Dosya seç")}<input type="file" accept=".json,application/json,text/plain" data-ch="importFile" /></label>
        <button type="button" class="btn" data-a="importPaste">${$t("Kod yapıştır")}</button>
      </div>
    </div>
    <div class="card">
      <p class="muted">${$t("Kayıtların bu telefonda duruyor. Her değişiklikten sonra otomatik bir yedek dosyası tutuluyor; Android yedeklemesi açıksa o da Google hesabına gider. Ayrıca ara sıra kendin de yedek al.")}</p>
      <button type="button" class="btn mt12" data-a="backup">${icon("download", 18)}${$t("Yedeği paylaş ya da kaydet")}</button>
    </div>`
  );
}

registerSheet("import", {
  title: (sh) => (sh.parsed ? (sh.parsed.kind === "update" ? $t("Güncelleme") : $t("Yedek")) : $t("Kod yapıştır")),
  render(sh) {
    const t = sh.parsed;
    if (!t)
      return html`<p class="muted">${$t("Güncelleme paketini ya da yedeğin içeriğini buraya yapıştır.")}</p>
        <div class="field mt12"><textarea class="input mono" rows="8" placeholder='{"nnd":"update", …}' data-in="form" data-f="text" autofocus>${sh.form.text || ""}</textarea></div>
        ${err(sh.err)}
        <div class="sheet-actions"><button type="button" class="btn primary" data-a="importCheck">${$t("Kontrol et")}</button></div>`;
    const lines = X.summarize(t);
    const has = X.localCount() > 0;
    return html`${t.note ? html`<p class="muted">${t.note}</p>` : ""}
      <div class="list mt8">${lines.map((l) => html`<div class="li"><span class="li-main"><span class="li-title">${l}</span></span></div>`)}</div>
      ${t.kind === "backup" && has
        ? html`<p class="note mt12">${$t("“Birleştir” yedekteki kayıtları ekler, aynı günün kaydı varsa yedektekiyle değiştirir. “Hepsini değiştir” bu telefondaki her şeyi siler ve yedeği olduğu gibi yükler.")}</p>`
        : ""}
      ${err(sh.err)}
      <div class="sheet-actions">
        ${t.kind === "update"
          ? html`<button type="button" class="btn primary" data-a="importApply" data-mode="merge">${$t("Uygula")}</button>`
          : has
            ? html`<button type="button" class="btn primary" data-a="importApply" data-mode="merge">${$t("Birleştir")}</button>
                <button type="button" class="btn danger" data-a="importApply" data-mode="replace">${$t("Hepsini değiştir")}</button>`
            : html`<button type="button" class="btn primary" data-a="importApply" data-mode="replace">${$t("Yükle")}</button>`}
      </div>`;
  },
});

export function openImport(text) {
  const t = X.parseTransfer(text);
  if (t.error) {
    openSheet("import", { form: { text: "" }, parsed: null, err: t.error });
    return;
  }
  openSheet("import", { form: { text: "" }, parsed: t, err: null });
}

function desktopBlock() {
  const app = SYS.desktopApp();
  if (app) {
    const st = SYS.notifPermission();
    const pr = SYS.remPrefs();
    return section(
      $t("Hatırlatıcılar"),
      html`<div class="card">
        ${st === "granted"
          ? html`<div class="list">
              <div class="li"><span class="li-main"><span class="li-title">${$t("Öğünden 30 dk önce")}</span><span class="li-sub">${$t("İşaretlenmemiş öğünler için")}</span></span>${switchBtn(pr.meal, "remToggle", { k: "meal" }, $t("Öğün hatırlatıcısı"))}</div>
              <div class="li"><span class="li-main"><span class="li-title">${$t("Su gerisinde kalınca")}</span><span class="li-sub">${$t("10:00–21:00, en fazla 90 dakikada bir")}</span></span>${switchBtn(pr.water, "remToggle", { k: "water" }, $t("Su hatırlatıcısı"))}</div>
            </div>`
          : st === "denied"
            ? html`<p class="muted">${$t("Bildirim izni kapalı.")}</p><button type="button" class="btn mt12" data-a="remManage">${$t("İzinleri aç")}</button>`
            : html`<p class="muted">${$t("Masaüstü uygulamasında öğün ve su hatırlatıcıları gönderebilirim.")}</p><button type="button" class="btn primary mt12" data-a="remEnable">${icon("bell", 18)}${$t("Bildirimlere izin ver")}</button>`}
        <p class="note mt12">${$t("Hatırlatıcılar uygulama penceresi açıkken çalışır. Telefonda bildirim için ayrı bir Android uygulaması gerekiyor; o iş sırada bekliyor.")}</p>
      </div>`
    );
  }
  if (installSt === "available")
    return section(
      $t("Masaüstü"),
      html`<div class="card">
        <p>${$t("Bilgisayarında ayrı bir uygulama olarak kur: kendi penceresi olur ve öğün ile su hatırlatıcıları bildirim olarak gelir.")}</p>
        <button type="button" class="btn primary mt12" data-a="install">${icon("monitor", 18)}${$t("Uygulama olarak kur")}</button>
      </div>`
    );
  if (installSt === "installed")
    return section($t("Masaüstü"), html`<div class="card"><p class="muted">${$t("Bu bilgisayarda uygulama kurulu. Hatırlatıcı ayarları uygulama penceresinde.")}</p></div>`);
  return "";
}

function settingsView() {
  const t = SYS.themePref();
  const G = L.goal();
  const wc = N.waterCfg();
  const F =
    S.ui.forms.settings ||
    (S.ui.forms.settings = {
      name: L.userName(),
      goalW: G ? n1(G.w) : "",
      goalD: G ? G.d : "",
      wBase: n1(wc.base),
      wExtra: n1(wc.extra),
      bed: L.sleepTarget(),
      music: S.settings.musicUrl || "",
      bant: S.settings.bantUrl || "",
    });
  const p = T.activeProgram();
  return html`<div class="screen settings">
    ${head({ back: { href: "#daha", label: $t("Daha") }, title: $t("Ayarlar") })}
    ${section(
      $t("Görünüm"),
      html`${seg([["auto", $t("Otomatik")], ["light", $t("Açık")], ["dark", $t("Koyu")]], t, "theme")}`,
      { cls: "first" }
    )}
    ${section(
      "Dil · Language",
      html`${seg(LANGS.map(([v, l]) => [v, v === "auto" ? $t(l) : l]), langPref(), "langSet")}
        <p class="note mt8">${$t("Otomatik: telefonun dili Türkçe ise Türkçe, değilse İngilizce.")}</p>`
    )}
    ${section(
      $t("Profil"),
      html`<div class="card">
        <div class="field"><label>${$t("Adın")}</label><input class="input" maxlength="30" placeholder="${$t("Selamlarken kullanılır")}" value="${F.name}" data-in="setForm" data-f="name" data-enter="nameSave" /></div>
        <button type="button" class="btn mt12" data-a="nameSave">${$t("Kaydet")}</button>
      </div>`
    )}
    ${section(
      $t("Alanlar"),
      html`<div class="card"><div class="list">
        ${L.MODS.map(([k, n, d]) => html`<div class="li"><span class="li-main"><span class="li-title">${$t(n)}</span><span class="li-sub">${$t(d)}</span></span>${switchBtn(L.on(k), "modToggle", { k }, $t(n))}</div>`)}
      </div>
      <p class="note mt12">${$t("Kapattığın alanın kayıtları silinmez; açınca olduğu gibi geri gelir.")}</p></div>`
    )}
    ${section(
      $t("Kilo hedefi"),
      html`<div class="card">
        <div class="grid2">
          <div class="field"><label>${$t("Hedef (kg)")}</label><input class="input num" inputmode="decimal" placeholder="${$t("örn. 75")}" value="${F.goalW}" data-in="setForm" data-f="goalW" /></div>
          <div class="field"><label>${$t("Tarih")}</label><input class="input" type="date" value="${F.goalD}" data-in="setForm" data-f="goalD" /></div>
        </div>
        ${err(S.ui.goalErr)}
        <button type="button" class="btn mt12" data-a="goalSave">${$t("Hedefi kaydet")}</button>
        <p class="note mt12">${$t("Hedefini diyetisyeninle ya da doktorunla birlikte belirlemek en sağlıklısı.")}</p>
      </div>`
    )}
    ${section(
      $t("Su hedefi"),
      html`<div class="card">
        <div class="grid2">
          <div class="field"><label>${$t("Günlük (L)")}</label><input class="input num" inputmode="decimal" value="${F.wBase}" data-in="setForm" data-f="wBase" /></div>
          <div class="field"><label>${$t("Antrenman günü ek (L)")}</label><input class="input num" inputmode="decimal" value="${F.wExtra}" data-in="setForm" data-f="wExtra" /></div>
        </div>
        ${err(S.ui.waterErr)}
        <button type="button" class="btn mt12" data-a="waterSave">${$t("Kaydet")}</button>
        <p class="note mt12">${$t("Planında su miktarı yazıyorsa onu gir.")}</p>
      </div>`
    )}
    ${p
      ? section(
          $t("Antrenman düzeni"),
          html`<button type="button" class="card li-card" data-a="schedSheet">
            <span class="li-main"><span class="li-title">${T.isFlex(p) ? $t("Esnek · haftada {n}", { n: T.perWeek(p) }) : $t("Sabit günler")}</span><span class="li-sub">${$t("Değiştirmek için dokun")}</span></span>
            <span class="li-end">${icon("chevR", 18)}</span>
          </button>`
        )
      : ""}
    ${L.on("uyku")
      ? section(
          $t("Uyku"),
          html`<div class="card"><div class="field"><label>${$t("Hedef yatış saati")}</label><input class="input num" type="time" value="${F.bed}" data-ch="bedSave" /></div></div>`
        )
      : ""}
    ${L.on("mesai") ? section($t("Mesai"), html`<button type="button" class="card li-card" data-a="workSettings"><span class="li-main"><span class="li-title">${$t("Mesai kuralları")}</span><span class="li-sub">${$t("Günlük hedef {h} saat", { h: n1(L.wset().dayMin / 60) })}${L.wset().clsDays.length ? " · " + $t("ders günü çıkışı {t}", { t: L.wset().clsOut }) : ""}</span></span><span class="li-end">${icon("chevR", 18)}</span></button>`) : ""}
    ${section(
      $t("Bağlantılar"),
      html`<div class="card">
        <div class="field"><label>${$t("Antrenman müziği (https bağlantısı)")}</label><input class="input" inputmode="url" placeholder="https://…" value="${F.music}" data-in="setForm" data-f="music" /></div>
        <div class="field mt12"><label>${$t("Bant videosu (https bağlantısı)")}</label><input class="input" inputmode="url" placeholder="https://…" value="${F.bant}" data-in="setForm" data-f="bant" /></div>
        <button type="button" class="btn mt12" data-a="linksSave">${$t("Kaydet")}</button>
      </div>`
    )}
    ${phoneBlock()}
    ${transferBlock()}
    ${IS_ANDROID ? "" : desktopBlock()}
    ${IS_ANDROID ? "" : section(
      $t("Yedek"),
      html`<div class="card">
        <p class="muted">${$t("Tüm kayıtlarını tek bir JSON dosyası olarak indir. Diyetisyenine ya da başka bir uygulamaya taşımak için de işe yarar.")}</p>
        <button type="button" class="btn mt12" data-a="backup" ${S.downloads ? "" : "disabled"}>${icon("download", 18)}${$t("Verilerimi indir")}</button>
        ${S.downloads === null ? html`<p class="note mt8">${$t("Bu görünümde indirme yok; uygulamayı claude.ai'da aç.")}</p>` : ""}
      </div>`
    )}
    <p class="note center mt24">Nomnomdeniro ${VERSION} · ${IS_ANDROID ? $t("kayıtların bu telefonda") : $t("kayıtların claude.ai'daki kendi veritabanında")}</p>
  </div>`;
}
registerView("ayarlar", settingsView);

/* ---------- actions ---------- */

registerActions({
  theme(el) {
    SYS.setTheme(el.dataset.v);
  },
  langSet(el) {
    setLangPref(el.dataset.v);
    S.ui.forms.settings = null;
    const n = window.__nnd && window.__nnd.notify;
    if (n && n.schedule) n.schedule();
    invalidate();
  },
  modToggle(el) {
    const k = el.dataset.k;
    L.setMod(k, !L.on(k));
  },
  nameSave() {
    const F = S.ui.forms.settings;
    L.saveName(F.name);
    toast(L.userName() ? $t("Merhaba {name}", { name: L.userName() }) : $t("Ad kaldırıldı"));
  },
  waterSave() {
    const F = S.ui.forms.settings;
    const num = (v) => {
      const x = parseFloat(String(v ?? "").replace(",", "."));
      return isFinite(x) ? x : NaN;
    };
    const b = num(F.wBase),
      e = num(F.wExtra);
    if (!(b >= 0.5 && b <= 6) || !(e >= 0 && e <= 3)) {
      S.ui.waterErr = $t("Günlük hedef 0,5–6 L, ek miktar 0–3 L arası olmalı.");
      return invalidate();
    }
    S.ui.waterErr = null;
    saveSettings({ water: { base: Math.round(b * 100) / 100, extra: Math.round(e * 100) / 100 } });
    toast($t("Su hedefi kaydedildi"));
  },
  goalSave() {
    const F = S.ui.forms.settings;
    const e = L.saveGoal(F.goalW, F.goalD);
    S.ui.goalErr = e;
    if (!e) toast($t("Hedef kaydedildi"));
    invalidate();
  },
  linksSave() {
    const F = S.ui.forms.settings;
    const ok = (u) => !u || /^https:\/\//.test(u.trim());
    if (!ok(F.music) || !ok(F.bant)) return toast($t("Bağlantılar https:// ile başlamalı."), { kind: "error" });
    saveSettings({ musicUrl: (F.music || "").trim(), bantUrl: (F.bant || "").trim() });
    toast($t("Bağlantılar kaydedildi"));
  },
  backup() {
    SYS.backup();
  },
  remEnable() {
    SYS.enableNotifications();
  },
  remManage() {
    SYS.managePermissions();
  },
  remToggle(el) {
    const k = el.dataset.k;
    SYS.setRemPref(k, !SYS.remPrefs()[k]);
  },
  install() {
    SYS.requestInstall();
  },
  phoneNotif() {
    const n = window.__nnd && window.__nnd.notify;
    if (n) n.requestPermission().then(() => invalidate());
  },
  phoneExact() {
    const n = window.__nnd && window.__nnd.notify;
    if (n) n.requestExact().then(() => invalidate());
  },
  importPaste() {
    openSheet("import", { form: { text: "" }, parsed: null, err: null });
  },
  importCheck() {
    const sh = S.sheet;
    const t = X.parseTransfer(sh.form.text);
    if (t.error) return patchSheet({ err: t.error });
    patchSheet({ parsed: t, err: null });
  },
  async importApply(el) {
    const sh = S.sheet;
    if (!sh || !sh.parsed) return;
    const t = sh.parsed;
    try {
      await X.applyTransfer(t, el.dataset.mode);
    } catch (e) {
      return patchSheet({ err: $t("Yüklenemedi: {msg}", { msg: (e && e.message) || $t("bilinmeyen hata") }) });
    }
    closeSheet();
    S.ui.welcomeSkip = true;
    toast(t.kind === "update" ? $t("Güncelleme yüklendi") : $t("Yedek yüklendi"));
  },
});

registerInputs({
  importFile(el) {
    const f = el.files && el.files[0];
    if (!f) return;
    f.text().then((text) => {
      el.value = "";
      openImport(text);
    });
  },
  setForm(el) {
    const F = S.ui.forms.settings || (S.ui.forms.settings = {});
    F[el.dataset.f] = el.value;
  },
  bedSave(el) {
    if (!RE_TIME.test(el.value)) return;
    saveSettings({ sleepBed: el.value });
    if (S.ui.forms.settings) S.ui.forms.settings.bed = el.value;
    toast($t("Yatış hedefi {t}", { t: el.value }));
  },
});

void addDays;
void fdLong;
void fhm;
void toMin;
void nowMin;
void badge;
