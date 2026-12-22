#!/usr/bin/env node
// Render the day's reels from out/plan.json into out/site/<date>-<slot>.mp4 and check every video.
//   node scripts/render.js --app ../qaza-salah                (all 4)
//   node scripts/render.js --app ../qaza-salah --slot ayat    (only one)
// Writes out/site/report.json: for each slot ok / errors / checks. A failed slot is NOT posted later.
"use strict";
const fs = require("fs");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const { extract } = require("./lib/appcode");
const { checkVideo } = require("./lib/checks");
const { SLOT_ORDER } = require("./lib/picker");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp3": "audio/mpeg", ".svg": "image/svg+xml" };

function args() {
  const o = { app: path.join(ROOT, "..", "qaza-salah"), plan: path.join(ROOT, "out", "plan.json"), out: path.join(ROOT, "out", "site"), slots: SLOT_ORDER.slice() };
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--app") o.app = path.resolve(a[++i]);
    else if (a[i] === "--plan") o.plan = path.resolve(a[++i]);
    else if (a[i] === "--out") o.out = path.resolve(a[++i]);
    else if (a[i] === "--slot") o.slots = [a[++i]];
  }
  return o;
}

// tiny local web server: "/" = the render page, "/appcode.js" = code taken from app.js, "/bot/*" = render/, everything else = the app folder
function serve(appDir) {
  const appcode = extract(appDir);
  const send = (res, file) => {
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }); res.end(data);
    });
  };
  const safe = (base, p) => { const f = path.normalize(path.join(base, decodeURIComponent(p))); return f.startsWith(base) ? f : null; };
  const srv = http.createServer((req, res) => {
    const u = req.url.split("?")[0];
    if (u === "/" || u === "/index.html") return send(res, path.join(ROOT, "render", "page.html"));
    if (u === "/appcode.js") { res.writeHead(200, { "Content-Type": TYPES[".js"] }); return res.end(appcode); }
    const f = u.startsWith("/bot/") ? safe(path.join(ROOT, "render"), u.slice(5)) : safe(appDir, u.startsWith("/app/") ? u.slice(5) : u.slice(1));
    if (!f) { res.writeHead(403); return res.end(); }
    send(res, f);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r({ srv, port: srv.address().port })));
}

function jobFor(slot, s) {
  const j = { slot, kind: s.kind, theme: s.theme, dur: s.dur, heading: s.heading, sub: s.sub };
  if (s.kind === "tasbeeh") Object.assign(j, { t: s.t, times: s.times, isFatima: s.isFatima, fixedSec: s.fixedSec, noIntro: s.noIntro });
  else j.d = s.d;
  return j;
}

async function renderOne(browser, port, job, file) {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  const errs = [];
  page.on("pageerror", e => errs.push(String(e && e.message || e)));
  page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  try {
    await page.goto("http://127.0.0.1:" + port + "/", { waitUntil: "load" });
    const ready = await page.evaluate(() => !!(window.R && window.APP && window.TasThemes));
    if (!ready) throw new Error("render page did not load: " + errs.join(" | "));
    const info = await page.evaluate(j => window.R.init(j), job);
    // sound first
    const au = await page.evaluate(() => window.R.audio());
    const wav = file.replace(/\.mp4$/, ".wav");
    fs.writeFileSync(wav, Buffer.from(au.wav, "base64"));
    // frames -> ffmpeg (H.264 + AAC, moov atom at the start)
    const tmp = file.replace(/\.mp4$/, ".part.mp4");
    const ff = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", "30", "-i", "-", "-i", wav,
      "-map", "0:v", "-map", "1:a", "-vf", "scale=in_range=full:out_range=tv,format=yuv420p", "-color_range", "tv", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "20", "-r", "30",
      "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2", "-t", String(info.dur), "-movflags", "+faststart", "-f", "mp4", tmp], { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((res, rej) => { ff.on("error", rej); ff.on("close", c => (c === 0 ? res() : rej(new Error("ffmpeg exit " + c)))); });
    const write = b => new Promise(r => { if (ff.stdin.write(b)) r(); else ff.stdin.once("drain", r); });
    const t0 = Date.now(), B = 12;
    for (let i = 0; i < info.N; i += B) {
      const fr = await page.evaluate(([a, b]) => window.R.frames(a, b, .92), [i, B]);
      for (const f of fr) await write(Buffer.from(f, "base64"));
      if (i % 300 === 0) console.log("  " + job.slot + ": frame " + i + "/" + info.N + " (" + Math.round((Date.now() - t0) / 1000) + "s)");
    }
    ff.stdin.end(); await done;
    fs.renameSync(tmp, file); fs.unlinkSync(wav);
    if (errs.length) console.log("::warning::page messages for " + job.slot + ": " + errs.slice(0, 5).join(" | "));
    return { info, peak: au.peak, seconds: Math.round((Date.now() - t0) / 1000) };
  } finally { await page.close(); }
}

async function main() {
  const o = args();
  const plan = JSON.parse(fs.readFileSync(o.plan, "utf8"));
  fs.mkdirSync(o.out, { recursive: true });
  // never leave an old video that could be posted by mistake: the folder only ever holds today's files
  for (const f of fs.readdirSync(o.out)) if (/\.(mp4|wav)$/.test(f) && !f.startsWith(plan.date + "-")) fs.unlinkSync(path.join(o.out, f));
  const repPath = path.join(o.out, "report.json");
  let report = fs.existsSync(repPath) ? JSON.parse(fs.readFileSync(repPath, "utf8")) : null;
  if (!report || report.date !== plan.date) report = { date: plan.date, slots: {} };

  const { srv, port } = await serve(o.app);
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"], executablePath: process.env.CHROMIUM_PATH || undefined });
  let failed = 0;
  try {
    for (const slot of o.slots) {
      const s = plan.slots[slot]; if (!s) throw new Error("no slot " + slot + " in plan");
      const file = path.join(o.out, plan.date + "-" + slot + ".mp4");
      if (fs.existsSync(file)) fs.unlinkSync(file);
      console.log("Rendering " + slot + " (" + s.kind + ", theme " + s.theme + ", " + s.dur + " s)...");
      let r = null, chk;
      try {
        r = await renderOne(browser, port, jobFor(slot, s), file);
        chk = checkVideo(file, { dur: r.info.dur, peak: r.peak, fit: r.info.fit });
      } catch (e) { chk = { ok: false, errors: ["render failed: " + (e && e.message || e)], info: {} }; }
      report.slots[slot] = { ok: chk.ok, file: path.basename(file), theme: s.theme, kind: s.kind, key: s.key, dur: r ? r.info.dur : s.dur, fit: r && r.info.fit, renderSeconds: r && r.seconds, errors: chk.errors, checks: chk.info, caption: s.caption };
      if (!chk.ok) { failed++; console.log("::error::" + slot + " reel FAILED the checks and will NOT be posted: " + chk.errors.join("; ")); if (fs.existsSync(file)) fs.unlinkSync(file); }
      else console.log("  OK " + slot + ": " + chk.info.probe.width + "x" + chk.info.probe.height + ", " + chk.info.probe.duration.toFixed(1) + " s, " + (chk.info.probe.bytes / 1048576).toFixed(1) + " MB, sound " + chk.info.loudness.meanDb + " dB");
      fs.writeFileSync(repPath, JSON.stringify(report, null, 1));
    }
  } finally { await browser.close(); srv.close(); }
  if (failed) process.exitCode = 1;
}

main().catch(e => { console.error("::error::RENDER FAILED: " + (e && e.stack || e)); process.exit(1); });
