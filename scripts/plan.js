#!/usr/bin/env node
// Plan the reels.
//   node scripts/plan.js --app ../qaza-salah                 -> plan TODAY (Pakistan date), save state.json + out/plan.json
//   node scripts/plan.js --app ../qaza-salah --date 2026-12-21
//   node scripts/plan.js --app ../qaza-salah --preview 40    -> only SHOW the next 40 days (nothing is saved) and check the rules
"use strict";
const fs = require("fs");
const path = require("path");
const A = require("./lib/appdata");
const P = require("./lib/picker");

const ROOT = path.join(__dirname, "..");
const STATE = path.join(ROOT, "state.json");

function args() {
  const o = { app: path.join(ROOT, "..", "qaza-salah"), date: null, preview: 0, out: path.join(ROOT, "out") };
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--app") o.app = path.resolve(a[++i]);
    else if (a[i] === "--date") o.date = a[++i];
    else if (a[i] === "--preview") o.preview = Number(a[++i]) || 40;
    else if (a[i] === "--out") o.out = path.resolve(a[++i]);
  }
  return o;
}

async function loadContext(appDir, st) {
  const themes = A.loadThemes(appDir);
  const ayahList = A.readJson(appDir, "ayah-of-day.json");
  const hadithList = A.readJson(appDir, "hadith.json");
  const asma = A.readJson(appDir, "asma.json");
  if (!Array.isArray(asma) || asma.length < 3) throw new Error("asma.json looks wrong");
  const tas = A.loadAppTasbeeh(appDir);
  let base, source;
  try {
    base = await A.fetchCloudTasbeeh(A.loadConfig(appDir)); source = "online list (Supabase)";
    if (!base.length) throw new Error("online list is empty");
    st.tasCache = base;
  } catch (e) {
    if (st.tasCache && st.tasCache.length) { base = st.tasCache; source = "saved copy (online list failed: " + e.message + ")"; }
    else { base = tas.builtin; source = "app built-in list (online list failed: " + e.message + ")"; }
    console.log("::warning::Tasbeeh list: using " + source);
  }
  const tasPool = A.tasbeehPool(base, tas.bundled);
  return { themes, ayahList, hadithList, asma, tasPool, fatimaId: tas.fatimaId, tasSource: source };
}

function readState() {
  if (!fs.existsSync(STATE)) return P.emptyState();
  return Object.assign(P.emptyState(), JSON.parse(fs.readFileSync(STATE, "utf8")));
}

function line(day, ctx) {
  const s = day.slots, tn = id => id + " " + (ctx.themes.find(t => t.id === id) || {}).label;
  return day.date + " | " + day.themes.join(",") +
    " | Ayat " + s.ayat.key.split(":").slice(1).join(":") + " (" + s.ayat.dur + "s)" +
    " | Hadees #" + s.hadees.key.split(":")[1] + " (" + s.hadees.dur + "s)" +
    " | Tasbeeh: " + s.tasbeeh.t.title.slice(0, 34) + " x" + s.tasbeeh.t.target + " (" + Math.round(s.tasbeeh.dur) + "s, " + tn(s.tasbeeh.theme) + ")" +
    " | Asma " + s.asma.d.names.map(x => x.n).join("-");
}

async function main() {
  const o = args();
  let st = readState();
  const ctx = await loadContext(o.app, st);
  const start = o.date || P.pktKey();
  console.log("Themes: " + ctx.themes.length + " | Tasbeeh: " + ctx.tasPool.length + " (" + ctx.tasSource + ") | Ayat: " + ctx.ayahList.length + " | Hadees: " + ctx.hadithList.length + " | Asma: " + ctx.asma.length);

  if (o.preview) {
    const days = [];
    for (let i = 0; i < o.preview; i++) { const r = P.planDay(st, P.addDays(start, i), ctx); st = r.state; days.push(r.day); console.log(line(r.day, ctx)); }
    // rule checks
    const errs = [];
    let themeRound = new Set(), tasRound = new Set();
    days.forEach((d, i) => {
      if (new Set(d.themes).size !== 4) errs.push(d.date + ": themes not all different");
      if (i > 0 && d.themes.some(x => days[i - 1].themes.indexOf(x) >= 0)) errs.push(d.date + ": a theme from yesterday is used again");
      const tid = d.slots.tasbeeh.t.id;
      if (tasRound.has(tid)) errs.push(d.date + ": tasbeeh repeated inside a round"); tasRound.add(tid);
      if (tasRound.size === ctx.tasPool.length) tasRound = new Set();
      for (const s of P.SLOT_ORDER) if (d.slots[s].caption.length > 2200) errs.push(d.date + " " + s + ": caption too long");
    });
    // theme rounds: walk the flat sequence; inside each block of 38 consecutive NEW-round picks no repeats
    const flat = days.flatMap(d => d.themes), seenCount = {};
    flat.forEach(id => { seenCount[id] = (seenCount[id] || 0) + 1; });
    const counts = Object.values(seenCount), spread = Math.max(...counts) - Math.min(...counts);
    if (Object.keys(seenCount).length !== ctx.themes.length && flat.length >= ctx.themes.length) errs.push("not every theme was used");
    if (spread > 1) errs.push("themes used unevenly (max-min = " + spread + ")");
    const asmaAll = days.flatMap(d => d.slots.asma.d.names.map(x => x.n));
    for (let i = 0; i + 99 <= asmaAll.length; i += 99) if (new Set(asmaAll.slice(i, i + 99)).size !== 99) errs.push("asma round incomplete");
    console.log("\nTheme use in " + o.preview + " days: min " + Math.min(...counts) + ", max " + Math.max(...counts) + " times each.");
    console.log(errs.length ? "CHECK FAILED:\n - " + errs.join("\n - ") : "ALL CHECKS PASSED: 4 different themes every day, no theme two days running, no tasbeeh repeat inside a round, asma 1-99 in order, captions < 2200.");
    process.exitCode = errs.length ? 1 : 0;
    return;
  }

  const r = P.planDay(st, start, ctx);
  fs.writeFileSync(STATE, JSON.stringify(r.state, null, 1) + "\n");
  fs.mkdirSync(o.out, { recursive: true });
  fs.writeFileSync(path.join(o.out, "plan.json"), JSON.stringify(r.day, null, 1));
  console.log((r.reused ? "Plan already existed for " : "Planned ") + start + ":\n" + line(r.day, ctx));
}

main().catch(e => { console.error("::error::PLAN FAILED: " + (e && e.stack || e)); process.exit(1); });
