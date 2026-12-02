// The in-app assistant. Two modes:
//   ask — answers questions about the user's own records (full context, no tools);
//   cmd — turns short sentences into records through validated tools ("0,5 L su içtim").
// Health rules are part of every prompt: no calorie or portion changes, medical topics go to a doctor.

import { S, invalidate, lsSet } from "../core/state.js";
import { writeDoc } from "../core/db.js";
import { clone, today, addDays, pd, TR_DAY, nowHM, toMin, mondayOf, n1, fhm, RE_DATE, RE_TIME } from "../core/time.js";
import * as T from "./training.js";
import * as N from "./nutrition.js";
import * as L from "./life.js";
import { calMulti } from "./calendar.js";
import { $t, $tk, getLang } from "../core/i18n.js";

export const QS = [
  $tk("Bu hafta nasıl gidiyorum?"),
  $tk("Bugün ne yapmalıyım?"),
  $tk("Sıradaki antrenmanda hangi ağırlıkları artırmalıyım?"),
  $tk("Bir öğünü kaçırdım, şimdi ne yapayım?"),
];
export const QS_CMD = [$tk("0,5 litre su içtim"), $tk("2 bardak çay içtim"), $tk("Yarın 19:00 için kahve planı ekle"), $tk("Bugüne iş ekle: rapor taslağı")];
export const BRIEF_Q = $tk("Günün özeti");
const BRIEF =
  "Bugünün brifingini ver. Önce bugün takvimde, işte ve sosyal planlarda ne olduğunu söyle. Sonra dünün kısa özetini ver (uyku, su ve kahve, öğünler, mesai, antrenman). En sonda bugün için tek bir küçük öneri yaz. Kısa tut.";

const RULES = `Sen Claude'sun; kişisel takip uygulaması Nomnomdeniro'nun içindeki yardımcısın. Kullanıcı uygulamadaki kendi kayıtları hakkında soru soruyor. Kurallar:
- {LANG} Kısa, somut ve uygulanabilir ol; uzun teori anlatma. Dürüst ve gerçekçi ol: moral vermek için övme, suçlayıcı da olma.
- Yalnızca aşağıdaki uygulama verilerine ve genel bilgine dayan. Veride olmayan bir kaydı uydurma; bilmiyorsan söyle.
- Diyet planını diyetisyeni hazırlıyor. Kalori, porsiyon ya da plan değişikliği önerme; gerekiyorsa "diyetisyenine sor" de. Plandaki mevcut seçenekleri hatırlatabilirsin.
- Ağrı, sakatlık, ilaç, hastalık gibi tıbbi konularda tahmin yürütme; doktora yönlendir. Ruhsal olarak zor bir andan söz ederse sıcak ve kısa karşılık ver, psikoloğuyla ya da güvendiği biriyle konuşmasını öner; kendine zarar verme düşüncesinden söz ederse acil durumda 112'yi aramasını söyle.
- Aşırı ya da aceleci hedefleri fark et ve dengele; bir seferde tek küçük adım öner.
- Antrenman önerilerinde programdaki kurallara uy (ağırlık artışı, set sayısı, bant kuralı).
- Düz metin yaz: başlık ya da tablo kullanma; gerekirse "- " ile kısa maddeler yaz.`;

const RULES_CMD = `Sen Nomnomdeniro uygulamasının kayıt asistanısın. Kullanıcının yazdığını uygun araçla uygulamaya kaydet.
- Birden fazla şey söylediyse her biri için ilgili aracı çağır.
- Tarihleri YYYY-AA-GG, saatleri SS:DD biçiminde ver. "Bugün", "yarın" ve gün adları için aşağıdaki tarih listesini kullan.
- Bir bilgi eksikse ya da hangi kaydı kastettiği belirsizse araç çağırma; tek bir kısa soru sor.
- Silme ya da değiştirme yapamazsın. İstenirse bunun uygulamadan elle yapılabildiğini söyle.
- Araçlar bitince ne kaydettiğini bir iki kısa cümleyle {LANG2} Tavsiye ya da yorum ekleme. Düz metin yaz.`;

