// Example data for trying the app: a sample meal plan and a beginner A/B gym program.
// They are deliberately generic. The meal plan is NOT advice: portions and choices belong
// to your own dietitian or doctor; replace it with your real plan in Beslenme → Planı düzenle.

import { S } from "../core/state.js";
import { writeDoc } from "../core/db.js";
import { today, mondayOf } from "../core/time.js";
import { $t } from "../core/i18n.js";

const opt = (label, lines) => ({ label, lines });

export function examplePlan() {
  const from = mondayOf(today());
  return {
    validFrom: from,
    title: $t("Örnek beslenme planı"),
    by: "",
    goal: "",
    water: "",
    listNote: $t("Bu bir örnektir. Porsiyonları ve seçenekleri kendi diyetisyeninle belirle, sonra Beslenme → Planı düzenle'den değiştir."),
    weekday: [
      { id: "kahvalti", name: $t("Kahvaltı"), time: "08:30", options: [opt($t("Yumurtalı"), [$t("Haşlanmış yumurta"), $t("Beyaz peynir"), $t("Domates, salatalık, yeşillik"), $t("Tam buğday ekmeği")]), opt($t("Yulaflı"), [$t("Yulaf"), $t("Süt ya da yoğurt"), $t("Meyve")])] },
      { id: "ara1", name: $t("Ara öğün"), time: "11:00", options: [opt($t("Meyve"), [$t("Bir porsiyon meyve")])] },
      { id: "ogle", name: $t("Öğle yemeği"), time: "13:00", options: [opt($t("Etli"), [$t("Izgara tavuk ya da köfte"), $t("Bulgur pilavı"), $t("Salata")]), opt($t("Sebzeli"), [$t("Zeytinyağlı sebze yemeği"), $t("Yoğurt"), $t("Tam buğday ekmeği")])] },
      { id: "ara2", name: $t("Ara öğün"), time: "16:30", options: [opt($t("Kuruyemiş"), [$t("Bir avuç çiğ kuruyemiş")]), opt($t("Yoğurt"), [$t("Yoğurt ya da ayran")])] },
      { id: "aksam", name: $t("Akşam yemeği"), time: "19:30", options: [opt($t("Sebze + protein"), [$t("Sebze yemeği"), $t("Yoğurt"), $t("Salata")]), opt($t("Baklagil"), [$t("Kuru baklagil yemeği"), $t("Salata"), $t("Yoğurt")])] },
    ],
    weekend: [
      { id: "kahvalti", name: $t("Kahvaltı"), time: "10:00", options: [opt($t("Hafta sonu kahvaltısı"), [$t("Yumurta"), $t("Peynir"), $t("Zeytin"), $t("Sebzeler"), $t("Tam buğday ekmeği")])] },
      { id: "ara1", name: $t("Ara öğün"), time: "14:00", options: [opt($t("Meyve + kuruyemiş"), [$t("Bir porsiyon meyve"), $t("Bir avuç kuruyemiş")])] },
      { id: "aksam", name: $t("Akşam yemeği"), time: "19:00", options: [opt($t("Izgara"), [$t("Izgara balık ya da tavuk"), $t("Salata")]), opt($t("Sebze yemeği"), [$t("Sebze yemeği"), $t("Yoğurt")])] },
    ],
  };
}

const ex = (id, name, extra = {}) => Object.assign({ id, name, step: 5 }, extra);

export function exampleProgram() {
  const start = mondayOf(today());
  return {
    name: $t("Örnek A/B tam vücut"),
    startDate: start,
    dayOrder: ["A", "B"],
    days: {
      A: {
        pairs: [
          { items: [ex("chest_press", $t("Göğüs press (makine)")), ex("leg_curl", $t("Leg curl (makine)"))] },
          { items: [ex("lat_pulldown", $t("Lat pulldown"))] },
          { items: [ex("leg_press", $t("Leg press")), ex("seated_row", $t("Seated row"))] },
          { items: [ex("plank", $t("Plank"), { type: "bodyweight" })] },
        ],
      },
      B: {
        pairs: [
          { items: [ex("goblet_squat", $t("Goblet squat (dambıl)"), { step: 2 }), ex("lateral_raise", $t("Lateral raise"), { step: 1 })] },
          { items: [ex("db_rdl", $t("Dambıl Romanian deadlift"), { step: 2, note: $t("Hafif başla, sırt düz") }), ex("shoulder_press", $t("Shoulder press (makine)"))] },
          { items: [ex("assisted_chin", $t("Assisted chin up"), { type: "assisted", note: $t("Girilen kg makinenin yardımı; azaldıkça güçleniyorsun.") })] },
        ],
      },
    },
    repMin: 10,
    repMax: 12,
    restSec: [60, 90],
    sets: [
      { count: 2, fromWeek: 1 },
      { count: 3, fromWeek: 2 },
    ],
    trainingDays: [1, 3, 5],
    schedule: "flex",
    perWeek: 3,
    treadmill: {
      start: { min: 20, incline: 5, speed: 5 },
      inclineTarget: 10,
      inclineMax: 12,
      speedMax: 6,
      minMax: 35,
      notes: [$t("Konuşabilecek ama şarkı söyleyemeyecek tempoda yürü."), $t("Ağrı olursa eğimi düşür.")],
    },
  };
}

/** A blank program to start from in the editor. */
export function blankProgram() {
  return {
    name: $t("Programım"),
    startDate: today(),
    dayOrder: ["A"],
    days: { A: { pairs: [{ items: [{ id: "ex" + Date.now().toString(36), name: "", step: 5 }] }] } },
    repMin: 8,
    repMax: 12,
    restSec: [60, 90],
    sets: [
      { count: 2, fromWeek: 1 },
      { count: 3, fromWeek: 2 },
    ],
    trainingDays: [1, 3, 5],
    schedule: "flex",
    perWeek: 3,
  };
}

/** Write the examples (only what is missing). Returns what was added. */
export function loadExamples() {
  const added = [];
  if (!S.plans.length) {
    const p = Object.assign({ id: "ornek" }, examplePlan());
    S.plans = [p];
    writeDoc("plans/ornek", p);
    added.push("plan");
  }
  if (!S.programs.length) {
    const p = Object.assign({ id: "ornek" }, exampleProgram());
    S.programs = [p];
    writeDoc("programs/ornek", p);
    added.push("program");
  }
  return added;
}
