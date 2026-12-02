// Calendar events and periods (trips, leave), optionally mirrored to Google Calendar via MCP.
// A period can switch off work ("noWork"), training ("noTrain") or mark the user as away.

import { S, invalidate, lsGet, lsSet } from "../core/state.js";
import { writeDoc, delDoc } from "../core/db.js";
import { clone, fd, pd, TR_DAY_S, addDays, toMin, fromMin, today } from "../core/time.js";
import { toast } from "../ui/toast.js";
import { $t } from "../core/i18n.js";

export const calIn = (e, d) => e.start <= d && (e.end || e.start) >= d;
export const calOn = (d) => S.cal.filter((e) => calIn(e, d));
export const calFlag = (d, f) => S.cal.some((e) => e[f] && calIn(e, d));
export const calName = (d, f) => {
  const e = S.cal.find((e) => e[f] && calIn(e, d));
  return e ? e.title : "";
};
export const calMulti = (e) => !!(e.end && e.end !== e.start);
export const calRange = (e) =>
  calMulti(e)
    ? fd(e.start) + " – " + fd(e.end)
    : TR_DAY_S[pd(e.start).getDay()] + " " + fd(e.start) + (e.time ? " · " + e.time : "");
export const calFlags = (e) =>
  [e.away ? $t("Şehir dışı") : "", e.noWork ? $t("Mesai yok") : "", e.noTrain ? $t("Antrenman yok") : ""].filter(Boolean);

/** Upcoming events (end ≥ today) sorted by start, then past ones newest first. */
export function calLists() {
  const t = today();
  const up = S.cal.filter((e) => (e.end || e.start) >= t).sort((a, b) => (a.start + (a.time || "") < b.start + (b.time || "") ? -1 : 1));
  const past = S.cal.filter((e) => (e.end || e.start) < t).sort((a, b) => (a.start < b.start ? 1 : -1));
  return { up, past };
}

export const gcalDefault = () => lsGet("nnd-gcal", "0") === "1";

function gcalIdOf(r) {
  const p = r && r.payload;
  if (p && typeof p === "object") return String(p.id || p.eventId || (p.event && p.event.id) || "");
  if (typeof p === "string") {
    const m = p.match(/"(?:id|eventId)"\s*:\s*"([^"]+)"/);
    return m ? m[1] : "";
  }
  return "";
}

function gcalErr(e) {
  const c = e && e.code;
  if (c === "approval_required")
    return $t("Google Takvim onayı verilmedi ya da bu görünümde sorulamadı; etkinlik yalnızca uygulamaya kaydedildi.");
  if (c === "not_in_manifest" || c === "consent_required" || c === "not_granted" || c === "blocked_by_policy")
    return $t("Bu uygulamanın Google Takvim'e yazmasına izin verilmemiş; etkinlik yalnızca uygulamaya kaydedildi.");
  if (c === "needs_reauth" || c === "server_not_connected" || c === "selection_required")
    return $t("Google Takvim bağlantısı çalışmıyor. claude.ai'da Bağlayıcılar bölümünden yeniden bağla; etkinlik uygulamada duruyor.");
  if (c === "tool_error") return $t("Google Takvim etkinliği kabul etmedi: {msg}", { msg: String(e.message || "").slice(0, 120) });
  if (c === "server_unavailable" || c === "upstream_error")
    return $t("Google Takvim'e yazılıp yazılmadığı belli değil. Google Takvim'den kontrol et.");
  return $t("Google Takvim'e eklenemedi; etkinlik yalnızca uygulamada.");
}

async function gcalSync(id, want) {
  const e = S.cal.find((x) => x.id === id);
  if (!e || !S.mcp) return;
  const upd = (patch) => {
    const cur = S.cal.find((x) => x.id === id);
    if (!cur) return;
    Object.assign(cur, patch);
    const d = clone(cur);
    delete d.id;
    writeDoc("cal/" + id, d);
  };
  try {
    if (e.gcalId) {
      try {
        await S.mcp.callTool("Google Calendar", "delete_event", { eventId: e.gcalId, notificationLevel: "NONE" });
      } catch (x) {
        /* the copy may already be gone */
      }
      upd({ gcalId: "", gcal: false });
    }
    if (!want) {
      invalidate();
      return;
    }
    let input;
    if (!calMulti(e) && e.time) {
      const end = toMin(e.time) + 60,
        ed = end >= 1440 ? addDays(e.start, 1) : e.start;
      input = {
        summary: e.title,
        startTime: e.start + "T" + e.time + ":00",
        endTime: ed + "T" + fromMin(end) + ":00",
        overrideReminders: [{ method: "popup", minutes: 30 }],
      };
    } else
      input = {
        summary: e.title,
        allDay: true,
        startTime: e.start + "T00:00:00",
        endTime: addDays(e.end || e.start, 1) + "T00:00:00",
      };
    const r = await S.mcp.callTool("Google Calendar", "create_event", input);
    upd({ gcal: true, gcalId: gcalIdOf(r) });
    toast("Google Takvim'e eklendi.");
  } catch (err) {
    toast(gcalErr(err), { kind: "error" });
  }
  invalidate();
}

/** Save an event from a form draft. Returns an error message or null. */
export function saveEvent(M) {
  const title = String(M.title || "").trim();
  if (!title || !M.start) return $t("Başlık ve başlangıç tarihi gir.");
  if (M.end && M.end < M.start) return $t("Bitiş tarihi başlangıçtan önce olamaz.");
  const old = S.cal.find((x) => x.id === M.id) || {},
    id = M.id || "e" + Date.now().toString(36);
  const d = {
    title: title.slice(0, 80),
    start: M.start,
    end: M.end || M.start,
    time: M.time || "",
    away: !!M.away,
    noWork: !!M.noWork,
    noTrain: !!M.noTrain,
    gcal: !!old.gcal,
    gcalId: old.gcalId || "",
    createdAt: old.createdAt || new Date().toISOString(),
  };
  const want = !!M.gcal;
  S.cal = S.cal.filter((x) => x.id !== id).concat([Object.assign({ id }, d)]);
  writeDoc("cal/" + id, d);
  invalidate();
  if (S.mcp && (want || old.gcalId || old.gcal)) {
    lsSet("nnd-gcal", want ? "1" : "0");
    gcalSync(id, want);
  }
  return null;
}

export function deleteEvent(id) {
  const e = S.cal.find((x) => x.id === id);
  S.cal = S.cal.filter((x) => x.id !== id);
  delDoc("cal/" + id);
  invalidate();
  if (e && e.gcalId && S.mcp)
    S.mcp
      .callTool("Google Calendar", "delete_event", { eventId: e.gcalId, notificationLevel: "NONE" })
      .catch(() => toast($t("Google Takvim'deki kopya silinemedi; oradan elle silebilirsin."), { kind: "error" }));
  return e;
}

/** Re-create a deleted event (Undo). The Google copy is not restored. */
export function restoreEvent(e) {
  if (!e) return;
  const d = clone(e);
  delete d.id;
  d.gcal = false;
  d.gcalId = "";
  S.cal = S.cal.concat([Object.assign({ id: e.id }, d)]);
  writeDoc("cal/" + e.id, d);
  invalidate();
}
