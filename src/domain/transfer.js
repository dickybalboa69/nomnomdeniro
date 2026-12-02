// Moving data in and out: full backups (the "Verilerimi indir" / "Yedeği paylaş" file) and
// update packs (written by hand, with tools/make-update.mjs, or by an AI assistant from a
// dietitian's list; the format is in README.md).
//
// Update pack:  { "nnd": "update", "v": 1, "created": "YYYY-MM-DD", "note": "…",
//                 "docs": { "plans/2026-12-06": {…}, "measurements/2026-12-06": {…} },
//                 "remove": ["path", …] }
// Backup:       { "app": "Nomnomdeniro", "version": "6.x", "programs": [{id,…}], …,
//                 "settings": {…}, "chat": [messages] }

import { S, invalidate } from "../core/state.js";
import { writeDoc, delDoc } from "../core/db.js";
import { fd, n1 } from "../core/time.js";
import { $t, $tk } from "../core/i18n.js";

export const COLLS = ["programs", "plans", "measurements", "workouts", "meals", "intake", "sleep", "work", "wprojects", "wtasks", "people", "meets", "ideas", "cal", "settings", "chat"];
const ID_OK = /^[A-Za-z0-9._-]{1,80}$/;

function validPath(p) {
  const [c, id, extra] = String(p).split("/");
  return COLLS.includes(c) && ID_OK.test(id || "") && extra === undefined;
}

function strip(o) {
  const d = Object.assign({}, o);
  delete d.id;
  return d;
}

/** Parse pasted or picked text. Returns { kind: "update"|"backup", docs, remove, note, created } or { error }. */
export function parseTransfer(text) {
  let j;
  try {
    j = JSON.parse(String(text || "").trim());
  } catch (e) {
    return { error: $t("Bu bir Nomnomdeniro dosyası ya da kodu değil (JSON okunamadı).") };
  }
  if (!j || typeof j !== "object") return { error: $t("Dosya boş görünüyor.") };
  if (j.nnd === "update") {
    const docs = {};
    for (const [p, d] of Object.entries(j.docs || {})) {
      if (!validPath(p) || !d || typeof d !== "object") return { error: $t("Güncellemede geçersiz bir kayıt var: {p}", { p }) };
      docs[p] = strip(d);
    }
    const remove = (Array.isArray(j.remove) ? j.remove : []).filter(validPath);
    if (!Object.keys(docs).length && !remove.length) return { error: $t("Güncellemenin içi boş.") };
    return { kind: "update", docs, remove, note: String(j.note || "").slice(0, 300), created: j.created || "" };
  }
  if (j.app === "Nomnomdeniro" || COLLS.some((c) => Array.isArray(j[c]))) {
    const docs = {};
    COLLS.forEach((c) => {
      if (c === "settings") {
        if (j.settings && typeof j.settings === "object") docs["settings/main"] = strip(j.settings);
        return;
      }
      if (c === "chat") {
        if (Array.isArray(j.chat)) docs["chat/main"] = { messages: j.chat.slice(-40), updatedAt: j.exportedAt || new Date().toISOString() };
        return;
      }
      (Array.isArray(j[c]) ? j[c] : []).forEach((x) => {
        const id = x && (x.id || x.date);
        if (!id || !ID_OK.test(String(id))) return;
        docs[c + "/" + id] = strip(x);
      });
    });
    if (!Object.keys(docs).length) return { error: $t("Yedekte kayıt bulunamadı.") };
    return { kind: "backup", docs, remove: [], note: j.exportedAt ? $t("Yedek tarihi: {date}", { date: fd(String(j.exportedAt).slice(0, 10)) }) : "", created: j.exportedAt || "" };
  }
  return { error: $t("Bu dosyayı tanıyamadım. Nomnomdeniro yedeği ya da güncelleme paketi olmalı.") };
}

const LABEL = {
  plans: $tk("Beslenme listesi"),
  measurements: $tk("Ölçüm"),
  workouts: $tk("Antrenman"),
  meals: $tk("Öğün günü"),
  intake: $tk("İçecek günü"),
  sleep: $tk("Uyku kaydı"),
  work: $tk("Mesai günü"),
  wtasks: $tk("İş"),
  wprojects: $tk("Proje"),
  meets: $tk("Buluşma"),
  people: $tk("Kişi"),
  ideas: $tk("Fikir"),
  cal: $tk("Takvim etkinliği"),
  programs: $tk("Antrenman programı"),
};

/** Human summary lines for the confirmation sheet. */
export function summarize(t) {
  const counts = {};
  Object.keys(t.docs).forEach((p) => {
    const c = p.split("/")[0];
    counts[c] = (counts[c] || 0) + 1;
  });
  const lines = [];
  Object.entries(t.docs).forEach(([p, d]) => {
    if (t.kind !== "update") return;
    if (p.startsWith("plans/")) lines.push($t("Yeni liste: {title} ({date} tarihinden itibaren)", { title: d.title || $t("Beslenme planı"), date: fd(d.validFrom || p.slice(6)) }));
    if (p.startsWith("measurements/") && d.weight) lines.push($t("Ölçüm {date}: {kg} kg", { date: fd(d.date || p.slice(13)), kg: n1(d.weight) }));
    if (p.startsWith("programs/")) lines.push($t("Antrenman programı güncelleniyor"));
  });
  Object.entries(counts).forEach(([c, n]) => {
    if (t.kind === "update" && (c === "plans" || c === "measurements" || c === "programs")) return;
    if (LABEL[c]) lines.push($t(LABEL[c]) + ": " + n);
  });
  if (t.remove && t.remove.length) lines.push($t("{n} kayıt kaldırılacak", { n: t.remove.length }));
  return lines;
}

/** How many documents this device already has (to decide between merge and replace). */
export function localCount() {
  return S.db && typeof S.db.size === "number" ? S.db.size : 0;
}

/** Apply a parsed transfer. mode: "merge" | "replace". */
export async function applyTransfer(t, mode = "merge") {
  if (S.db && typeof S.db.bulk === "function") {
    const replace = t.kind === "backup" && mode === "replace";
    await S.db.bulk(t.docs, { replace });
    for (const p of t.remove || []) await S.db.remove(p);
  } else {
    for (const [p, d] of Object.entries(t.docs)) await writeDoc(p, d);
    for (const p of t.remove || []) await delDoc(p);
  }
  invalidate();
}
