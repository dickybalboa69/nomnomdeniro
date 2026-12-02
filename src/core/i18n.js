// Interface language. Turkish is the source language: every user-facing string is written in
// Turkish in the code and wrapped in $t(). Other languages map the Turkish text to a translation
// (src/i18n/<lang>.js). A missing translation falls back to the Turkish text.
//
//   $t("Kaydet")                          → "Save"
//   $t("Son kayıt {n} gün önce.", { n })  → placeholders in {braces}
//   $tk("Plana uygun")                    → marks a constant for translation; translate on display with $t()
//
// A translation can be a function of the placeholder values (for plurals):
//   "{n} gün": (v) => (v.n === 1 ? "1 day" : v.n + " days")
// npm test checks that every $t()/$tk() key has an English entry. ($ keeps the names clear of
// the many local variables called t.)

import EN from "../i18n/en.js";

export const LANGS = [
  ["auto", "Otomatik"],
  ["tr", "Türkçe"],
  ["en", "English"],
];
const DICTS = { en: EN };
const KEY = "nnd-lang";

let lang = "tr";
let dict = null;

function stored() {
  try {
    const v = localStorage.getItem(KEY);
    return v === "tr" || v === "en" ? v : "auto";
  } catch (e) {
    return "auto";
  }
}
function detect() {
  try {
    const ls = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "tr"]).map((x) =>
      String(x).toLowerCase()
    );
    return ls[0].startsWith("tr") ? "tr" : "en";
  } catch (e) {
    return "tr";
  }
}

/** The saved choice: "auto", "tr" or "en". */
export const langPref = () => stored();
/** The language in use: "tr" or "en". */
export const getLang = () => lang;

export function setLang(l) {
  lang = l === "en" ? "en" : "tr";
  dict = DICTS[lang] || null;
  try {
    document.documentElement.lang = lang;
  } catch (e) {
    /* no DOM in tests */
  }
}
/** Save a choice ("auto" | "tr" | "en") and apply it. */
export function setLangPref(p) {
  try {
    if (p === "tr" || p === "en") localStorage.setItem(KEY, p);
    else localStorage.removeItem(KEY);
  } catch (e) {
    /* storage may be unavailable */
  }
  setLang(p === "tr" || p === "en" ? p : detect());
}
/** Apply the saved choice at start-up. */
export function initLang() {
  const p = stored();
  setLang(p === "auto" ? detect() : p);
}

const fill = (s, v) => (v ? String(s).replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m)) : s);

export function $t(s, v) {
  const x = dict ? dict[s] : undefined;
  if (typeof x === "function") return x(v || {});
  return fill(x === undefined ? s : x, v);
}
/** Marks a Turkish constant for translation (identity); display it with $t(). */
export const $tk = (s) => s;
/** "Bu ay" style lookup for any text that may or may not be a known key (data written by the app). */
export const tOr = (s) => (dict && typeof dict[s] === "string" ? dict[s] : s);