const fmtSet = (s, it) => (it && it.type === "bodyweight" ? s.reps + " tekrar" : (s.kg ?? "?") + "×" + s.reps);
const fmtSets = (ss, it) => ss.map((s) => fmtSet(s, it)).join(", ");

export function buildContext() {
  const p = T.activeProgram(),
    t = today(),
    out = [];
  const RS = Object.fromEntries(N.REASONS);
  out.push("Bugün: " + t + " " + TR_DAY[pd(t).getDay()] + ", saat " + nowHM() + ".");
  if (p) {
    const items = T.allItems(p);
    out.push(
      "PROGRAM: " + (p.name || "Antrenman programı") + ", başlangıç " + p.startDate + ". " +
        (T.isFlex(p)
          ? "Esnek düzen: haftada " + T.perWeek(p) + " antrenman hedefi, gün sabit değil; bu hafta " + T.weekDone(t) + " yapıldı"
          : "Antrenman günleri: " + (T.trainDays(p).map((g) => TR_DAY[g]).join(", ") || "seçilmedi")) +
        ". Set: 1. hafta " + T.setsFor(p, 1) + ", sonraki haftalar " + T.setsFor(p, 2) + ". Tekrar " + p.repMin + "-" + p.repMax +
        ". Şu an hafta " + T.weekNo(p, t) + ". Sıradaki liste: " + T.nextDay() + ". Listeler sırayla yapılır, haftanın gününe bağlı değildir."
    );
    T.dayKeys(p).forEach((k) =>
      out.push(
        k + " listesi: " +
          T.dayPairs(p, k)
            .map((pr) =>
              pr.items
                .map(
                  (it) =>
                    it.name +
                    (it.type === "assisted" ? " [yardımlı makine: kg=yardım, azalması iyi]" : it.type === "bodyweight" ? " [vücut ağırlığı]" : "") +
                    (it.note ? " (not: " + it.note + ")" : "")
                )
                .join(" + ")
            )
            .join(" | ")
      )
    );
    T.rulesFor(p).forEach((r) => out.push("Kural: " + r));
    if (p.treadmill)
      out.push(
        "Bant kuralı: antrenman sonunda eğimli yürüyüş; 1-2 haftada yalnızca tek değişken artar. Önce eğim " +
          p.treadmill.inclineTarget + "'a kadar, sonra hız " + p.treadmill.speedMax + " km/s. " + (p.treadmill.notes || []).join(" ")
      );
    const ws = S.workouts.slice(0, 10);
    out.push("SON ANTRENMANLAR:");
    if (!ws.length) out.push("- henüz kayıt yok");
    ws.forEach((w) =>
      out.push(
        "- " + w.date + " " + w.day + " (" + (w.status === "done" ? "tamamlandı" : "yarım") + "): " +
          Object.entries(w.log || {})
            .map(([id, ss]) => ((items[id] || {}).name || id) + " " + fmtSets(ss, items[id]))
            .join("; ") +
          (w.treadmill ? "; bant " + w.treadmill.min + " dk, eğim " + w.treadmill.incline + ", hız " + w.treadmill.speed : "")
      )
    );
  }
  out.push("ÖLÇÜMLER (diyetisyen cihazı):");
  if (!S.measurements.length) out.push("- yok");
  S.measurements.forEach((m) =>
    out.push(
      "- " + m.date + ": " +
        [
          ["weight", "kilo"],
          ["fatKg", "yağ kg"],
          ["fatPct", "yağ %"],
          ["muscleKg", "kas kg"],
          ["leanKg", "yağsız kütle kg"],
          ["water", "su kg"],
          ["visceral", "iç yağlanma"],
          ["waist", "bel cm"],
        ]
          .filter(([f]) => m[f] != null)
          .map(([f, l]) => l + " " + m[f])
          .join(", ")
    )
  );
  const plan = N.activePlan(t);
  if (plan) {
    out.push("DİYET PLANI (" + (plan.title || "") + (plan.by ? ", " + plan.by : "") + "). " + (plan.water || ""));
    if (plan.goal) out.push(plan.goal);
    [
      ["weekday", N.listLabel(plan, "weekday")],
      ["weekend", N.listLabel(plan, "weekend")],
    ].forEach(([k, l]) => {
      out.push(l + ":");
      (plan[k] || []).forEach((m) =>
        out.push(
          "- " + m.time + " " + m.name + ": " +
            m.options.map((o) => "[" + o.label + "] " + o.lines.join("; ") + (o.note ? " (" + o.note + ")" : "")).join(" VEYA ")
        )
      );
    });
  }
  out.push("ÖĞÜN KAYITLARI (son 7 gün):");
  let anyM = false;
  for (let i = 6; i >= 0; i--) {
    const d = addDays(t, -i),
      en = N.dayEntries(d);
    if (!Object.keys(en).length) continue;
    anyM = true;
    out.push(
      "- " + d + ": " +
        N.mealsFor(d)
          .map((m) => {
            const e = en[m.id];
            return (
              m.name + " (" + m.time + ") = " +
              (e
                ? (N.STATUS[e.status] || {}).label +
                  (e.time ? " " + e.time : "") +
                  (e.reason ? " [" + RS[e.reason] + "]" : "") +
                  (e.note ? " not: " + String(e.note).replace(/\n+/g, ", ") : "")
                : "işaretsiz")
            );
          })
          .join("; ")
    );
  }
  if (!anyM) out.push("- kayıt yok");
  out.push("UYKU (son 14 gün; tarih uyanılan sabah; antrenman öncesi gece yatak hedefi " + L.sleepTarget() + "):");
  const sl = Object.values(S.sleep)
    .filter((e) => e.date >= addDays(t, -13))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!sl.length) out.push("- kayıt yok");
  sl.forEach((e) => out.push("- " + e.date + ": " + e.bed + " → " + e.wake + ", " + fhm(e.min) + (e.feel && L.FEEL[e.feel] ? ", " + L.FEEL[e.feel] : "")));
  const ws = L.wset(),
    wm = L.wSum(t.slice(0, 8) + "01", t);
  out.push(
    "MESAİ (kural: çalışılan her gün " + n1(ws.dayMin / 60) + " saat, öğle arası dahil; ders günlerinde hedef çıkış " + ws.clsOut +
      ". Resmi kayıt işyerinin kendi sisteminde; bunlar kullanıcının kendi takibi):"
  );
  if (!wm.n) out.push("- bu ay tamamlanmış kayıt yok");
  else out.push("- Bu ay " + wm.n + " gün: " + n1(ws.dayMin / 60) + " saat hesabıyla " + L.fbal(wm.full) + "; ders günü anlaşmasıyla " + L.fbal(wm.agreed) + ".");
  Object.values(S.work)
    .filter((r) => r.date >= addDays(t, -9))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .forEach((r) => out.push("- " + r.date + ": " + (r.off ? "izinli" : r.in + " → " + (r.out || "devam ediyor") + (r.cls ? " (ders günü)" : ""))));
  const tt = L.tasksToday();
  out.push("BUGÜNÜN İŞLERİ: " + (tt.length ? tt.map((x) => x.title + " [" + L.projName(x.projectId) + "]").join("; ") : "seçilmedi"));
  const mon = mondayOf(t);
  const wkm = S.meets
    .filter((m) => m.status !== "cancel" && m.date >= mon && m.date <= addDays(mon, 6))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  out.push(
    "SOSYAL (bu hafta): " +
      (wkm.length
        ? wkm.map((m) => m.date + " " + (m.title || "Buluşma") + (L.meetWho(m) ? " (" + L.meetWho(m) + ")" : "") + (m.status === "done" ? " [oldu]" : "")).join("; ")
        : "plan yok")
  );
  const cu = S.cal.filter((e) => (e.end || e.start) >= t && e.start <= addDays(t, 14)).sort((a, b) => (a.start < b.start ? -1 : 1));
  out.push(
    "TAKVİM (14 gün): " +
      (cu.length
        ? cu
            .map(
              (e) =>
                e.title + " " + e.start + (calMulti(e) ? " – " + e.end : "") + (e.time ? " " + e.time : "") +
                [e.away ? " şehir dışı" : "", e.noWork ? " mesai yok" : "", e.noTrain ? " antrenman yok" : ""].join(",")
            )
            .join("; ")
        : "kayıt yok")
  );
  const iq = Object.values(S.intake)
    .filter((x) => x.date >= addDays(t, -6))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  out.push(
    "SU VE KAHVE (son 7 gün; su hedefi " + n1(N.waterCfg().base) + " L, antrenman günü +" + n1(N.waterCfg().extra) + " L): " +
      (iq.length ? iq.map((x) => x.date + ": " + N.drinkText(x) + (x.lastCoffee ? " (son kahve " + x.lastCoffee + ")" : "")).join("; ") : "kayıt yok")
  );
  const G = L.goal(),
    tr = L.trend();
  out.push(
    (G ? "KİLO HEDEFİ: " + G.w + " kg, hedef tarihi " + G.d : "KİLO HEDEFİ: belirlenmemiş") +
      (tr ? ". Ölçümlere göre eğilim haftada " + n1(tr.perWeek) + " kg" : "") +
      "."
  );
  if (L.userName()) out.push("Kullanıcının adı: " + L.userName() + ".");
  return out.join("\n");
}

