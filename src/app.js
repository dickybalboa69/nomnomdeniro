// Nomnomdeniro — entry point.
// Wires the shell (tab bar, sheets, toasts), registers every screen, connects to the
// artifact runtime and starts the render loop.

import { S, invalidate } from "./core/state.js";
import { html } from "./core/dom.js";
import { setChrome, registerActions, registerInputs, start, TABS, tabOf, reducedMotion } from "./core/render.js";
import { connect, allLoaded, isLoaded } from "./core/db.js";
import { icon } from "./ui/icons.js";
import { sheetView } from "./ui/sheet.js";
import { toastsView, undoToast, dismiss } from "./ui/toast.js";
import { initTheme, applyTheme } from "./domain/system.js";
import "./ui/ticker.js";
import { IS_ANDROID } from "./platform/target.js";
import { $t, $tk, initLang } from "./core/i18n.js";

import "./screens/today.js";
import "./screens/nutrition.js";
import "./screens/training.js";
import "./screens/progress.js";
import "./screens/life.js";
import "./screens/assistant.js";
import "./screens/more.js";

const TAB_DEF = {
  bugun: [$tk("Bugün"), "today"],
  beslenme: [$tk("Beslenme"), "food"],
  antrenman: [$tk("Antrenman"), "train"],
  ilerleme: [$tk("İlerleme"), "progress"],
  daha: [$tk("Daha"), "more"],
};

function tabsView() {
  const cur = tabOf(S.route.v);
  return html`<nav class="tabbar-in" aria-label="${$t("Bölümler")}">
    ${TABS.map((k) => {
      const [label, ic] = TAB_DEF[k];
      return html`<a class="tab" href="#${k}" data-key="tab-${k}" ${cur === k ? html`aria-current="page"` : ""}>
        <span class="tab-ic">${icon(ic, 24)}${k === "antrenman" && S.cur ? html`<i class="tab-live"></i>` : ""}</span>
        <span class="tab-label">${$t(label)}</span>
      </a>`;
    })}
  </nav>`;
}

setChrome({ tabs: tabsView, sheet: sheetView, toasts: toastsView });

registerActions({
  toastUndo(el) {
    undoToast(+el.dataset.id);
  },
  toastClose(el) {
    dismiss(+el.dataset.id);
  },
});

registerInputs({
  /** Generic form binding: writes into the open sheet's form, else into S.ui.forms.main. */
  form(el) {
    const inSheet = el.closest("#sheet") && S.sheet;
    const F = inSheet ? S.sheet.form || (S.sheet.form = {}) : S.ui.forms.main || (S.ui.forms.main = {});
    F[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value;
    if (el.hasAttribute("data-live")) invalidate();
  },
});

/* ---------- splash ---------- */

function splash() {
  let seen = false;
  try {
    seen = sessionStorage.getItem("nnd-splash") === "1";
    sessionStorage.setItem("nnd-splash", "1");
  } catch (e) {
    /* ignore */
  }
  // On Android the system splash (app icon) already covers start-up.
  if (seen || reducedMotion() || IS_ANDROID) return;
  const el = document.createElement("div");
  el.className = "splash";
  el.innerHTML = `<div class="splash-mark">
      <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="sp-track" cx="60" cy="60" r="46"></circle><circle class="sp-arc" cx="60" cy="60" r="46" pathLength="100" transform="rotate(-90 60 60)"></circle><circle class="sp-dot" cx="60" cy="14" r="4"></circle></svg>
      <div class="splash-word">nomnom<span>deniro</span></div>
    </div>`;
  document.body.appendChild(el);
  const t0 = performance.now();
  let gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    el.classList.add("is-out");
    setTimeout(() => el.remove(), 420);
  };
  el.addEventListener("click", done);
  const check = () => {
    const dt = performance.now() - t0;
    if ((dt > 850 && (isLoaded("plans", "meals", "intake", "settings", "workouts") || S.dbState === "none")) || dt > 1800) done();
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}

/* ---------- boot ---------- */

function boot() {
  initLang();
  initTheme();
  try {
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  } catch (e) {
    /* older browsers */
  }
  splash();
  start();
  connect();
  const iv = setInterval(() => {
    if (allLoaded()) clearInterval(iv);
  }, 1000);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
