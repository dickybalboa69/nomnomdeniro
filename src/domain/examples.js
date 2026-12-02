// Example data for trying the app: a sample meal plan and a beginner A/B gym program.
// They are deliberately generic. The meal plan is NOT advice: portions and choices belong
// to your own dietitian or doctor; replace it with your real plan in Beslenme → Planı düzenle.

import { S } from "../core/state.js";
import { writeDoc } from "../core/db.js";
import { today, mondayOf } from "../core/time.js";

const opt = (label, lines) => ({ label, lines });

export function examplePlan() {
  const from = mondayOf(today());
  return {
    validFrom: from,
    title: "Örnek beslenme planı",
    by: "",
    goal: "",
    water: "",
    listNote: "Bu bir örnektir. Porsiyonları ve seçenekleri kendi diyetisyeninle belirle, sonra Beslenme → Planı düzenle'den değiştir.",
    weekday: [
      { id: "kahvalti", name: "Kahvaltı", time: "08:30", options: [opt("Yumurtalı", ["Haşlanmış yumurta", "Beyaz peynir", "Domates, salatalık, yeşillik", "Tam buğday ekmeği"]), opt("Yulaflı", ["Yulaf", "Süt ya da yoğurt", "Meyve"])] },
      { id: "ara1", name: "Ara öğün", time: "11:00", options: [opt("Meyve", ["Bir porsiyon meyve"])] },
      { id: "ogle", name: "Öğle yemeği", time: "13:00", options: [opt("Etli", ["Izgara tavuk ya da köfte", "Bulgur pilavı", "Salata"]), opt("Sebzeli", ["Zeytinyağlı sebze yemeği", "Yoğurt", "Tam buğday ekmeği"])] },
      { id: "ara2", name: "Ara öğün", time: "16:30", options: [opt("Kuruyemiş", ["Bir avuç çiğ kuruyemiş"]), opt("Yoğurt", ["Yoğurt ya da ayran"])] },
      { id: "aksam", name: "Akşam yemeği", time: "19:30", options: [opt("Sebze + protein", ["Sebze yemeği", "Yoğurt", "Salata"]), opt("Baklagil", ["Kuru baklagil yemeği", "Salata", "Yoğurt"])] },
    ],
    weekend: [
      { id: "kahvalti", name: "Kahvaltı", time: "10:00", options: [opt("Hafta sonu kahvaltısı", ["Yumurta", "Peynir", "Zeytin", "Sebzeler", "Tam buğday ekmeği"])] },
      { id: "ara1", name: "Ara öğün", time: "14:00", options: [opt("Meyve + kuruyemiş", ["Bir porsiyon meyve", "Bir avuç kuruyemiş"])] },
      { id: "aksam", name: "Akşam yemeği", time: "19:00", options: [opt("Izgara", ["Izgara balık ya da tavuk", "Salata"]), opt("Sebze yemeği", ["Sebze yemeği", "Yoğurt"])] },
    ],
  };
}

const ex = (id, name, extra = {}) => Object.assign({ id, name, step: 5 }, extra);

export function exampleProgram() {
  const start = mondayOf(today());
  return {
    name: "Örnek A/B tam vücut",
    startDate: start,
    dayOrder: ["A", "B"],
    days: {
      A: {
        pairs: [
          { items: [ex("chest_press", "Göğüs press (makine)"), ex("leg_curl", "Leg curl (makine)")] },
          { items: [ex("lat_pulldown", "Lat pulldown")] },
          { items: [ex("leg_press", "Leg press"), ex("seated_row", "Seated row")] },
          { items: [ex("plank", "Plank", { type: "bodyweight" })] },
        ],
      },
      B: {
        pairs: [
          { items: [ex("goblet_squat", "Goblet squat (dambıl)", { step: 2 }), ex("lateral_raise", "Lateral raise", { step: 1 })] },
          { items: [ex("db_rdl", "Dambıl Romanian deadlift", { step: 2, note: "Hafif başla, sırt düz" }), ex("shoulder_press", "Shoulder press (makine)")] },
          { items: [ex("assisted_chin", "Assisted chin up", { type: "assisted", note: "Girilen kg makinenin yardımı; azaldıkça güçleniyorsun." })] },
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
      notes: ["Konuşabilecek ama şarkı söyleyemeyecek tempoda yürü.", "Ağrı olursa eğimi düşür."],
    },
  };
}

/** A blank program to start from in the editor. */
export function blankProgram() {
  return {
    name: "Programım",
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
