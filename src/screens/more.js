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
      L.on("mesai") ? (r ? (r.off ? "bugün izinli" : r.out ? `mesai ${r.in}–${r.out}` : `giriş ${r.in}`) : "bugün giriş yok") : "",
      L.on("gorevler") ? (open ? `${open} iş bekliyor` : "bugün iş yok") : "",
    ]
      .filter(Boolean)
      .join(" · ");
    rows.push(li({ key: "is", href: "#is", icon: icon("work", 20), title: "İş", sub, end: icon("chevR", 18) }));
  }
  if (L.on("takvim")) {
    const { up } = C.calLists();
    const n = up[0];
    rows.push(li({ key: "cal", href: "#takvim", icon: icon("cal", 20), title: "Takvim", sub: n ? `${n.title} · ${C.calRange(n)}` : "Yaklaşan etkinlik yok", end: icon("chevR", 18) }));
  }
  if (L.on("sosyal")) {
    const nx = S.meets.filter((m) => m.status === "plan" && m.date >= t).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    rows.push(li({ key: "so", href: "#sosyal", icon: icon("people", 20), title: "Sosyal", sub: nx ? `${nx.title || "Buluşma"} · ${fd(nx.date)}` : "Plan yok", end: icon("chevR", 18) }));
  }
  if (L.on("asistan")) rows.push(li({ key: "as", href: "#asistan", icon: icon("spark", 20), title: "Asistan", sub: "Sor ya da cümleyle kaydet", end: icon("chevR", 18) }));
  return html`<div class="screen more">
    ${head({ title: "Daha" })}
    ${rows.length ? html`<div class="card"><div class="list">${rows}</div></div>` : ""}
    ${L.on("asistan")
      ? html`<button type="button" class="card brief-card mt12" data-a="brief">
          <span class="li-icon">${icon("spark", 20)}</span>
          <span class="li-main"><span class="li-title">Günün özeti</span><span class="li-sub">Takvim, dünün kayıtları ve bugün için tek küçük öneri</span></span>
          <span class="li-end">${icon("chevR", 18)}</span>
        </button>`
      : ""}
    <div class="card mt12"><div class="list">
      ${li({ key: "set", href: "#ayarlar", icon: icon("settings", 20), title: "Ayarlar", sub: "Görünüm, alanlar, hedef, hatırlatıcılar, yedek", end: icon("chevR", 18) })}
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
    "Bildirimler",
    html`<div class="card">
      ${st === "granted"
        ? html`<div class="list">
            <div class="li"><span class="li-main"><span class="li-title">Öğünden 30 dk önce</span><span class="li-sub">İşaretlenmemiş öğünler için</span></span>${switchBtn(pr.meal, "remToggle", { k: "meal" }, "Öğün hatırlatıcısı")}</div>
            <div class="li"><span class="li-main"><span class="li-title">Su gerisinde kalınca</span><span class="li-sub">10:00–21:00 arası</span></span>${switchBtn(pr.water, "remToggle", { k: "water" }, "Su hatırlatıcısı")}</div>
          </div>
          <p class="note mt12">Bildirimler internet olmadan çalışır. Öğünü işaretleyince o öğünün bildirimi iptal olur.</p>
          ${n.exactOn()
            ? ""
            : html`<p class="note mt12">Android pil tasarrufu için bildirimi birkaç dakika geciktirebilir. Tam saatinde gelsin istersen “Alarmlar ve hatırlatıcılar” iznini aç.</p>
                <button type="button" class="btn sm mt8" data-a="phoneExact">Tam saatinde gelsin</button>`}`
        : st === "denied"
          ? html`<p class="muted">Bildirim izni kapalı. Telefonun Ayarlar > Uygulamalar > Nomnomdeniro > Bildirimler bölümünden açabilirsin.</p>
              <button type="button" class="btn mt12" data-a="phoneNotif">Tekrar dene</button>`
          : html`<p class="muted">Öğünden 30 dakika önce ve su gerisinde kalınca telefonuna bildirim gelsin.</p>
              <button type="button" class="btn primary mt12" data-a="phoneNotif">${icon("bell", 18)}Bildirimlere izin ver</button>`}
    </div>`
  );
}

function transferBlock() {
  if (!IS_ANDROID) return "";
  return section(
    "Güncelleme ve yedek",
    html`<div class="card">
      <p class="muted">Yedek dosyasını ya da bir güncelleme paketini (yeni plan, ölçüm, program; biçimi README'de) buradan yükle. Diyetisyeninin listesini bir yapay zekâ asistanına bu biçimde dönüştürtebilirsin.</p>
      <div class="btns mt12">
        <label class="btn primary file-btn">${icon("download", 18)}Dosya seç<input type="file" accept=".json,application/json,text/plain" data-ch="importFile" /></label>
        <button type="button" class="btn" data-a="importPaste">Kod yapıştır</button>
      </div>
    </div>
    <div class="card">
      <p class="muted">Kayıtların bu telefonda duruyor. Her değişiklikten sonra otomatik bir yedek dosyası tutuluyor; Android yedeklemesi açıksa o da Google hesabına gider. Ayrıca ara sıra kendin de yedek al.</p>
      <button type="button" class="btn mt12" data-a="backup">${icon("download", 18)}Yedeği paylaş ya da kaydet</button>
    </div>`
  );
}

registerSheet("import", {
  title: (sh) => (sh.parsed ? (sh.parsed.kind === "update" ? "Güncelleme" : "Yedek") : "Kod yapıştır"),
  render(sh) {
    const t = sh.parsed;
    if (!t)
      return html`<p class="muted">Güncelleme paketini ya da yedeğin içeriğini buraya yapıştır.</p>
        <div class="field mt12"><textarea class="input mono" rows="8" placeholder='{"nnd":"update", …}' data-in="form" data-f="text" autofocus>${sh.form.text || ""}</textarea></div>
        ${err(sh.err)}
        <div class="sheet-actions"><button type="button" class="btn primary" data-a="importCheck">Kontrol et</button></div>`;
    const lines = X.summarize(t);
    const has = X.localCount() > 0;
    return html`${t.note ? html`<p class="muted">${t.note}</p>` : ""}
      <div class="list mt8">${lines.map((l) => html`<div class="li"><span class="li-main"><span class="li-title">${l}</span></span></div>`)}</div>
      ${t.kind === "backup" && has
        ? html`<p class="note mt12">“Birleştir” yedekteki kayıtları ekler, aynı günün kaydı varsa yedektekiyle değiştirir. “Hepsini değiştir” bu telefondaki her şeyi siler ve yedeği olduğu gibi yükler.</p>`
        : ""}
      ${err(sh.err)}
      <div class="sheet-actions">
        ${t.kind === "update"
          ? html`<button type="button" class="btn primary" data-a="importApply" data-mode="merge">Uygula</button>`
          : has
            ? html`<button type="button" class="btn primary" data-a="importApply" data-mode="merge">Birleştir</button>
                <button type="button" class="btn danger" data-a="importApply" data-mode="replace">Hepsini değiştir</button>`
            : html`<button type="button" class="btn primary" data-a="importApply" data-mode="replace">Yükle</button>`}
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
      "Hatırlatıcılar",
      html`<div class="card">
        ${st === "granted"
          ? html`<div class="list">
              <div class="li"><span class="li-main"><span class="li-title">Öğünden 30 dk önce</span><span class="li-sub">İşaretlenmemiş öğünler için</span></span>${switchBtn(pr.meal, "remToggle", { k: "meal" }, "Öğün hatırlatıcısı")}</div>
              <div class="li"><span class="li-main"><span class="li-title">Su gerisinde kalınca</span><span class="li-sub">10:00–21:00, en fazla 90 dakikada bir</span></span>${switchBtn(pr.water, "remToggle", { k: "water" }, "Su hatırlatıcısı")}</div>
            </div>`
          : st === "denied"
            ? html`<p class="muted">Bildirim izni kapalı.</p><button type="button" class="btn mt12" data-a="remManage">İzinleri aç</button>`
            : html`<p class="muted">Masaüstü uygulamasında öğün ve su hatırlatıcıları gönderebilirim.</p><button type="button" class="btn primary mt12" data-a="remEnable">${icon("bell", 18)}Bildirimlere izin ver</button>`}
        <p class="note mt12">Hatırlatıcılar uygulama penceresi açıkken çalışır. Telefonda bildirim için ayrı bir Android uygulaması gerekiyor; o iş sırada bekliyor.</p>
      </div>`
    );
  }
  if (installSt === "available")
    return section(
      "Masaüstü",
      html`<div class="card">
        <p>Bilgisayarında ayrı bir uygulama olarak kur: kendi penceresi olur ve öğün ile su hatırlatıcıları bildirim olarak gelir.</p>
        <button type="button" class="btn primary mt12" data-a="install">${icon("monitor", 18)}Uygulama olarak kur</button>
      </div>`
    );
  if (installSt === "installed")
    return section("Masaüstü", html`<div class="card"><p class="muted">Bu bilgisayarda uygulama kurulu. Hatırlatıcı ayarları uygulama penceresinde.</p></div>`);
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
    ${head({ back: { href: "#daha", label: "Daha" }, title: "Ayarlar" })}
    ${section(
      "Görünüm",
      html`${seg([["auto", "Otomatik"], ["light", "Açık"], ["dark", "Koyu"]], t, "theme")}`,
      { cls: "first" }
    )}
    ${section(
      "Profil",
      html`<div class="card">
        <div class="field"><label>Adın</label><input class="input" maxlength="30" placeholder="Selamlarken kullanılır" value="${F.name}" data-in="setForm" data-f="name" data-enter="nameSave" /></div>
        <button type="button" class="btn mt12" data-a="nameSave">Kaydet</button>
      </div>`
    )}
    ${section(
      "Alanlar",
      html`<div class="card"><div class="list">
        ${L.MODS.map(([k, n, d]) => html`<div class="li"><span class="li-main"><span class="li-title">${n}</span><span class="li-sub">${d}</span></span>${switchBtn(L.on(k), "modToggle", { k }, n)}</div>`)}
      </div>
      <p class="note mt12">Kapattığın alanın kayıtları silinmez; açınca olduğu gibi geri gelir.</p></div>`
    )}
    ${section(
      "Kilo hedefi",
      html`<div class="card">
        <div class="grid2">
          <div class="field"><label>Hedef (kg)</label><input class="input num" inputmode="decimal" placeholder="örn. 75" value="${F.goalW}" data-in="setForm" data-f="goalW" /></div>
          <div class="field"><label>Tarih</label><input class="input" type="date" value="${F.goalD}" data-in="setForm" data-f="goalD" /></div>
        </div>
        ${err(S.ui.goalErr)}
        <button type="button" class="btn mt12" data-a="goalSave">Hedefi kaydet</button>
        <p class="note mt12">Hedefini diyetisyeninle ya da doktorunla birlikte belirlemek en sağlıklısı.</p>
      </div>`
    )}
    ${section(
      "Su hedefi",
      html`<div class="card">
        <div class="grid2">
          <div class="field"><label>Günlük (L)</label><input class="input num" inputmode="decimal" value="${F.wBase}" data-in="setForm" data-f="wBase" /></div>
          <div class="field"><label>Antrenman günü ek (L)</label><input class="input num" inputmode="decimal" value="${F.wExtra}" data-in="setForm" data-f="wExtra" /></div>
        </div>
        ${err(S.ui.waterErr)}
        <button type="button" class="btn mt12" data-a="waterSave">Kaydet</button>
        <p class="note mt12">Planında su miktarı yazıyorsa onu gir.</p>
      </div>`
    )}
    ${p
      ? section(
          "Antrenman düzeni",
          html`<button type="button" class="card li-card" data-a="schedSheet">
            <span class="li-main"><span class="li-title">${T.isFlex(p) ? `Esnek · haftada ${T.perWeek(p)}` : "Sabit günler"}</span><span class="li-sub">Değiştirmek için dokun</span></span>
            <span class="li-end">${icon("chevR", 18)}</span>
          </button>`
        )
      : ""}
    ${L.on("uyku")
      ? section(
          "Uyku",
          html`<div class="card"><div class="field"><label>Hedef yatış saati</label><input class="input num" type="time" value="${F.bed}" data-ch="bedSave" /></div></div>`
        )
      : ""}
    ${L.on("mesai") ? section("Mesai", html`<button type="button" class="card li-card" data-a="workSettings"><span class="li-main"><span class="li-title">Mesai kuralları</span><span class="li-sub">Günlük hedef ${n1(L.wset().dayMin / 60)} saat${L.wset().clsDays.length ? " · ders günü çıkışı " + L.wset().clsOut : ""}</span></span><span class="li-end">${icon("chevR", 18)}</span></button>`) : ""}
    ${section(
      "Bağlantılar",
      html`<div class="card">
        <div class="field"><label>Antrenman müziği (https bağlantısı)</label><input class="input" inputmode="url" placeholder="https://…" value="${F.music}" data-in="setForm" data-f="music" /></div>
        <div class="field mt12"><label>Bant videosu (https bağlantısı)</label><input class="input" inputmode="url" placeholder="https://…" value="${F.bant}" data-in="setForm" data-f="bant" /></div>
        <button type="button" class="btn mt12" data-a="linksSave">Kaydet</button>
      </div>`
    )}
    ${phoneBlock()}
    ${transferBlock()}
    ${IS_ANDROID ? "" : desktopBlock()}
    ${IS_ANDROID ? "" : section(
      "Yedek",
      html`<div class="card">
        <p class="muted">Tüm kayıtlarını tek bir JSON dosyası olarak indir. Diyetisyenine ya da başka bir uygulamaya taşımak için de işe yarar.</p>
        <button type="button" class="btn mt12" data-a="backup" ${S.downloads ? "" : "disabled"}>${icon("download", 18)}Verilerimi indir</button>
        ${S.downloads === null ? html`<p class="note mt8">Bu görünümde indirme yok; uygulamayı claude.ai'da aç.</p>` : ""}
      </div>`
    )}
    <p class="note center mt24">Nomnomdeniro ${VERSION} · ${IS_ANDROID ? "kayıtların bu telefonda" : "kayıtların claude.ai'daki kendi veritabanında"}</p>
  </div>`;
}
registerView("ayarlar", settingsView);

/* ---------- actions ---------- */

registerActions({
  theme(el) {
    SYS.setTheme(el.dataset.v);
  },
  modToggle(el) {
    const k = el.dataset.k;
    L.setMod(k, !L.on(k));
  },
  nameSave() {
    const F = S.ui.forms.settings;
    L.saveName(F.name);
    toast(L.userName() ? "Merhaba " + L.userName() : "Ad kaldırıldı");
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
      S.ui.waterErr = "Günlük hedef 0,5–6 L, ek miktar 0–3 L arası olmalı.";
      return invalidate();
    }
    S.ui.waterErr = null;
    saveSettings({ water: { base: Math.round(b * 100) / 100, extra: Math.round(e * 100) / 100 } });
    toast("Su hedefi kaydedildi");
  },
  goalSave() {
    const F = S.ui.forms.settings;
    const e = L.saveGoal(F.goalW, F.goalD);
    S.ui.goalErr = e;
    if (!e) toast("Hedef kaydedildi");
    invalidate();
  },
  linksSave() {
    const F = S.ui.forms.settings;
    const ok = (u) => !u || /^https:\/\//.test(u.trim());
    if (!ok(F.music) || !ok(F.bant)) return toast("Bağlantılar https:// ile başlamalı.", { kind: "error" });
    saveSettings({ musicUrl: (F.music || "").trim(), bantUrl: (F.bant || "").trim() });
    toast("Bağlantılar kaydedildi");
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
      return patchSheet({ err: "Yüklenemedi: " + ((e && e.message) || "bilinmeyen hata") });
    }
    closeSheet();
    S.ui.welcomeSkip = true;
    toast(t.kind === "update" ? "Güncelleme yüklendi" : "Yedek yüklendi");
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
    toast("Yatış hedefi " + el.value);
  },
});

void addDays;
void fdLong;
void fhm;
void toMin;
void nowMin;
void badge;
