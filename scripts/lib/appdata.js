// Reads everything the bot needs from a checkout of the app repo (qaza-salah).
// Nothing here is copied by hand: the theme list, the built-in tasbeeh, the data files and the
// public Supabase address/key are all read from the app's own files every day, so the bot follows the app.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SLOTS = ["daily", "morning", "evening", "after_fajr", "after_zuhr", "after_asr", "after_maghrib", "after_isha", "after_prayer", "bedtime", "weekday"];

function readJson(appDir, name) {
  return JSON.parse(fs.readFileSync(path.join(appDir, name), "utf8"));
}

// the 38 themes: run th-registry.js with a fake window, only to read ids / labels / step / sound type
function loadThemes(appDir) {
  const code = fs.readFileSync(path.join(appDir, "th-registry.js"), "utf8");
  const win = {};
  vm.runInNewContext(code, { window: win, WeakMap, Math, JSON });
  if (!win.TasThemes || !Array.isArray(win.TasThemes.list) || !win.TasThemes.list.length) throw new Error("th-registry.js: TasThemes.list not found");
  return win.TasThemes.list.map(t => ({ id: t.id, fam: t.fam, label: t.label, step: t.step, snd: t.snd, delay: t.delay }));
}

// same as cleanTas() in app.js
const str = (v, n) => String(v === undefined || v === null ? "" : v).slice(0, n);
function cleanTas(x) {
  if (!x || typeof x !== "object" || !x.id || !String(x.title || "").trim()) return null;
  const slot = SLOTS.indexOf(x.slot) >= 0 ? x.slot : "daily";
  const wd = Number(x.weekday), tg = Math.floor(Number(x.target));
  return { id: str(x.id, 60), title: str(x.title, 80), ar: str(x.ar, 3000), ur: str(x.ur, 3000), en: str(x.en, 3000), ctx: str(x.ctx, 3000), slot,
    weekday: slot === "weekday" && wd >= 0 && wd <= 6 && x.weekday !== null ? Math.floor(wd) : null, target: tg >= 1 && tg <= 100000 ? tg : 33 };
}

// the BUILTIN and BUNDLED tasbeeh lists, read straight out of app.js
function loadAppTasbeeh(appDir) {
  const src = fs.readFileSync(path.join(appDir, "app.js"), "utf8");
  const mb = src.match(/const BUNDLED = \(\[([\s\S]*?)\]\)\.map\(/);
  const mi = src.match(/const BUILTIN = \[[^\n]*\n([\s\S]*?)\n\s*\];/);
  if (!mb || !mi) throw new Error("app.js: BUILTIN / BUNDLED tasbeeh list not found (app code changed?)");
  const B = n => "00000000-0000-4000-8000-00000000000" + n;
  const builtin = vm.runInNewContext("[" + mi[1] + "]", { B });
  const bundled = vm.runInNewContext("[" + mb[1] + "]", {}).map(r => cleanTas({ id: r[0], title: r[1], ar: r[2], ur: r[3], en: r[4], ctx: r[5], slot: r[6], weekday: r[7], target: r[8] })).filter(Boolean);
  const fat = src.match(/const FATIMA = "([^"]+)"/);
  return { builtin: builtin.map(cleanTas).filter(Boolean), bundled, fatimaId: fat ? fat[1] : null };
}

// public Supabase address + publishable key from config.js (public by design; never the secret key)
function loadConfig(appDir) {
  const win = {};
  vm.runInNewContext(fs.readFileSync(path.join(appDir, "config.js"), "utf8"), { window: win });
  const c = win.APP_CONFIG || {};
  return { url: String(c.supabaseUrl || "").replace(/\/+$/, ""), key: String(c.supabaseAnonKey || "") };
}

async function fetchCloudTasbeeh(cfg) {
  if (!cfg.url || !cfg.key) throw new Error("config.js has no Supabase address");
  if (/^sb_secret_/.test(cfg.key)) throw new Error("config.js contains a SECRET key - refusing to use it");
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(cfg.url + "/rest/v1/rpc/tasbeeh_list", { method: "POST", signal: ctrl.signal,
      headers: { apikey: cfg.key, "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok) throw new Error("tasbeeh_list HTTP " + r.status);
    const j = await r.json();
    if (!Array.isArray(j)) throw new Error("tasbeeh_list: not a list");
    return j.map(cleanTas).filter(Boolean);
  } finally { clearTimeout(tm); }
}

// exactly like mergeLib() + pickTd() in app.js (without the Asma names, which have their own reel)
function tasbeehPool(base, bundled) {
  const have = {}; base.forEach(t => { have[t.id] = 1; });
  const lib = base.concat(bundled.filter(t => !have[t.id]));
  return lib.filter(t => t.ar && t.id.indexOf("asma-") !== 0 && (t.slot === "daily" || t.slot === "weekday" || t.slot.indexOf("after_") === 0));
}

module.exports = { readJson, loadThemes, loadAppTasbeeh, loadConfig, fetchCloudTasbeeh, tasbeehPool, cleanTas };
