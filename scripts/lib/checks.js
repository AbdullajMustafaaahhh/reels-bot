// Automatic video checks (instead of a human watching every reel).
"use strict";
const fs = require("fs");
const { execFileSync } = require("child_process");

const LIMITS = {
  width: 1080, height: 1920, maxBytes: 300 * 1024 * 1024,
  minMeanDb: -50,        // quieter than this = "silent"
  maxPeak: 1.0,          // sound samples above 1.0 before writing = clipping
  minFrameStd: 3, minFrameMean: 6
};

function run(cmd, args, opts) { return execFileSync(cmd, args, Object.assign({ encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }, opts || {})); }

function probe(file) {
  const j = JSON.parse(run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
  const v = j.streams.find(s => s.codec_type === "video"), a = j.streams.find(s => s.codec_type === "audio");
  const fr = v && v.r_frame_rate ? v.r_frame_rate.split("/").map(Number) : [0, 1];
  return { width: v && v.width, height: v && v.height, vcodec: v && v.codec_name, pix: v && v.pix_fmt, fps: +(fr[0] / fr[1]).toFixed(2),
    acodec: a && a.codec_name, arate: a && Number(a.sample_rate), channels: a && a.channels,
    duration: Number(j.format.duration), bytes: Number(j.format.size) };
}

// "moov" box must come before "mdat" (fast start), Meta asks for this
function moovFirst(file) {
  const fd = fs.openSync(file, "r"), b = Buffer.alloc(64 * 1024); fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
  let o = 0; while (o + 8 <= b.length) { const size = b.readUInt32BE(o), type = b.toString("ascii", o + 4, o + 8); if (type === "moov") return true; if (type === "mdat") return false; if (size < 8) break; o += size; }
  return false;
}

function loudness(file) {
  const r = require("child_process").spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-map", "0:a", "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const txt = String(r.stderr || "");
  const mean = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(txt), max = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(txt);
  return { meanDb: mean ? Number(mean[1] === "-inf" ? -999 : mean[1]) : -999, maxDb: max ? Number(max[1] === "-inf" ? -999 : max[1]) : -999 };
}

// grab a small grey picture at time t and measure brightness / detail
function frameStats(file, t) {
  const buf = execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "scale=54:96", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 20 });
  if (!buf.length) return { mean: 0, std: 0 };
  let s = 0; for (const x of buf) s += x; const mean = s / buf.length;
  let v = 0; for (const x of buf) v += (x - mean) * (x - mean);
  return { mean: +mean.toFixed(1), std: +Math.sqrt(v / buf.length).toFixed(1) };
}

// returns { ok, errors[], info }
function checkVideo(file, expect) {
  const errors = [], info = {};
  if (!fs.existsSync(file)) return { ok: false, errors: ["file does not exist: " + file], info };
  const p = probe(file); info.probe = p;
  if (p.width !== LIMITS.width || p.height !== LIMITS.height) errors.push("size is " + p.width + "x" + p.height + ", must be 1080x1920");
  if (p.vcodec !== "h264") errors.push("video codec is " + p.vcodec + ", must be h264");
  if (p.pix !== "yuv420p") errors.push("pixel format " + p.pix + ", must be yuv420p");
  if (!(p.fps >= 23 && p.fps <= 60)) errors.push("frame rate " + p.fps + " not in 23-60");
  if (p.acodec !== "aac") errors.push("audio codec is " + p.acodec + ", must be aac");
  if (!(p.arate <= 48000) || p.channels > 2) errors.push("audio must be max 48 kHz stereo");
  if (!(p.bytes < LIMITS.maxBytes)) errors.push("file too big: " + p.bytes + " bytes");
  if (expect && expect.dur) { const lo = Math.max(3, expect.dur - 0.6), hi = expect.dur + 0.6; if (!(p.duration >= lo && p.duration <= hi)) errors.push("duration " + p.duration.toFixed(2) + "s, planned " + expect.dur + "s"); }
  if (!(p.duration >= 3 && p.duration <= 900)) errors.push("duration " + p.duration + "s outside 3 s - 15 min");
  info.moovFirst = moovFirst(file); if (!info.moovFirst) errors.push("moov atom is not at the start (faststart missing)");
  const L = loudness(file); info.loudness = L;
  if (L.meanDb < LIMITS.minMeanDb) errors.push("audio is (almost) silent: mean " + L.meanDb + " dB");
  if (expect && expect.peak !== undefined) { info.peak = +expect.peak.toFixed(3); if (expect.peak > LIMITS.maxPeak) errors.push("audio clips (peak " + expect.peak.toFixed(2) + " > 1.0)"); }
  const times = [Math.min(1.5, p.duration * .2), p.duration * .5, Math.max(0, p.duration - 1.5)];
  info.frames = times.map(t => Object.assign({ t: +t.toFixed(2) }, frameStats(file, t.toFixed(2))));
  info.frames.forEach(f => { if (f.mean < LIMITS.minFrameMean || f.std < LIMITS.minFrameStd) errors.push("frame at " + f.t + "s looks blank (mean " + f.mean + ", detail " + f.std + ")"); });
  if (expect && expect.fit && expect.fit.ok === false) errors.push("text does not fit the panel (height " + expect.fit.height + "/" + expect.fit.maxHeight + ", widest line " + expect.fit.maxLine + "/" + expect.fit.maxWidth + ")");
  return { ok: errors.length === 0, errors, info };
}

module.exports = { checkVideo, probe, LIMITS };
