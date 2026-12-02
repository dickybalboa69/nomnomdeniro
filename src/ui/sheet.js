// Bottom sheets: one at a time, opened with openSheet(type, props).
// The sheet slides up on a spring, can be dragged down to dismiss, and closes with Esc
// or a tap on the scrim. Content comes from a registered renderer per type.

import { S, invalidate } from "../core/state.js";
import { html } from "../core/dom.js";
import { registerActions, afterRender, reducedMotion, haptic } from "../core/render.js";
import { icon } from "./icons.js";
import { $t } from "../core/i18n.js";

const sheets = {};
export const registerSheet = (type, def) => (sheets[type] = def);

let lastFocus = null;
let closeTimer = 0;

export function openSheet(type, props = {}) {
  clearTimeout(closeTimer);
  if (!S.sheet) lastFocus = document.activeElement;
  S.sheet = Object.assign({ type }, props);
  S.sheetState = "opening";
  invalidate();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (S.sheet && S.sheetState === "opening") {
        S.sheetState = "open";
        invalidate();
      }
    })
  );
}

/** Update props of the open sheet without re-animating it. */
export function patchSheet(props) {
  if (!S.sheet) return;
  Object.assign(S.sheet, props);
  invalidate();
}

export function closeSheet() {
  if (!S.sheet || S.sheetState === "closing") return;
  const def = sheets[S.sheet.type];
  if (def && def.onClose) def.onClose(S.sheet);
  S.sheetState = "closing";
  invalidate();
  closeTimer = setTimeout(
    () => {
      S.sheet = null;
      S.sheetState = "closed";
      invalidate();
      try {
        if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
      } catch (e) {
        /* focus restore is best-effort */
      }
    },
    reducedMotion() ? 0 : 240
  );
}

export function sheetView() {
  const sh = S.sheet;
  if (!sh) return "";
  const def = sheets[sh.type];
  if (!def) return "";
  const title = typeof def.title === "function" ? def.title(sh) : def.title || "";
  const body = def.render(sh);
  const st = S.sheetState === "open" ? "open" : S.sheetState === "closing" ? "closing" : "opening";
  return html`<div class="sheet-root" data-state="${st}" data-key="sheet-${sh.type}">
    <div class="scrim" data-a="sheetClose"></div>
    <section class="sheet ${def.tall ? "is-tall" : ""}" role="dialog" aria-modal="true" aria-label="${title}" tabindex="-1">
      <div class="sheet-head" data-drag="sheet">
        <div class="grip" aria-hidden="true"></div>
        <div class="sheet-title-row">
          <h2 class="sheet-title">${title}</h2>
          <button class="icon-btn" data-a="sheetClose" aria-label="${$t("Kapat")}">${icon("x", 20)}</button>
        </div>
      </div>
      <div class="sheet-body">${body}</div>
    </section>
  </div>`;
}

registerActions({
  sheetClose: () => closeSheet(),
});

/* ---------- drag to dismiss ---------- */

let drag = null;

function onDown(e) {
  const h = e.target.closest('[data-drag="sheet"]');
  if (!h || e.target.closest("button")) return;
  const sheet = h.closest(".sheet");
  if (!sheet) return;
  drag = { y0: e.clientY, t0: performance.now(), dy: 0, v: 0, lastY: e.clientY, lastT: performance.now(), sheet };
  sheet.style.transition = "none";
  try {
    h.setPointerCapture(e.pointerId);
  } catch (err) {
    /* capture is optional */
  }
}
function onMove(e) {
  if (!drag) return;
  const now = performance.now();
  const dy = e.clientY - drag.y0;
  // Resist upward drags; follow downward ones 1:1.
  drag.dy = dy < 0 ? dy / 4 : dy;
  drag.v = (e.clientY - drag.lastY) / Math.max(1, now - drag.lastT);
  drag.lastY = e.clientY;
  drag.lastT = now;
  drag.sheet.style.transform = `translateY(${drag.dy}px)`;
}
function onUp() {
  if (!drag) return;
  const { sheet, dy, v } = drag;
  drag = null;
  sheet.style.transition = "";
  if (dy > 110 || (v > 0.5 && dy > 24)) {
    haptic(6);
    sheet.style.transform = "";
    closeSheet();
  } else {
    sheet.style.transform = "";
  }
}
document.addEventListener("pointerdown", onDown);
document.addEventListener("pointermove", onMove, { passive: true });
document.addEventListener("pointerup", onUp);
document.addEventListener("pointercancel", onUp);

// Move focus into a freshly opened sheet (first [autofocus] field, else the sheet itself).
let focusedFor = null;
afterRender(() => {
  if (!S.sheet) {
    focusedFor = null;
    return;
  }
  if (focusedFor === S.sheet) return;
  focusedFor = S.sheet;
  const root = document.querySelector("#sheet .sheet");
  if (!root) return;
  const f = root.querySelector("[autofocus]");
  setTimeout(() => {
    try {
      (f || root).focus({ preventScroll: true });
    } catch (e) {
      /* ignore */
    }
  }, 60);
});
