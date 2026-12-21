#!/usr/bin/env node
// Test: for every theme and every tasbeeh, does the text fit? Prints which tasbeeh get the intro,
// and saves contact sheets (one counter frame per theme) for the longest tasbeeh into out/test-text/.
//   node scripts/test-text.js --app ../qaza-salah
"use strict";
const fs = require("fs");
const path = require("path");
const http = require("http");
const { chromium } = require("playwright");
const { extract } = require("./lib/appcode");
const A = require("./lib/appdata");
const P = require("./lib/picker");

const ROOT = path.join(__dirname, "..");
const app = path.resolve(process.argv[process.argv.indexOf("--app") + 1] || path.join(ROOT, "..", "qaza-salah"));
const OUT = path.join(ROOT, "out", "test-text");

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const themes = A.loadThemes(app), tas = A.loadAppTasbeeh(app);
  let base; try { base = await A.fetchCloudTasbeeh(A.loadConfig(app)); } catch (e) { base = tas.builtin; }
  const pool = A.tasbeehPool(base, tas.bundled);
  const code = extract(app);
  const srv = http.createServer((q, s) => {
    const u = decodeURIComponent(q.url.split("?")[0]);
    const f = u === "/" ? path.join(ROOT, "render", "page.html") : u === "/appcode.js" ? null : u.startsWith("/bot/") ? path.join(ROOT, "render", u.slice(5)) : path.join(app, u.replace(/^\/app\//, "/"));
    if (u === "/appcode.js") { s.writeHead(200, { "Content-Type": "text/javascript" }); return s.end(code); }
    fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { "Content-Type": f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "text/javascript" : f.endsWith(".woff2") ? "font/woff2" : "application/octet-stream" }); s.end(d); });
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port, browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:" + port + "/");
  const sheets = {};
  const longest = pool.slice().sort((a, b) => b.ar.length - a.ar.length);
  const rows = [];
  for (const th of themes) {
    const res = [];
    for (const t of pool) {
      const T = P.tasTimes(t, th);
      const info = await page.evaluate(j => window.R.init(j), { kind: "tasbeeh", theme: th.id, dur: T.dur, t, times: T, isFatima: t.id === tas.fatimaId && t.target === 100 });
      res.push({ t, info });
    }
    rows.push(th.id + ": intro for " + res.filter(x => x.info.fit.intro).length + "/" + pool.length + (res.some(x => x.info.fit.ok === false) ? "  INTRO TEXT DOES NOT FIT!" : ""));
    // frames: longest tasbeeh WITHOUT intro (must fit the theme box) and the longest of all (with intro: counter part)
    const noIntro = res.filter(x => !x.info.fit.intro).sort((a, b) => b.t.ar.length - a.t.ar.length)[0];
    for (const [tag, x] of [["fit", noIntro], ["long", res.find(r => r.t.id === longest[0].id)]]) {
      if (!x) continue;
      const T = P.tasTimes(x.t, th);
      const info = await page.evaluate(j => window.R.init(j), { kind: "tasbeeh", theme: th.id, dur: T.dur, t: x.t, times: T, isFatima: false });
      const L = info.dur - T.dur, fi = Math.round((L + Math.min(T.dur - 4, 3)) * 30);
      const [jpg] = await page.evaluate(i => window.R.frames(i, 1, .8), fi);
      (sheets[tag] = sheets[tag] || []).push({ id: th.id, file: path.join(OUT, tag + "-" + th.id + ".jpg") });
      fs.writeFileSync(path.join(OUT, tag + "-" + th.id + ".jpg"), Buffer.from(jpg, "base64"));
    }
  }
  await browser.close(); srv.close();
  console.log(rows.join("\n"));
  console.log("\nLongest tasbeeh: " + longest[0].title + " (" + longest[0].ar.length + " letters)");
  console.log("Frames saved in " + OUT);
}
main().catch(e => { console.error(e); process.exit(1); });