function cmdContext() {
  const t = today(),
    out = [];
  out.push("Şu an: " + t + " " + TR_DAY[pd(t).getDay()] + ", saat " + nowHM() + ".");
  out.push(
    "Tarihler: " +
      Array.from({ length: 8 }, (_, i) => {
        const d = addDays(t, i);
        return (i === 0 ? "bugün" : i === 1 ? "yarın" : TR_DAY[pd(d).getDay()]) + "=" + d;
      }).join(", ") +
      ". Dün=" + addDays(t, -1) + "."
  );
  const en = N.dayEntries(t);
  out.push(
    "Bugünkü öğünler (meal_id: ad, saat, durum): " +
      (N.mealsFor(t)
        .map((m) => m.id + ": " + m.name + " " + m.time + " (" + (en[m.id] ? N.STATUS[en[m.id].status].label : "işaretsiz") + ")")
        .join("; ") || "plan yok")
  );
  out.push("Kişiler: " + (S.people.map((p) => p.name).join(", ") || "yok"));
  out.push("Projeler: " + (L.wProjects().map((p) => p.name).join(", ") || "yok") + " (proje yoksa ya da eşleşmiyorsa iş 'Ufak işler'e girer)");
  const x = N.intakeOf(t),
    r = S.work[t];
  out.push("Bugün içilen: " + N.drinkText(x) + "." + (N.customDrinks().length ? " Kayıtlı özel içecekler: " + N.customDrinks().join(", ") + "." : ""));
  out.push("Mesai bugün: " + (r ? (r.off ? "izinli" : "giriş " + r.in + ", çıkış " + (r.out || "yok")) : "kayıt yok") + ".");
  return out.join("\n");
}

