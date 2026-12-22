// Decides the 4 reels of one day and moves the "decks" forward in state.json.
// Pure logic: no files, no network. Same input -> same output (the shuffles are seeded by the date).
"use strict";

const SLOT_ORDER = ["ayat", "hadees", "tasbeeh", "asma"];
const VLEAD = 1.15, VEND = 3.6, VSTEP = 0.9;            // same numbers as app.js
const SHARE_HANDLE = "@app.siratemustaqeem", SHARE_NAME = "Sirat-e-Mustaqeem App";

// ---- dates (Pakistan time, like ST.nowPlace() with tz = 5) ----
function pktKey(now) {
  const t = new Date((now === undefined ? Date.now() : now) + 5 * 3600000);
  return t.getUTCFullYear() + "-" + String(t.getUTCMonth() + 1).padStart(2, "0") + "-" + String(t.getUTCDate()).padStart(2, "0");
}
function dayNumber(key) { const [y, m, d] = key.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); }
function addDays(key, n) { const [y, m, d] = key.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); }
// SQ.ayahOfDay() from quran.js: the same pick for ayah AND hadith
function ofDay(list, key) { if (!list || !list.length) return null; const n = dayNumber(key); return list[((n % list.length) + list.length) % list.length]; }

// ---- seeded random (so a re-run of the same day gives the same result) ----
function seedOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffle(arr, r) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; }

function emptyState() {
  return { version: 1, themeDeck: [], themeCycle: [], lastThemes: [], tasDeck: [], tasCycle: [], lastTas: null, asmaNext: 0, tasCache: [], days: {} };
}

// ---- theme deck: every theme once before any repeats; 4 different themes per day ----
function takeThemes(st, allIds, n, r) {
  const valid = new Set(allIds);
  let deck = st.themeDeck.filter(id => valid.has(id));
  let cycle = st.themeCycle.filter(id => valid.has(id));
  // a theme added to the app later joins the current round at a random place
  allIds.forEach(id => { if (deck.indexOf(id) < 0 && cycle.indexOf(id) < 0) deck.splice(Math.floor(r() * (deck.length + 1)), 0, id); });
  if (deck.length < n) {
    // finish the old round first, then a new shuffled round; themes left from the old round and yesterday's
    // themes are moved to the end of the new round so the same theme never appears twice in one day / two days running
    const avoid = new Set(deck.concat(st.lastThemes));
    const fresh = shuffle(allIds, r);
    const rest = fresh.filter(id => !avoid.has(id)).concat(fresh.filter(id => avoid.has(id)));
    const carried = deck.slice();
    deck = carried.concat(rest);
    cycle = [];                      // new round starts with what is taken from `rest`
    const out = deck.slice(0, n);
    deck = deck.slice(n);
    out.forEach(id => { if (carried.indexOf(id) < 0) cycle.push(id); });
    if (new Set(out).size !== n) throw new Error("theme deck error: duplicate theme in one day");
    return { out, deck, cycle };
  }
  const out = deck.slice(0, n);
  return { out, deck: deck.slice(n), cycle: cycle.concat(out) };
}

// ---- tasbeeh deck: every tasbeeh once before any repeats; new ones from the admin panel join the round ----
function takeTasbeeh(st, pool, r) {
  const ids = pool.map(t => t.id), valid = new Set(ids);
  let deck = st.tasDeck.filter(id => valid.has(id));
  let cycle = st.tasCycle.filter(id => valid.has(id));
  ids.forEach(id => { if (deck.indexOf(id) < 0 && cycle.indexOf(id) < 0) deck.splice(Math.floor(r() * (deck.length + 1)), 0, id); });
  if (!deck.length) {
    deck = shuffle(ids, r); cycle = [];
    if (deck.length > 1 && deck[0] === st.lastTas) deck.push(deck.shift());
  }
  const id = deck.shift(); cycle.push(id);
  return { item: pool.find(t => t.id === id), deck, cycle };
}

