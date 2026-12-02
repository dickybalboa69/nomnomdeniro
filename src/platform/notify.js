// Phone reminders for the Android build (local notifications, no internet needed).
//
// Whenever the data changes or the app comes back to the foreground, the next few days of
// reminders are rebuilt from scratch:
//   - each planned meal not yet marked: 30 minutes before its (shifted) time;
//   - water: today at the first moment you fall 0.5 L behind the 09:00–21:00 pace, and on the
//     next days at 11:00 and 15:00 (logging water opens the app, which recalculates them).
// Preferences reuse settings.reminders ({ meal, water }).

import { LocalNotifications } from "@capacitor/local-notifications";
import { S } from "../core/state.js";
import { today, addDays, toMin, nowMin, n1, n2, fromMin } from "../core/time.js";
import * as N from "../domain/nutrition.js";
import { calFlag } from "../domain/calendar.js";
import { $t } from "../core/i18n.js";

const DAYS = 3;
const ID_BASE = 7000;
let state = "unknown";
let exact = false;
let timer = 0;

export const notifState = () => state;
export const exactOn = () => exact;

export async function refreshState() {
  try {
    const p = await LocalNotifications.checkPermissions();
    state = p.display; // granted | denied | prompt | prompt-with-rationale
  } catch (e) {
    state = "unavailable";
  }
  try {
    // Exact alarms are optional: without them Android may deliver a reminder a few minutes
    // late. Never request them implicitly (the plugin would open a settings screen).
    const x = await LocalNotifications.checkExactNotificationSetting();
    exact = x.exact_alarm === "granted";
  } catch (e) {
    exact = false;
  }
  return state;
}

/** Open Android's "Alarms & reminders" screen (call from a tap). */
export async function requestExact() {
  try {
    const x = await LocalNotifications.changeExactNotificationSetting();
    exact = x.exact_alarm === "granted";
  } catch (e) {
    /* unavailable on this Android version */
  }
  schedule();
  return exact;
}

/** Ask for permission (call from a tap). */
export async function requestPermission() {
  try {
    const p = await LocalNotifications.requestPermissions();
    state = p.display;
  } catch (e) {
    state = "unavailable";
  }
  if (state === "granted") schedule();
  return state;
}

const prefs = () => Object.assign({ meal: true, water: true }, S.settings.reminders || {});

function at(date, min) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60, 0, 0);
}

function build() {
  const out = [];
  const t = today(),
    nowM = nowMin(),
    now = Date.now() + 60000;
  const pr = prefs();
  for (let k = 0; k < DAYS; k++) {
    const d = addDays(t, k);
    if (pr.meal && N.activePlan(d)) {
      const en = N.dayEntries(d),
        sh = N.shiftedTimes(d);
      N.mealsFor(d).forEach((m, i) => {
        if (en[m.id]) return;
        const when = at(d, toMin(sh[m.id].shown) - 30);
        if (when.getTime() <= now) return;
        out.push({
          id: ID_BASE + k * 40 + i,
          title: `${N.mealName(m)} · ${sh[m.id].shown}`,
          body: $t("30 dakika sonra. {opts}", { opts: m.options.map((o) => o.label).join($t(" ya da ")) }),
          schedule: { at: when, allowWhileIdle: true },
          extra: { route: "beslenme", date: d },
        });
      });
    }
    if (pr.water && !calFlag(d, "away")) {
      const tg = N.waterTarget(d);
      if (k === 0) {
        const w = N.intakeOf(d).water || 0;
        if (w < tg) {
          for (let m = Math.max(600, Math.ceil(nowM / 15) * 15); m <= 1260; m += 15) {
            const due = N.waterDue(d, m);
            if (due - w >= 0.5) {
              const when = at(d, m);
              if (when.getTime() > now)
                out.push({
                  id: ID_BASE + 30,
                  title: $t("Su"),
                  body: $t("{w} / {tg} L. Bu saate kadar yaklaşık {due} L hedefleniyor.", { w: n2(w), tg: n1(tg), due: n2(due) }),
                  schedule: { at: when, allowWhileIdle: true },
                  extra: { route: "bugun" },
                });
              break;
            }
          }
        }
      } else {
        [660, 900].forEach((m, j) =>
          out.push({
            id: ID_BASE + k * 40 + 30 + j,
            title: $t("Su"),
            body: m === 660 ? $t("Günün ilk yarım litresi. Hedef {tg} L.", { tg: n1(tg) }) : $t("Öğleden sonra su molası. Hedef {tg} L.", { tg: n1(tg) }),
            schedule: { at: at(d, m), allowWhileIdle: true },
            extra: { route: "bugun" },
          })
        );
      }
    }
  }
  return out;
}

async function run() {
  if (state !== "granted" || !S.loaded.plans || !S.loaded.meals || !S.loaded.intake) return;
  try {
    const pend = await LocalNotifications.getPending();
    const ours = (pend.notifications || []).filter((n) => n.id >= ID_BASE && n.id < ID_BASE + DAYS * 40 + 40);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
    const list = build();
    if (list.length)
      await LocalNotifications.schedule({
        notifications: list.map((n) => Object.assign({ smallIcon: "ic_stat_nnd", iconColor: "#F2542D", isExactNotification: exact }, n)),
      });
  } catch (e) {
    console.warn("Bildirimler planlanamadı", e);
  }
}

/** Debounced rebuild of all pending reminders. */
export function schedule() {
  clearTimeout(timer);
  timer = setTimeout(run, 1500);
}

export function onTap(go) {
  LocalNotifications.addListener("localNotificationActionPerformed", (a) => {
    const r = a && a.notification && a.notification.extra && a.notification.extra.route;
    if (r) go(r);
  }).catch(() => {});
}

void fromMin;