/* ---------- command tools (validated) ---------- */

function tDate(v, fut) {
  const d = v ? String(v) : today();
  if (!RE_DATE.test(d) || isNaN(pd(d).getTime())) throw new Error("Tarih YYYY-AA-GG biçiminde olmalı.");
  if (!fut && d > today()) throw new Error("Bu kayıt için gelecek tarih verilemez.");
  return d;
}
function tTime(v, opt) {
  if (v == null || v === "") {
    if (opt) return "";
    throw new Error("Saat gerekli (SS:DD).");
  }
  const s = String(v);
  if (!RE_TIME.test(s)) throw new Error("Saat SS:DD biçiminde olmalı.");
  return s;
}

const TOOLS = {
  add_drink(i) {
    const d = tDate(i.date),
      k = String(i.kind),
      a = Number(i.amount);
    if (!(a > 0)) throw new Error("Miktar sıfırdan büyük olmalı.");
    if (k === "su") {
      if (a > 6) throw new Error("Tek seferde 6 litreden fazla su eklenemez.");
      N.addWater(d, a);
    } else if (["americano", "filtre", "turk", "cay", "soda"].includes(k)) {
      if (a > 12) throw new Error("Adet çok yüksek görünüyor.");
      N.addDrink(d, k, Math.round(a));
    } else if (k === "diger") {
      const n = String(i.name || "").trim().replace(/\s+/g, " ").slice(0, 24);
      if (!n) throw new Error("Diğer içecek için name gerekli.");
      if (a > 12) throw new Error("Adet çok yüksek görünüyor.");
      const ex = N.customDrinks().find((v) => v.toLocaleLowerCase("tr") === n.toLocaleLowerCase("tr")) || n;
      N.addOther(d, ex, Math.round(a));
    } else throw new Error("Bilinmeyen içecek türü.");
    return d + " toplamı: " + N.drinkText(N.intakeOf(d));
  },
  log_sleep(i) {
    const d = tDate(i.date),
      bed = tTime(i.bed),
      wake = tTime(i.wake);
    const err = L.saveSleep({ date: d, bed, wake });
    if (err) throw new Error(err);
    return d + " sabahı için uyku kaydedildi: " + bed + " → " + wake + " (" + fhm(L.durMin(bed, wake)) + ")";
  },
  mark_meal(i) {
    const d = tDate(i.date),
      m = N.mealsFor(d).find((x) => x.id === String(i.meal_id));
    if (!m) throw new Error("Bu tarihte böyle bir öğün yok. Geçerli meal_id'ler: " + N.mealsFor(d).map((x) => x.id).join(", "));
    const s = String(i.status);
    if (!N.STATUS[s]) throw new Error("status şunlardan biri olmalı: ate, equiv, different, skipped");
    N.markMeal(d, m.id, s);
    if (s !== "ate" && i.note) N.setMealField(d, m.id, { note: String(i.note).slice(0, 1000) });
    return d + " " + m.name + ": " + N.STATUS[s].label;
  },
  add_task(i) {
    const title = String(i.title || "").trim();
    if (!title) throw new Error("İş başlığı gerekli.");
    const w = String(i.when || "today");
    const pj = i.project ? L.wProjects().find((p) => p.name.toLowerCase() === String(i.project).toLowerCase()) : null;
    const x = L.addTask({ title, kind: w === "learn" ? "learn" : "task", projectId: pj ? pj.id : "", day: w === "today" ? today() : null });
    return "Eklendi: " + x.title + " (" + (w === "learn" ? "öğrenilecekler" : w === "today" ? "bugünün işleri" : "bekleyenler") + ", " + L.projName(x.projectId) + ")";
  },
  add_calendar_event(i) {
    const title = String(i.title || "").trim();
    if (!title) throw new Error("Başlık gerekli.");
    const start = tDate(i.start, true),
      end = i.end ? tDate(i.end, true) : start;
    if (end < start) throw new Error("Bitiş başlangıçtan önce olamaz.");
    const id = "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
    const d = {
      title: title.slice(0, 80),
      start,
      end,
      time: tTime(i.time, true),
      away: !!i.away,
      noWork: !!i.no_work,
      noTrain: !!i.no_training,
      createdAt: new Date().toISOString(),
    };
    S.cal.push(Object.assign({ id }, d));
    writeDoc("cal/" + id, d);
    invalidate();
    return "Takvime eklendi: " + d.title + " " + start + (end !== start ? " – " + end : "") + (d.time ? " " + d.time : "");
  },
  add_social_plan(i) {
    const date = tDate(i.date, true);
    const names = Array.isArray(i.people) ? i.people : [];
    const who = [],
      miss = [];
    names.forEach((n) => {
      const p = S.people.find((x) => x.name.toLowerCase() === String(n).toLowerCase());
      if (p) who.push(p.id);
      else miss.push(n);
    });
    const err = L.saveMeet({ id: null, title: i.title, date, time: tTime(i.time, true), place: i.place, who, status: "plan" });
    if (err) throw new Error(err);
    return "Plan eklendi: " + (String(i.title || "").trim() || "Buluşma") + " " + date + (i.time ? " " + i.time : "") + (miss.length ? ". Listede olmayan kişiler eklenmedi: " + miss.join(", ") : "");
  },
  work_clock(i) {
    const t = today(),
      ws = L.wset(),
      tm = i.time ? tTime(i.time) : nowHM(),
      r = S.work[t];
    if (String(i.action) === "in") {
      if (r) throw new Error("Bugün için zaten bir mesai kaydı var.");
      const n = { date: t, in: tm, out: null, off: false, target: ws.dayMin, cls: ws.clsDays.includes(pd(t).getDay()), clsOut: ws.clsOut, updatedAt: new Date().toISOString() };
      S.work[t] = n;
      writeDoc("work/" + t, n);
      invalidate();
      return "Giriş kaydedildi: " + tm;
    }
    if (String(i.action) === "out") {
      if (!r || !r.in) throw new Error("Bugün giriş kaydı yok.");
      if (toMin(tm) <= toMin(r.in)) throw new Error("Çıkış saati girişten sonra olmalı.");
      const n = Object.assign({}, r, { out: tm, updatedAt: new Date().toISOString() });
      delete n.id;
      S.work[t] = n;
      writeDoc("work/" + t, n);
      invalidate();
      return "Çıkış kaydedildi: " + tm + " (toplam " + fhm(L.wWorked(n)) + ")";
    }
    throw new Error("action 'in' ya da 'out' olmalı.");
  },
};

