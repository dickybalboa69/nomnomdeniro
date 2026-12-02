// Android platform layer. Imported before app.js in the Android build: it installs a local
// stand-in for the artifact runtime (window.claude.use), so the app runs fully offline with
// its data on the phone, and wires native pieces: back button, resume, reminders, haptics,
// system bar colours, sharing backups, and an automatic backup file for Android Auto Backup.

import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { SplashScreen } from "@capacitor/splash-screen";
import { LocalDB } from "./localdb.js";
import * as notify from "./notify.js";
import { S, invalidate } from "../core/state.js";
import { closeSheet } from "../ui/sheet.js";
import { $t } from "../core/i18n.js";

const native = Capacitor.isNativePlatform();
const db = new LocalDB();
const BACKUP = "nnd-yedek.json";

/* ---------- runtime stand-in ---------- */

async function blobText(data) {
  if (typeof data === "string") return data;
  if (data instanceof Blob) return data.text();
  return new TextDecoder().decode(data);
}

const downloads = {
  async save({ filename, data }) {
    const text = await blobText(data);
    if (!native) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return { status: "saved" };
    }
    const r = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ title: filename, files: [r.uri], dialogTitle: $t("Yedeği kaydet ya da gönder") });
    } catch (e) {
      const err = new Error("declined");
      err.code = "declined";
      throw err;
    }
    return { status: "saved" };
  },
};

window.claude = {
  use: async (name) => {
    if (name === "db") {
      await db.ready;
      return db;
    }
    if (name === "downloads") return downloads;
    return null;
  },
};

/* ---------- automatic backup file (restored on reinstall via Android Auto Backup) ---------- */

let snapT = 0;
async function writeSnapshot() {
  if (!native || !db.size) return;
  try {
    const body = JSON.stringify({ nnd: "snapshot", v: 1, savedAt: new Date().toISOString(), docs: db.dump() });
    await Filesystem.writeFile({ path: BACKUP + ".tmp", data: body, directory: Directory.Data, encoding: Encoding.UTF8 });
    await Filesystem.rename({ from: BACKUP + ".tmp", to: BACKUP, directory: Directory.Data, toDirectory: Directory.Data });
  } catch (e) {
    console.warn("Yedek dosyası yazılamadı", e);
  }
}
const snapSoon = () => {
  clearTimeout(snapT);
  snapT = setTimeout(writeSnapshot, 15000);
};

async function restoreIfEmpty() {
  await db.ready;
  if (!native || db.size) return;
  try {
    const r = await Filesystem.readFile({ path: BACKUP, directory: Directory.Data, encoding: Encoding.UTF8 });
    const j = JSON.parse(r.data);
    if (j && j.nnd === "snapshot" && j.docs && Object.keys(j.docs).length) await db.bulk(j.docs, { replace: true });
  } catch (e) {
    /* no backup yet: first run */
  }
}

/* ---------- native wiring ---------- */

function go(route) {
  location.hash = route;
}

export function setBarsDark(dark) {
  if (!native) return;
  try {
    SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
  } catch (e) {
    /* older runtime */
  }
}

window.__nnd = {
  platform: "android",
  native,
  db,
  notify,
  setBarsDark,
  haptic(ms) {
    if (!native) return false;
    Haptics.impact({ style: ms >= 14 ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {});
    return true;
  },
};

restoreIfEmpty().then(() => {
  db.onChange(() => {
    snapSoon();
    notify.schedule();
  });
});

if (native) {
  App.addListener("backButton", () => {
    if (S.sheet) return closeSheet();
    const h = location.hash.replace(/^#/, "");
    if (h.includes("/")) return history.back();
    if (h && h !== "bugun") return go("bugun");
    App.minimizeApp().catch(() => App.exitApp());
  });
  App.addListener("resume", () => {
    invalidate();
    notify.refreshState().then(() => notify.schedule());
  });
  App.addListener("pause", () => {
    clearTimeout(snapT);
    writeSnapshot();
  });
  notify.onTap(go);
  notify.refreshState().then(() => notify.schedule());
  setTimeout(() => SplashScreen.hide().catch(() => {}), 150);
}