// ---- reel lengths (same formulas as app.js) ----
const quoteDur = d => { const len = (d.ar || "").length + (d.ur || "").length * .4 + (d.en || "").length * .5; return Math.round(Math.min(15, Math.max(10, 8 + len / 60))); };
function tasTimes(t, th) { const per = Math.max(1, Math.ceil(t.target / 100)), steps = Math.ceil(t.target / per), step = (th && th.step) || VSTEP; return { per, steps, step, dur: +(VLEAD + steps * step + VEND).toFixed(3) }; }

// ---- captions (style of shCaption() in app.js) ----
const MAX_CAP = 2200;
function fitCaption(lines, tags) {
  tags = tags.slice(0, 30);
  const tail = SHARE_NAME + " " + SHARE_HANDLE + "  " + tags.join(" ");
  let body = lines.filter((x, i, a) => !(x === "" && (i === 0 || a[i - 1] === ""))).join("\n").replace(/\n{3,}/g, "\n\n");
  const room = MAX_CAP - tail.length - 2;
  if (body.length > room) body = body.slice(0, room - 1).trimEnd() + "\u2026";
  return body + "\n\n" + tail;
}
const TAGS = {
  ayat: ["#Quran", "#Islam", "#SiratEMustaqeem", "#AyatOfTheDay", "#QuranVerse", "#Muslim"],
  hadees: ["#Hadith", "#Hadees", "#Islam", "#SiratEMustaqeem", "#Sunnah", "#Muslim"],
  tasbeeh: ["#Tasbeeh", "#Zikr", "#Islam", "#SiratEMustaqeem", "#Dhikr", "#Muslim"],
  asma: ["#AsmaulHusna", "#99NamesOfAllah", "#Allah", "#Islam", "#SiratEMustaqeem", "#Muslim"]
};

// ---- the whole day ----
const PLAN_V = 3;                 // bump when the reel layout/timing changes: an already planned day is rebuilt with the SAME picks
const REEL_SEC = 30;              // Ayat, Hadees, Asma and tasbeeh under 100: 30 second reels
const MAX_COUNT = 100;            // a tasbeeh of 1000 is counted to 100 in the reel (the app keeps 1000)

function buildSlots(key, themes, tas, names, ctx) {
  const slots = {}, themeOf = id => ctx.themes.find(t => t.id === id);
  const ay = ofDay(ctx.ayahList, key);
  if (!ay) throw new Error("ayah-of-day.json is empty");
  const dA = { tag: "Ayat of the Day", ar: ay.ar, ur: ay.ur, en: ay.en, ref: ay.n + " (" + ay.r + ")" };
  slots.ayat = { kind: "quote", theme: themes[0], key: "ayah:" + ay.r, d: dA, dur: REEL_SEC, heading: dA.tag,
    caption: fitCaption([dA.tag + " \uD83C\uDF19", "", dA.ar, "", dA.ur, "", dA.en, "", "\u2014 " + dA.ref], TAGS.ayat) };

  const hd = ofDay(ctx.hadithList, key);
  if (!hd) throw new Error("hadith.json is empty");
  const dH = { tag: "Hadees of the Day", ar: hd.ar || "", ur: hd.ur, en: hd.en, ref: hd.src + " \u00B7 Hadith " + hd.num };
  slots.hadees = { kind: "quote", theme: themes[1], key: "hadith:" + hd.id, d: dH, dur: REEL_SEC, heading: dH.tag,
    caption: fitCaption([dH.tag + " \uD83C\uDF19", "", dH.ar, "", dH.ur, "", dH.en, "", "\u2014 " + dH.ref], TAGS.hadees) };

  // Ayat ul Kursi keeps its own count (and the old title-card layout, its text is too long for a theme).
  // Every other tasbeeh is shown as the app's live counter animation and counts to 100 (the app keeps its own number).
  const isKursi = /kursi/i.test(tas.title || "") || /\u0627\u0644\u0643\u0631\u0633\u064A|\u0671\u0644\u0652\u0643\u064F\u0631\u0652\u0633\u0650/.test(tas.ar || "");
  const target = isKursi ? Math.min(MAX_COUNT, tas.target) : MAX_COUNT;
  const t = { id: tas.id, title: tas.title, ar: tas.ar, ur: tas.ur, en: tas.en, target, appTarget: tas.target };
  const T = tasTimes(t, themeOf(themes[2]));
  const withCard = isKursi && target < MAX_COUNT;
  slots.tasbeeh = { kind: "tasbeeh", theme: themes[2], key: "tasbeeh:" + t.id, t, heading: "Tasbeeh of the Day",
    isFatima: t.id === ctx.fatimaId && tas.target === 100, times: T, noIntro: !isKursi, fixedSec: withCard ? REEL_SEC : 0,
    dur: withCard ? REEL_SEC : +(T.dur + (isKursi ? 5 : 0)).toFixed(2),          // the renderer decides the exact length
    caption: fitCaption(["Tasbeeh of the Day \uD83C\uDF19", "", t.title + " \u00B7 " + target + "x", "", t.ar, "", t.ur || "", "", t.en || ""], TAGS.tasbeeh) };

  const dN = { tag: "Allah ke 3 naam", names, ref: "Asma-ul-Husna " + names.map(x => x.n).join(", ") + " / " + ctx.asma.length };
  slots.asma = { kind: "asma", theme: themes[3], key: "asma:" + names.map(x => x.n).join("-"), d: dN, dur: REEL_SEC,
    heading: "Allah ke 3 Naam", sub: "\u0627\u0644\u0644\u06C1 \u062A\u0639\u0627\u0644\u06CC\u0670 \u06A9\u06D2 \u06CC\u06C1 3 \u0646\u0627\u0645 100 \u0628\u0627\u0631 \u067E\u0691\u06BE\u06CC\u06BA",
    caption: fitCaption(["Allah ke 3 naam \uD83C\uDF19", "Allah ke ye 3 naam 100 baar parhein.", "", ...names.flatMap(x => [x.n + ". " + x.a + "  \u2014  " + x.e, x.u, ""]), "\u2014 " + dN.ref], TAGS.asma) };
  return slots;
}