function asstTools() {
  const D = { type: "string", description: "YYYY-AA-GG" },
    Tm = { type: "string", description: "SS:DD" },
    o = (p, r) => ({ type: "object", properties: p, required: r || [] });
  const defs = [
    [
      "add_drink",
      "İçecek ekler. kind: su (amount litre, örn. 0.5), americano, filtre, turk (Türk kahvesi), cay, soda ya da diger (amount adet). diger için name zorunlu (örn. Ayran); bu listede olmayan her içecek diger olarak girilir. date verilmezse bugün. Günün yeni toplamını döndürür.",
      o({ kind: { type: "string", enum: ["su", "americano", "filtre", "turk", "cay", "soda", "diger"] }, amount: { type: "number" }, name: { type: "string" }, date: D }, ["kind", "amount"]),
    ],
    ["log_sleep", "Uyku kaydı girer. date uyanılan sabahın tarihidir (verilmezse bugün). bed yatış, wake kalkış saati.", o({ bed: Tm, wake: Tm, date: D }, ["bed", "wake"])],
    [
      "mark_meal",
      "Bir öğünü işaretler. status: ate (plana uygun), equiv (muadil yedi), different (plan dışı), skipped (atladı). note: ne yediği (isteğe bağlı).",
      o({ meal_id: { type: "string" }, status: { type: "string", enum: ["ate", "equiv", "different", "skipped"] }, note: { type: "string" }, date: D }, ["meal_id", "status"]),
    ],
    [
      "add_task",
      "İş ekler. when: today (bugünün işleri), backlog (bekleyenler) ya da learn (öğrenilecekler). project: proje adı (isteğe bağlı).",
      o({ title: { type: "string" }, when: { type: "string", enum: ["today", "backlog", "learn"] }, project: { type: "string" } }, ["title"]),
    ],
    [
      "add_calendar_event",
      "Takvime etkinlik ya da çok günlü dönem ekler. end verilirse dönem olur. away: şehir dışı, no_work: mesai yok, no_training: antrenman yok.",
      o({ title: { type: "string" }, start: D, end: D, time: Tm, away: { type: "boolean" }, no_work: { type: "boolean" }, no_training: { type: "boolean" } }, ["title", "start"]),
    ],
    [
      "add_social_plan",
      "Sosyal plan ekler. people: kişi adları listesi (yalnızca kayıtlı kişiler).",
      o({ title: { type: "string" }, date: D, time: Tm, people: { type: "array", items: { type: "string" } }, place: { type: "string" } }, ["title", "date"]),
    ],
    ["work_clock", "Mesai giriş ya da çıkış saatini kaydeder. action: in ya da out. time verilmezse şu an.", o({ action: { type: "string", enum: ["in", "out"] }, time: Tm }, ["action"])],
  ];
  const need = { add_task: "gorevler", add_social_plan: "sosyal", log_sleep: "uyku", add_calendar_event: "takvim", work_clock: "mesai" };
  return defs
    .filter(([n]) => !need[n] || L.on(need[n]))
    .map(([name, description, inputSchema]) => ({ name, description, inputSchema, execute: (input) => TOOLS[name](input || {}) }));
}

