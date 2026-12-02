// Render loop, router and event delegation.
//
// - invalidate() schedules one render per animation frame.
// - Screens register a view function per route; the active view is morphed into #view.
// - Route changes run inside a same-document View Transition where supported.
// - Clicks on [data-a] dispatch to registered actions; inputs on [data-in] to input handlers.

import { S, setInvalidator } from "./state.js";
import { morph, $ } from "./dom.js";
import { $t } from "./i18n.js";

const views = {};
const actions = {};
const inputs = {};
const after = [];
let tabsView = () => "";
let sheetView = () => "";
let toastView = () => "";

export const registerView = (name, fn) => (views[name] = fn);
export const registerActions = (o) => Object.assign(actions, o);
export const registerInputs = (o) => Object.assign(inputs, o);
export const afterRender = (fn) => after.push(fn);
export const setChrome = (o) => {
  if (o.tabs) tabsView = o.tabs;
  if (o.sheet) sheetView = o.sheet;
  if (o.toasts) toastView = o.toasts;
};

export const reducedMotion = () => {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
    return false;
  }
};

/* ---------- routing ---------- */

export const TABS = ["bugun", "beslenme", "antrenman", "ilerleme", "daha"];
const ALIASES = { diyet: "beslenme", sor: "asistan", genel: "ilerleme", okul: "bugun", kesfet: "bugun", saglik: "antrenman" };
export const tabOf = (v) => (TABS.includes(v) ? v : "daha");

function parseHash() {
  const h = decodeURIComponent(location.hash.replace(/^#/, ""));
  const [v0, sub = "", arg = ""] = h.split("/");
  const v = ALIASES[v0] || v0;
  return { v: views[v] ? v : "bugun", sub, arg };
}

const scrollMem = {};
const routeKey = (r) => [r.v, r.sub, r.arg].filter(Boolean).join("/");

export function go(v, sub = "", arg = "") {
  const h = "#" + [v, sub, arg].filter(Boolean).join("/");
  if (location.hash === h) {
    window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    return;
  }
  location.hash = h;
}

function onRoute() {
  const next = parseHash();
  const prev = S.route;
  if (routeKey(prev) === routeKey(next)) return;
  scrollMem[routeKey(prev)] = window.scrollY;
  const ti = TABS.indexOf(tabOf(prev.v)),
    tn = TABS.indexOf(tabOf(next.v));
  // Depth: entering a sub-route moves forward; returning moves back.
  let dir = tn > ti ? 1 : tn < ti ? -1 : next.sub && !prev.sub ? 1 : !next.sub && prev.sub ? -1 : 0;
  if (tn === ti && next.v !== prev.v) dir = TABS.includes(next.v) ? -1 : 1;
  const apply = () => {
    S.route = next;
    if (S.sheet) {
      S.sheet = null;
      S.sheetState = "closed";
    }
    renderNow();
    const y = scrollMem[routeKey(next)];
    window.scrollTo(0, dir < 0 && y ? y : 0);
  };
  transition(apply, dir);
}

export function transition(update, dir = 0) {
  if (!document.startViewTransition || reducedMotion() || document.hidden) {
    update();
    return;
  }
  const de = document.documentElement;
  de.dataset.nav = dir > 0 ? "fwd" : dir < 0 ? "back" : "fade";
  try {
    const vt = document.startViewTransition(() => {
      update();
    });
    vt.finished.finally(() => {
      delete de.dataset.nav;
    });
  } catch (e) {
    update();
  }
}

/* ---------- scheduling ---------- */

let frame = 0;
let ptrDown = false;
let pending = false;

function schedule() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (ptrDown) {
      pending = true;
      return;
    }
    renderNow();
  });
}
setInvalidator(schedule);

let rendering = false;
export function renderNow() {
  if (rendering) return;
  rendering = true;
  try {
    const view = views[S.route.v] || views.bugun;
    const main = $("#view");
    if (main && view) morph(main, view(S.route));
    const tabs = $("#tabs");
    if (tabs) morph(tabs, tabsView());
    const sh = $("#sheet");
    if (sh) morph(sh, sheetView());
    const ts = $("#toasts");
    if (ts) morph(ts, toastView());
    document.body.classList.toggle("is-immersive", !!(S.cur && S.route.v === "antrenman"));
    document.body.classList.toggle("has-sheet", !!S.sheet);
    for (const f of after) {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    }
  } catch (e) {
    console.error(e);
    const main = $("#view");
    if (main)
      main.innerHTML = `<div class="crash"><h2>${$t("Bir şey ters gitti")}</h2><p>${$t("Sayfayı yenile. Kayıtların güvende.")}</p><pre>${String(
        (e && e.message) || e
      ).replace(/[<>&]/g, "")}</pre></div>`;
  } finally {
    rendering = false;
  }
}

/* ---------- events ---------- */

function bind() {
  document.addEventListener(
    "pointerdown",
    () => {
      ptrDown = true;
    },
    true
  );
  const release = () => {
    if (!ptrDown) return;
    ptrDown = false;
    if (pending) {
      pending = false;
      // let the click handler run first
      setTimeout(schedule, 0);
    }
  };
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-a]");
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return;
    const fn = actions[el.dataset.a];
    if (!fn) return;
    if (el.tagName === "A" || el.type === "submit" || el.closest("a")) e.preventDefault();
    try {
      fn(el, e);
    } catch (err) {
      console.error(err);
    }
  });
  const onInput = (e) => {
    const el = e.target.closest("[data-in]");
    if (!el) return;
    const fn = inputs[el.dataset.in];
    if (fn) fn(el, e);
  };
  document.addEventListener("input", onInput);
  document.addEventListener("change", (e) => {
    const el = e.target.closest("[data-ch]");
    if (!el) return;
    const fn = inputs[el.dataset.ch] || actions[el.dataset.ch];
    if (fn) fn(el, e);
  });
  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (!f || !f.dataset.submit) return;
    e.preventDefault();
    const fn = actions[f.dataset.submit];
    if (fn) fn(f, e);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && S.sheet && actions.sheetClose) actions.sheetClose();
    if (e.key === "Enter" && !e.shiftKey) {
      const el = e.target.closest && e.target.closest("[data-enter]");
      if (el) {
        e.preventDefault();
        const fn = actions[el.dataset.enter];
        if (fn) fn(el, e);
      }
    }
  });
  window.addEventListener("hashchange", onRoute);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) schedule();
  });
  // Minute-level clock: relative times ("12 dk sonra") and the dial hand stay current.
  setInterval(schedule, 30000);
}

export function start() {
  S.route = parseHash();
  bind();
  renderNow();
}

export const haptic = (ms = 8) => {
  try {
    if (window.__nnd && window.__nnd.haptic && window.__nnd.haptic(ms)) return;
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch (e) {
    /* not available in every embed */
  }
};
