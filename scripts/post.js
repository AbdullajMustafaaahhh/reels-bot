#!/usr/bin/env node
// Posts one of today's reels to Instagram with the official Instagram Graph API.
// Usage: node scripts/post.js --slot ayat|hadees|tasbeeh|asma [--date YYYY-MM-DD] [--dry]
// Secrets (GitHub Actions secrets only, never printed): IG_USER_ID, IG_ACCESS_TOKEN.
// The video and caption are read from the public page the daily run published (the API needs a public video link).
"use strict";
const fs = require("fs");
const { spawnSync, execSync } = require("child_process");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SITE = "https://abdullajmustafaaahhh.github.io/reels-bot";
const GRAPH = "https://graph.facebook.com/v21.0";
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : d; };
const DRY = args.includes("--dry");
let slot = opt("slot");
const DUE = { asma: "11:00", tasbeeh: "13:30", ayat: "15:30", hadees: "16:30" };   // Pakistan time
const pkt = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);   // today in Pakistan
const date = opt("date", pkt);
if (slot !== "auto" && slot !== "all" && !DUE[slot]) { console.error("Use --slot auto|ayat|hadees|tasbeeh|asma"); process.exit(2); }

const UID = process.env.IG_USER_ID, TOKEN = process.env.IG_ACCESS_TOKEN;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logPath = path.join(ROOT, "log", date + ".json");

// never let the token appear in a message
const clean = s => String(s).split(TOKEN || "\u0000").join("***");
async function api(method, url, body) {
  const res = await fetch(url, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/x-www-form-urlencoded" }, body: body ? new URLSearchParams(body).toString() : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error("Instagram API " + res.status + ": " + clean(JSON.stringify(j.error || j)));
  return j;
}


// "all" mode: one long run that posts the day's reels in order, each at its time but never closer than 1 hour apart.
// It does not depend on GitHub's unreliable scheduler: it starts right after the daily reels are published.
async function runAll() {
  const t0 = Date.now(), LIMIT = Number(process.env.POST_LIMIT_MIN || 335) * 60000;
  for (const s of Object.keys(DUE)) {
    const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, "utf8")) : null;
    if (!log || !log.slots) { console.log("No reels for " + date + " - nothing to post."); return; }
    const L = log.slots[s];
    if (!L || !L.ok || (L.instagram && L.instagram.id)) continue;
    const last = Object.values(log.slots).map(v => v.instagram && Date.parse(v.instagram.at)).filter(Boolean).sort().pop() || 0;
    const at = Math.max(Date.parse(date + "T" + DUE[s] + ":00+05:00"), last ? last + 60 * 60000 : 0);
    const wait = at - Date.now();
    if (wait > 0) {
      const left = LIMIT - (Date.now() - t0);
      console.log("Waiting " + Math.round(wait / 60000) + " minutes before posting " + s + " (due " + DUE[s] + " PKT, 1 hour after the previous reel)...");
      if (wait > left) {   // GitHub stops a job after 6 hours: wait what we can, then ask for a fresh run that carries on
        await sleep(Math.max(left, 0));
        fs.writeFileSync("continue.flag", "1");
        console.log("Time budget of this run is used up - a new run will carry on.");
        return;
      }
      await sleep(wait);
    }
    const r = spawnSync(process.execPath, [__filename, "--slot", s, "--date", date], { stdio: "inherit", env: process.env });
    if (r.status !== 0) { console.error("::error::Posting " + s + " failed - stopping so Meta is not hammered."); process.exit(1); }
    if (process.env.GITHUB_ACTIONS) {   // remember it right away (never post twice, even if the run is stopped later)
      try {
        execSync('git config user.name "reels-bot" && git config user.email "41898282+github-actions[bot]@users.noreply.github.com" && git add log/ && (git diff --cached --quiet || git commit -q -m "Posted ' + s + '") && git pull -q --rebase && git push -q', { stdio: "inherit" });
      } catch (e) { console.log("::warning::Could not save the posted mark for " + s + ": " + e.message); }
    }
  }
  console.log("All of today's reels are done.");
}

(async () => {
  if (slot === "all") return runAll();
  const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, "utf8")) : null;
  if (slot === "auto") {
    // catch-up mode: post the first reel whose time has passed and which is not posted yet (one per run)
    if (!log || !log.slots) { console.log("Today's reels are not ready yet - nothing to do."); return; }
    // keep at least 55 minutes between two posts (Meta can block an account that posts in quick bursts)
    const last = Object.values(log.slots).map(v => v.instagram && Date.parse(v.instagram.at)).filter(Boolean).sort().pop();
    if (last && Date.now() - last < 55 * 60000) { console.log("Last post was " + Math.round((Date.now() - last) / 60000) + " minutes ago - waiting for the 1 hour gap."); return; }
    const nowPkt = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(11, 16);
    slot = Object.keys(DUE).find(k => DUE[k] <= nowPkt && log.slots[k] && log.slots[k].ok && !(log.slots[k].instagram && log.slots[k].instagram.id));
    if (!slot) { console.log("Nothing due right now (" + nowPkt + " PKT)."); return; }
    console.log("Due now: " + slot);
  }
  if (!log || !log.slots || !log.slots[slot]) throw new Error("No log for " + date + " (daily run not finished?)");
  const L = log.slots[slot];
  if (!L.ok) { console.log("Reel " + slot + " failed its checks today - NOT posting."); return; }
  if (L.instagram && L.instagram.id) { console.log("Already posted (" + L.instagram.id + ") - nothing to do."); return; }

  const base = SITE + "/" + date + "-" + slot;
  const videoUrl = base + ".mp4";
  const caption = (await (await fetch(base + ".txt")).text()).trim().slice(0, 2200);
  const head = await fetch(videoUrl, { method: "HEAD" });
  if (!head.ok) throw new Error("Video is not online yet: " + videoUrl + " (" + head.status + ")");
  if (!caption) throw new Error("Caption is empty");
  console.log("Reel: " + slot + " " + date + " | video " + Math.round(Number(head.headers.get("content-length") || 0) / 1e6) + " MB | caption " + caption.length + " characters");
  if (DRY) { console.log("DRY RUN - nothing posted.\n---\n" + caption.slice(0, 200)); return; }
  if (!UID || !TOKEN) throw new Error("IG_USER_ID / IG_ACCESS_TOKEN secret is missing");

  // 1) make the reel container, 2) wait until Instagram has processed it, 3) publish
  const c = await api("POST", GRAPH + "/" + UID + "/media", { media_type: "REELS", video_url: videoUrl, caption, share_to_feed: "true" });
  let status = "IN_PROGRESS";
  for (let i = 0; i < 60 && status === "IN_PROGRESS"; i++) {
    await sleep(10000);
    const s = await api("GET", GRAPH + "/" + c.id + "?fields=status_code,status");
    status = s.status_code;
    if (status === "ERROR" || status === "EXPIRED") throw new Error("Instagram could not process the video: " + clean(JSON.stringify(s)));
  }
  if (status !== "FINISHED") throw new Error("Instagram did not finish processing in 10 minutes (status " + status + ")");
  const p = await api("POST", GRAPH + "/" + UID + "/media_publish", { creation_id: c.id });
  console.log("Posted! Instagram media id " + p.id);
  L.instagram = { id: p.id, at: new Date().toISOString() };
  fs.writeFileSync(logPath, JSON.stringify(log, null, 1) + "\n");
})().catch(e => { console.error("::error::" + clean(e.message)); process.exit(1); });
