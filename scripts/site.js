#!/usr/bin/env node
// Builds the phone page out/site/index.html: today's reels with a Download button and a "Copy caption" button.
// Also writes each caption as <date>-<slot>.txt and a short log/<date>.json in the repo.
"use strict";
const fs = require("fs");
const path = require("path");
const { SLOT_ORDER } = require("./lib/picker");

const ROOT = path.join(__dirname, "..");
const SITE = path.join(ROOT, "out", "site");
const NAMES = { ayat: "Ayat of the Day", hadees: "Hadees of the Day", tasbeeh: "Tasbeeh of the Day", asma: "Allah ke 3 naam" };
const TIMES = { ayat: "12:30", hadees: "13:30", tasbeeh: "15:30", asma: "16:30" };   // suggested upload times (PKT)
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const plan = JSON.parse(fs.readFileSync(path.join(ROOT, "out", "plan.json"), "utf8"));
const repPath = path.join(SITE, "report.json");
const report = fs.existsSync(repPath) ? JSON.parse(fs.readFileSync(repPath, "utf8")) : { date: plan.date, slots: {} };

// remove old captions / pages so only today's files are published
for (const f of fs.readdirSync(SITE)) if (/\.txt$/.test(f) && !f.startsWith(plan.date + "-")) fs.unlinkSync(path.join(SITE, f));

const cards = SLOT_ORDER.map((slot, i) => {
  const s = plan.slots[slot], r = report.slots[slot] || { ok: false, errors: ["not rendered"] };
  const base = plan.date + "-" + slot, mp4 = base + ".mp4", txt = base + ".txt";
  fs.writeFileSync(path.join(SITE, txt), s.caption + "\n");
  const head = '<h2>' + (i + 1) + '. ' + NAMES[slot] + '</h2><p class="sub">Theme ' + esc(s.theme) + ' \u00B7 ' + Math.round(r.dur || s.dur) + ' second \u00B7 upload ' + TIMES[slot] + ' ke qareeb</p>';
  if (!r.ok || !fs.existsSync(path.join(SITE, mp4))) {
    return '<section class="card bad">' + head + '<p>Yeh reel aaj automatic check mein fail hui, is liye yahan nahi hai. GitHub ne aap ko email kiya hoga.</p><p class="err">' + esc((r.errors || []).join("; ")) + '</p></section>';
  }
  return '<section class="card">' + head +
    '<video src="' + mp4 + '#t=3" controls playsinline preload="metadata"></video>' +
    '<a class="btn" href="' + mp4 + '" download="' + mp4 + '">\u2B07 Video download</a>' +
    '<textarea id="c' + i + '" readonly rows="8">' + esc(s.caption) + '</textarea>' +
    '<button class="btn alt" onclick="cp(' + i + ',this)">\u{1F4CB} Caption copy</button>' +
    '</section>';
}).join("\n");

const html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<meta name="robots" content="noindex"><title>Aaj ki Reels \u00B7 ' + plan.date + '</title><style>' +
  'body{margin:0;font-family:system-ui,sans-serif;background:#0f1a17;color:#eee}main{max-width:520px;margin:auto;padding:14px}' +
  'h1{font-size:20px;margin:6px 0}h2{font-size:17px;margin:0 0 2px}.sub{color:#9bb;font-size:13px;margin:0 0 10px}' +
  '.card{background:#17261f;border-radius:14px;padding:14px;margin:14px 0}.bad{border:2px solid #c55}.err{color:#f99;font-size:12px}' +
  'video{width:100%;border-radius:10px;background:#000;aspect-ratio:9/16}textarea{width:100%;box-sizing:border-box;margin-top:10px;background:#0c1512;color:#ddd;border:1px solid #2c4;border-radius:8px;padding:8px;font-size:13px}' +
  '.btn{display:block;text-align:center;margin-top:10px;padding:13px;border-radius:10px;background:#2f9e6b;color:#fff;font-size:16px;font-weight:600;text-decoration:none;border:0;width:100%;box-sizing:border-box}.alt{background:#c9a24a}' +
  '</style></head><body><main><h1>Aaj ki Reels \u00B7 ' + plan.date + '</h1><p class="sub">Har reel: Download dabayein \u2192 Instagram mein Reel banayein \u2192 Caption copy karke paste karein.</p>' +
  cards + '<p class="sub">Yeh page roz subah khud badal jata hai.</p></main>' +
  '<script>function cp(i,b){var t=document.getElementById("c"+i);function ok(){b.textContent="\\u2705 Copy ho gaya";setTimeout(function(){b.textContent="\\uD83D\\uDCCB Caption copy"},2000)}' +
  'if(navigator.clipboard){navigator.clipboard.writeText(t.value).then(ok,function(){t.select();document.execCommand("copy");ok()})}else{t.select();document.execCommand("copy");ok()}}</script></body></html>';
fs.writeFileSync(path.join(SITE, "index.html"), html);
fs.writeFileSync(path.join(SITE, ".nojekyll"), "");

// short log in the repo (what was made, which themes, ok or not)
fs.mkdirSync(path.join(ROOT, "log"), { recursive: true });
const log = { date: plan.date, slots: {} };
SLOT_ORDER.forEach(slot => { const s = plan.slots[slot], r = report.slots[slot] || {}; log.slots[slot] = { ok: !!r.ok, theme: s.theme, item: s.key, seconds: r.dur || s.dur, errors: r.errors || [] }; });
fs.writeFileSync(path.join(ROOT, "log", plan.date + ".json"), JSON.stringify(log, null, 1) + "\n");
console.log("Page built: " + SLOT_ORDER.filter(s => (report.slots[s] || {}).ok).length + "/4 reels ready.");