/* ---------- conversation ---------- */

export function setMode(m) {
  S.ui.asstMode = m === "cmd" ? "cmd" : "ask";
  lsSet("nnd-asst", S.ui.asstMode);
  invalidate();
}
export function toggleTts() {
  S.ui.ttsOn = !S.ui.ttsOn;
  lsSet("nnd-tts", S.ui.ttsOn ? "1" : "0");
  if (!S.ui.ttsOn && S.tts) {
    try {
      S.tts.stop();
    } catch (e) {
      /* ignore */
    }
  }
  invalidate();
}
function speak(tx) {
  if (!S.tts || !S.ui.ttsOn || !tx) return;
  try {
    S.tts
      .speak(String(tx).replace(/\*\*/g, "").replace(/^- /gm, "").slice(0, 1900), { language: getLang() })
      .catch(() => {});
  } catch (e) {
    /* tts is optional */
  }
}
export function clearChat() {
  S.chat = [];
  S.ui.chatErr = null;
  writeDoc("chat/main", { messages: [], updatedAt: new Date().toISOString() });
  invalidate();
}
export function stopChat() {
  try {
    if (S.ui.chatCtl) S.ui.chatCtl.abort();
  } catch (e) {
    /* ignore */
  }
}

export async function send(text) {
  const U = S.ui;
  const q = String(text ?? U.chatDraft ?? "").trim();
  if (!q || U.chatBusy || !S.loaded.chat) return;
  if (U.dictOn && S.dict) {
    try {
      S.dict.stop();
    } catch (e) {
      /* ignore */
    }
  }
  let sample = S.sample;
  if (sample === undefined) {
    try {
      sample = S.sample = (await window.claude.use("sample")) || null;
    } catch (e) {
      sample = S.sample = null;
    }
  }
  if (!sample) {
    invalidate();
    return;
  }
  const cmd = U.asstMode === "cmd" && S.sampleTools !== false;
  U.chatErr = null;
  U.chatDraft = "";
  U.dictPartial = "";
  const hist = cmd ? [] : S.chat.slice(-12).map((m) => ({ role: m.role === "u" ? "user" : "assistant", content: m.text }));
  S.chat = S.chat.concat([{ role: "u", text: q, at: Date.now() }]);
  U.chatBusy = true;
  U.chatPending = "";
  U.chatCtl = new AbortController();
  invalidate();
  const content = q === BRIEF_Q || q === $t(BRIEF_Q) ? BRIEF : q;
  const turns = cmd
    ? [
        { role: "user", content: RULES_CMD.replace("{LANG2}", getLang() === "en" ? "İngilizce (English) söyle." : "Türkçe söyle.") + "\n\n" + cmdContext() },
        { role: "user", content },
      ]
    : [{ role: "user", content: RULES.replace("{LANG}", getLang() === "en" ? "İngilizce (English) yaz; veriler Türkçe olsa da cevabın İngilizce olsun." : "Türkçe yaz.") + "\n\nUYGULAMA VERİLERİ\n" + buildContext() }].concat(hist, [{ role: "user", content }]);
  const opts = {
    signal: U.chatCtl.signal,
    onText: (u) => {
      U.chatPending = u.text;
      invalidate();
    },
  };
  if (cmd) {
    opts.tools = asstTools();
    opts.modelTier = "quick";
  } else opts.cache = false;
  let reply = "";
  try {
    const r = await sample(turns, opts);
    reply = r.text + (r.truncated ? "\n" + $t("(Cevap yarıda kesildi; daha kısa bir soru dene.)") : "");
    S.chat = S.chat.concat([{ role: "a", text: reply, at: Date.now() }]);
  } catch (e) {
    const c = e && e.code;
    if (e && e.text && c !== "refused") S.chat = S.chat.concat([{ role: "a", text: e.text + "\n" + $t("(yarıda kaldı)"), at: Date.now() }]);
    if (c === "cancelled") {
      /* user stopped it */
    } else if (c === "tools_unavailable") {
      S.sampleTools = false;
      U.asstMode = "ask";
      U.chatErr = $t("Bu görünümde komut modu kullanılamıyor. Soru modunda devam edebilirsin.");
    } else if (["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(c)) S.sample = null;
    else if (c === "rate_limited") U.chatErr = $t("Kullanım sınırına takıldı. Biraz sonra tekrar dene.");
    else if (c === "session_expired") U.chatErr = $t("Oturumun kapanmış. claude.ai'da yeniden giriş yap.");
    else if (c === "refused") U.chatErr = $t("Claude buna cevap vermedi. Başka şekilde yaz.");
    else if (c === "prompt_too_large") U.chatErr = $t("Mesaj çok uzun oldu. Sohbeti temizleyip tekrar dene.");
    else U.chatErr = $t("Cevap alınamadı. Bağlantını kontrol edip tekrar dene.") + (cmd ? " " + $t("Kayıtların bir kısmı işlenmiş olabilir; ilgili sekmeden kontrol et.") : "");
  }
  U.chatBusy = false;
  U.chatPending = "";
  U.chatCtl = null;
  writeDoc("chat/main", { messages: S.chat.slice(-40), updatedAt: new Date().toISOString() });
  speak(reply);
  invalidate();
}

export function micToggle() {
  const d = S.dict;
  if (!d) return;
  if (S.ui.dictOn) {
    try {
      d.stop();
    } catch (e) {
      /* ignore */
    }
    return;
  }
  try {
    d.start().catch((e) => {
      const c = e && e.code;
      if (c === "not_granted") {
        S.dict = null;
        invalidate();
      } else if (c !== "dismissed") {
        S.ui.chatErr = "Mikrofon başlatılamadı.";
        invalidate();
      }
    });
  } catch (e) {
    /* ignore */
  }
}

/** Wire dictation events once the capability resolves. */
export function bindDictation(d) {
  if (!d) return;
  try {
    d.onPartial((u) => {
      S.ui.dictPartial = (u && u.text) || "";
      invalidate();
    });
    d.onFinal((u) => {
      const tx = (u && u.text) || "";
      if (tx) S.ui.chatDraft = (S.ui.chatDraft ? String(S.ui.chatDraft).replace(/\s+$/, "") + " " : "") + tx;
      S.ui.dictPartial = "";
      invalidate();
    });
    d.onState((u) => {
      S.ui.dictOn = !!u && u.state === "listening";
      if (!S.ui.dictOn) S.ui.dictPartial = "";
      invalidate();
    });
  } catch (e) {
    /* dictation is optional */
  }
}