// ctx = { themes:[{id,step,snd,label}], ayahList, hadithList, asma, tasPool, fatimaId }
function planDay(stateIn, key, ctx) {
  const st = JSON.parse(JSON.stringify(stateIn || emptyState()));
  const old = st.days && st.days[key];
  if (old && old.v === PLAN_V) return { day: old, state: st, reused: true };
  if (old) {
    // same day planned with an older layout: keep the same picks, only rebuild the reels' settings
    const o = old.slots, tas = ctx.tasPool.find(x => x.id === o.tasbeeh.t.id) || Object.assign({}, o.tasbeeh.t, { target: o.tasbeeh.t.appTarget || o.tasbeeh.t.target });
    const day = { date: key, v: PLAN_V, themes: old.themes, slots: buildSlots(key, old.themes, tas, o.asma.d.names, ctx), posted: old.posted || {} };
    st.days[key] = day;
    return { day, state: st, reused: true };
  }
  const r = rng(seedOf("sirat-reels|" + key));
  const th = takeThemes(st, ctx.themes.map(t => t.id), 4, r);
  st.themeDeck = th.deck; st.themeCycle = th.cycle; st.lastThemes = th.out;
  if (!ctx.tasPool.length) throw new Error("tasbeeh list is empty");
  const tk = takeTasbeeh(st, ctx.tasPool, r);
  st.tasDeck = tk.deck; st.tasCycle = tk.cycle; st.lastTas = tk.item.id;
  const n = ctx.asma.length, i0 = ((st.asmaNext || 0) % n + n) % n, names = [];
  for (let k = 0; k < 3; k++) { const i = (i0 + k) % n, x = ctx.asma[i]; names.push({ n: i + 1, a: x.a, e: x.e, u: x.u }); }
  st.asmaNext = (i0 + 3) % n;

  const day = { date: key, v: PLAN_V, themes: th.out, slots: buildSlots(key, th.out, tk.item, names, ctx), posted: {} };
  st.days[key] = day;
  // keep only the last 21 days in the file
  Object.keys(st.days).sort().slice(0, -21).forEach(k => { delete st.days[k]; });
  return { day, state: st, reused: false };
}

module.exports = { SLOT_ORDER, pktKey, dayNumber, addDays, ofDay, planDay, emptyState, tasTimes, quoteDur, VLEAD, VEND, SHARE_HANDLE, SHARE_NAME };
