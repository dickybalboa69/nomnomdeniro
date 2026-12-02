// System features: theme, JSON backup, and desktop-app reminders.
//
// Reminders only run inside the installed desktop app (the `desktop` capability with
// notifications). They are deduplicated per day in localStorage, so a reload never
// repeats one.

import { S, invalidate, lsGet, lsSet } from "../core/state.js";
import { saveSettings } from "../core/db.js";
import { today, toMin, nowMin, n1, n2 } from "../core/time.js";
import { toast } from "../ui/toast.js";
import { $t } from "../core/i18n.js";
import * as N from "./nutrition.js";

/* ---------- theme ---------- */

let hostTheme = null;
export function initTheme() {
  hostTheme = document.documentElement.getAttribute("data-theme");
  applyTheme();
}
export const themePref = () => {
  const t = lsGet("nnd-theme", "auto");
  return t === "light" || t === "dark" ? t : "auto";
};
export function applyTheme() {
  const t = themePref(),
    r = document.documentElement;
  if (t === "auto") {
    if (hostTheme) r.setAttribute("data-theme", hostTheme);
    else r.removeAttribute("data-theme");
  } else r.setAttribute("data-theme", t);
  const dark = r.getAttribute("data-theme") === "dark" || (!r.getAttribute("data-theme") && matchMedia("(prefers-color-scheme: dark)").matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#0e0f11" : "#ffffff");
  if (window.__nnd && window.__nnd.setBarsDark) window.__nnd.setBarsDark(dark);
}
export function setTheme(t) {
  lsSet("nnd-theme", t);
  applyTheme();
  invalidate();
}

/* ---------- backup ---------- */

export async function backup() {
  if (!S.downloads) {
    toast($t("Bu görünümde dosya indirilemiyor."), { kind: "error" });
    return;
  }
  const data = {
    app: "Nomnomdeniro",
    version: "6.0",
    exportedAt: new Date().toISOString(),
    programs: S.programs,
    plans: S.plans,
    measurements: S.measurements,
    workouts: S.workouts,
    meals: Object.values(S.meals),
    intake: Object.values(S.intake),
    sleep: Object.values(S.sleep),
    work: Object.values(S.work),
    wprojects: S.wprojects,
    wtasks: S.wtasks,
    people: S.people,
    meets: S.meets,
    ideas: S.ideas,
    cal: S.cal,
    settings: S.settings,
    chat: S.chat,
  };
  try {
    await S.downloads.save({ filename: `nomnomdeniro-yedek-${today()}.json`, data: JSON.stringify(data, null, 2) });
    toast($t("Yedek hazır"));
  } catch (e) {
    const c = e && e.code;
    if (c === "declined") return;
    if (c === "rate_limited") toast($t("Bir indirme penceresi zaten açık."), { kind: "error" });
    else toast($t("Yedek indirilemedi."), { kind: "error" });
  }
}

/* ---------- desktop ---------- */

export const desktopApp = () => !!(S.desktop && S.desktop.notification);
export const remPrefs = () => Object.assign({ meal: true, water: true }, S.settings.reminders || {});
export const setRemPref = (k, v) => saveSettings({ reminders: Object.assign(remPrefs(), { [k]: !!v }) });

let notifState = "unknown";
export const notifPermission = () => notifState;

export async function refreshPermission() {
  if (!desktopApp()) return;
  try {
    notifState = await S.desktop.permissions.state("notifications");
  } catch (e) {
    notifState = "unavailable";
  }
  invalidate();
}

/** Ask for notification permission. Must be called from a click. */
export async function enableNotifications() {
  if (!desktopApp()) return;
  try {
    const r = await S.desktop.permissions.request(["notifications"]);
    notifState = (r && r.notifications) || notifState;
    if (notifState === "granted") {
      await S.desktop.notification.show({ body: $t("Hatırlatıcılar açık. Öğünlerden 30 dakika önce ve su gerisinde kalınca haber vereceğim.") });
    }
  } catch (e) {
    notifState = String((e && e.message) || "").startsWith("EPERM") ? "denied" : notifState;
  }
  invalidate();
}
export async function managePermissions() {
  try {
    await S.desktop.permissions.manage();
  } catch (e) {
    /* needs a click; the button provides one */
  }
  refreshPermission();
}

export async function installState() {
  try {
    return S.desktop && S.desktop.install ? await S.desktop.install.state() : "unavailable";
  } catch (e) {
    return "unavailable";
  }
}
export async function requestInstall() {
  try {
    const r = await S.desktop.install.request();
    if (r === "installed") toast($t("Kurulum başladı. Uygulama ayrı bir pencerede açılacak."));
    else if (r === "failed") toast($t("Kurulum tamamlanamadı."), { kind: "error" });
  } catch (e) {
    toast($t("Kurulum başlatılamadı."), { kind: "error" });
  }
}

/* ---------- reminder loop ---------- */

function sentMap() {
  try {
    const m = JSON.parse(lsGet("nnd-rem", "{}")) || {};
    const t = today();
    Object.keys(m).forEach((k) => {
      if (!k.startsWith(t)) delete m[k];
    });
    return m;
  } catch (e) {
    return {};
  }
}
function markSent(m, k) {
  m[k] = Date.now();
  lsSet("nnd-rem", JSON.stringify(m));
}

async function notify(body) {
  try {
    await S.desktop.notification.show({ body: String(body).slice(0, 300) });
    return true;
  } catch (e) {
    if (String((e && e.message) || "").startsWith("EPERM")) notifState = "denied";
    return false;
  }
}

async function tick() {
  if (!desktopApp() || notifState !== "granted" || !S.loaded.meals) return;
  const t = today(),
    nowM = nowMin(),
    pr = remPrefs(),
    sent = sentMap();
  if (pr.meal) {
    const ms = N.mealsFor(t),
      en = N.dayEntries(t),
      sh = N.shiftedTimes(t);
    for (const m of ms) {
      if (en[m.id]) continue;
      const at = toMin(sh[m.id].shown);
      const k = `${t}|meal|${m.id}`;
      if (!sent[k] && nowM >= at - 30 && nowM < at) {
        if (await notify($t("{meal} {time}'da ({min} dk sonra). Seçenekler: {opts}.", { meal: N.mealName(m), time: sh[m.id].shown, min: at - nowM, opts: m.options.map((o) => o.label).join(", ") }))) markSent(sent, k);
        break;
      }
    }
  }
  if (pr.water && nowM >= 600 && nowM <= 1260) {
    const x = N.intakeOf(t),
      w = x.water || 0,
      due = N.waterDue(t, nowM),
      tg = N.waterTarget(t);
    const slot = Math.floor(nowM / 90);
    const k = `${t}|water|${slot}`;
    if (w < tg && due - w >= 0.5 && !sent[k]) {
      if (await notify($t("Su: {w} / {tg} L. Bu saate kadar yaklaşık {due} L hedefleniyor; bir bardak iyi gelir.", { w: n2(w), tg: n1(tg), due: n2(due) }))) markSent(sent, k);
    }
  }
}

let started = false;
export function startReminders() {
  if (started || !desktopApp()) return;
  started = true;
  refreshPermission();
  setInterval(tick, 60000);
  setTimeout(tick, 5000);
}
