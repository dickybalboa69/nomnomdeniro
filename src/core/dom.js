// Safe HTML templating and a small DOM morph.
//
// Every view is a pure function of state that returns HTML built with the `html` tag,
// which escapes interpolated values unless they are already safe HTML. `morph` then
// patches the live DOM toward that markup instead of replacing it, so focus, scroll,
// running CSS transitions and element identity survive re-renders.

class Safe {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Mark a trusted string as HTML. Never pass user or database text here. */
export const raw = (s) => new Safe(String(s ?? ""));

function enc(v) {
  if (v == null) return "";
  // Booleans print as "true"/"false" so aria-pressed="${on}" works; use a ternary
  // (cond ? html`…` : "") to render nothing.
  if (v === true || v === false) return String(v);
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(enc).join("");
  return esc(v);
}

/** Tagged template: interpolations are escaped; nested html`` and arrays pass through. */
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += enc(vals[i]) + strings[i + 1];
  return new Safe(out);
}

/** Join class names, skipping falsy entries. */
export const cx = (...a) => a.filter(Boolean).join(" ");

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- morph ---------- */

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute("data-key") || n.id || null : null);

function sameKind(a, b) {
  return a.nodeType === b.nodeType && (a.nodeType !== 1 || a.tagName === b.tagName);
}

function syncAttrs(a, b) {
  for (const { name } of Array.from(a.attributes)) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of Array.from(b.attributes)) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
}

function patch(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  const tag = a.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    const focused = document.activeElement === a;
    syncAttrs(a, b);
    if (!focused) {
      const v = b.getAttribute("value") ?? (tag === "TEXTAREA" ? b.textContent : "");
      if (a.type === "checkbox" || a.type === "radio") a.checked = b.hasAttribute("checked");
      else if (tag !== "SELECT" && a.value !== v) a.value = v;
    }
    if (tag === "SELECT") patchChildren(a, b);
    if (tag === "SELECT" && !focused) {
      const sel = b.querySelector("option[selected]");
      if (sel) a.value = sel.getAttribute("value") ?? sel.textContent;
    }
    return;
  }
  // data-keep: created once from markup, then owned by imperative code (or by a running
  // CSS animation whose timing must not be rewritten). Re-key it to replace it.
  if (a.hasAttribute("data-keep")) return;
  syncAttrs(a, b);
  patchChildren(a, b);
}

function patchChildren(parent, next) {
  const keyed = new Map();
  for (let c = parent.firstChild; c; c = c.nextSibling) {
    const k = keyOf(c);
    if (k) keyed.set(k, c);
  }
  let cur = parent.firstChild;
  let nx = next.firstChild;
  while (nx) {
    const after = nx.nextSibling;
    const k = keyOf(nx);
    let match = null;
    if (k) {
      match = keyed.get(k) || null;
      if (match && !sameKind(match, nx)) match = null;
      if (match) {
        keyed.delete(k);
        if (match !== cur) parent.insertBefore(match, cur);
      }
    } else if (cur && !keyOf(cur) && sameKind(cur, nx)) {
      match = cur;
    }
    if (match) {
      patch(match, nx);
      cur = match.nextSibling;
    } else {
      parent.insertBefore(nx, cur);
    }
    nx = after;
  }
  while (cur) {
    const n = cur.nextSibling;
    parent.removeChild(cur);
    cur = n;
  }
}

/** Patch `el`'s children toward `markup` (string or html``). */
export function morph(el, markup) {
  const tpl = document.createElement("template");
  tpl.innerHTML = String(markup);
  patchChildren(el, tpl.content);
}
