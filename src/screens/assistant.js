// Asistan: ask about your own records, or log things by typing (or speaking) a sentence.

import { S, invalidate } from "../core/state.js";
import { html, raw, esc } from "../core/dom.js";
import { registerView, registerActions, registerInputs, afterRender } from "../core/render.js";
import { head, seg } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import * as A from "../domain/assistant.js";
import { on } from "../domain/life.js";
import { onCapability } from "../core/db.js";
import { $t } from "../core/i18n.js";

const BACK = { href: "#daha", get label() { return $t("Daha"); } };

/** Minimal formatting for Claude's plain-text answers: **bold** and "- " bullets. */
function fmt(t) {
  const lines = String(t || "").split("\n");
  let out = "",
    inList = false;
  for (const ln of lines) {
    const b = esc(ln).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    if (/^\s*[-•]\s+/.test(ln)) {
      if (!inList) {
        out += "<ul>";
        inList = true;
      }
      out += "<li>" + b.replace(/^\s*[-•]\s+/, "") + "</li>";
    } else {
      if (inList) {
        out += "</ul>";
        inList = false;
      }
      out += b.trim() ? "<p>" + b + "</p>" : "";
    }
  }
  if (inList) out += "</ul>";
  return raw(out);
}

function view() {
  const U = S.ui;
  if (!on("asistan"))
    return html`<div class="screen">${head({ back: BACK, title: $t("Asistan") })}<div class="card"><p class="muted">${$t("Asistan kapalı. Ayarlar'dan açabilirsin.")}</p></div></div>`;
  const avail = S.sample !== null;
  const cmd = U.asstMode === "cmd" && S.sampleTools !== false;
  const msgs = S.chat || [];
  const qs = cmd ? A.QS_CMD : A.QS;
  return html`<div class="screen assistant">
    ${head({
      back: BACK,
      title: $t("Asistan"),
      action: html`<span class="row">
        ${S.tts ? html`<button type="button" class="icon-btn ${U.ttsOn ? "filled" : ""}" data-a="asstTts" aria-pressed="${!!U.ttsOn}" aria-label="${$t("Cevapları sesli oku")}">${icon("speaker", 20)}</button>` : ""}
        ${msgs.length ? html`<button type="button" class="icon-btn" data-a="asstClear" aria-label="${$t("Sohbeti temizle")}">${icon("trash", 20)}</button>` : ""}
      </span>`,
    })}
    ${S.sampleTools !== false ? seg([["ask", $t("Sor")], ["cmd", $t("Kaydet")]], cmd ? "cmd" : "ask", "asstMode") : ""}
    <p class="note mt12">${cmd ? $t("Yaz ya da söyle: “0,5 litre su içtim”, “öğle yemeğini muadil yedim”. Uygun kaydı kendisi girer.") : $t("Kayıtların hakkında sor. Diyet planını değiştirmez; tıbbi konularda doktora yönlendirir.")}</p>
    ${!avail ? html`<div class="card mt16"><p class="muted">${$t("Bu görünümde Claude'a bağlanılamıyor. Uygulamayı claude.ai içinde açınca çalışır.")}</p></div>` : ""}
    <div class="chat mt16" id="chatlog">
      ${msgs.map(
        (m, i) => html`<div class="msg ${m.role === "u" ? "is-u" : "is-a"}" data-key="m${i}-${m.at || ""}">${m.role === "u" ? html`<p>${m.text}</p>` : fmt(m.text)}</div>`
      )}
      ${U.chatBusy ? html`<div class="msg is-a is-pending" data-key="pending">${U.chatPending ? fmt(U.chatPending) : html`<span class="typing"><i></i><i></i><i></i></span>`}</div>` : ""}
    </div>
    ${U.chatErr ? html`<p class="error mt12">${U.chatErr}</p>` : ""}
    ${!msgs.length && avail
      ? html`<div class="chips mt16">
          <button type="button" class="chip" data-a="asstAsk" data-q="${A.BRIEF_Q}">${icon("spark", 16)}${$t("Günün özeti")}</button>
          ${qs.map((q) => html`<button type="button" class="chip" data-a="asstAsk" data-q="${$t(q)}">${$t(q)}</button>`)}
        </div>`
      : ""}
    ${avail
      ? html`<div class="composer">
          ${U.dictPartial ? html`<p class="note">${U.dictPartial}…</p>` : ""}
          <div class="composer-row">
            <textarea class="input" rows="1" placeholder="${cmd ? $t("Ne kaydedeyim?") : $t("Bir şey sor…")}" data-in="asstDraft" data-enter="asstSend">${U.chatDraft || ""}</textarea>
            ${S.dict ? html`<button type="button" class="icon-btn filled ${U.dictOn ? "is-rec" : ""}" data-a="asstMic" aria-pressed="${!!U.dictOn}" aria-label="${$t("Sesle yaz")}">${icon("mic", 20)}</button>` : ""}
            ${U.chatBusy
              ? html`<button type="button" class="icon-btn filled" data-a="asstStop" aria-label="${$t("Durdur")}">${icon("stop", 20)}</button>`
              : html`<button type="button" class="icon-btn send" data-a="asstSend" aria-label="${$t("Gönder")}">${icon("send", 20)}</button>`}
          </div>
        </div>`
      : ""}
  </div>`;
}
registerView("asistan", view);

let lastLen = -1;
afterRender(() => {
  if (S.route.v !== "asistan") {
    lastLen = -1;
    return;
  }
  const n = (S.chat || []).length + (S.ui.chatBusy ? 1 : 0) + String(S.ui.chatPending || "").length;
  if (n !== lastLen) {
    lastLen = n;
    const log = document.getElementById("chatlog");
    if (log && log.lastElementChild) log.lastElementChild.scrollIntoView({ block: "end", behavior: "smooth" });
  }
});

onCapability((name) => {
  if (name === "dictation") A.bindDictation(S.dict);
});

registerActions({
  asstMode(el) {
    A.setMode(el.dataset.v);
  },
  asstAsk(el) {
    A.send(el.dataset.q);
  },
  asstSend() {
    A.send();
  },
  asstStop() {
    A.stopChat();
  },
  asstClear() {
    A.clearChat();
  },
  asstTts() {
    A.toggleTts();
  },
  asstMic() {
    A.micToggle();
  },
  brief() {
    A.setMode("ask");
    location.hash = "asistan";
    setTimeout(() => A.send(A.BRIEF_Q), 80);
  },
});

registerInputs({
  asstDraft(el) {
    S.ui.chatDraft = el.value;
    el.style.height = "auto";
    el.style.height = Math.min(160, el.scrollHeight) + "px";
  },
});

void invalidate;
