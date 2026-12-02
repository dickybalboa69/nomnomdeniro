// The single in-memory state tree. Database collections are mirrored here by db.js;
// everything else is transient UI state. Views read from S and never mutate it directly:
// they dispatch actions, which update S (or the database) and call invalidate().

import { today } from "./time.js";

const ls = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v == null ? d : v;
  } catch (e) {
    return d;
  }
};

export const S = {
  // runtime
  db: null,
  dbState: "loading", // loading | ok | none
  slow: false,
  loaded: {},
  sample: undefined,
  sampleTools: undefined,
  mcp: undefined,
  tts: undefined,
  dict: undefined,
  downloads: undefined,
  desktop: undefined,

  // mirrored collections
  programs: [],
  plans: [],
  measurements: [],
  workouts: [],
  meals: {},
  settings: {},
  sleep: {},
  chat: [],
  work: {},
  wprojects: [],
  wtasks: [],
  people: [],
  meets: [],
  ideas: [],
  intake: {},
  cal: [],

  // training session
  cur: null,
  swap: 0,
  rest: null,
  lastFinished: null,

  // navigation + overlays
  route: { v: "bugun", sub: "", arg: "" },
  sheet: null,
  sheetState: "closed", // closed | open | closing
  toasts: [],

  // per-screen transient state
  ui: {
    dietDate: today(),
    progMetric: "weight",
    chartEx: null,
    histOpen: null,
    showDone: false,
    calMonth: null,
    asstMode: ls("nnd-asst", "ask") === "cmd" ? "cmd" : "ask",
    ttsOn: ls("nnd-tts", "0") === "1",
    chatBusy: false,
    chatPending: "",
    chatDraft: "",
    chatErr: null,
    chatCtl: null,
    dictOn: false,
    dictPartial: "",
    forms: {},
  },
};

let invalidator = () => {};
/** render.js installs the real scheduler; modules call invalidate() after changing S. */
export const setInvalidator = (fn) => {
  invalidator = fn;
};
export const invalidate = () => invalidator();

export const lsGet = ls;
export const lsSet = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch (e) {
    /* storage may be unavailable in some embeds */
  }
};
