// Runs inside headless Chromium. Draws one reel frame by frame with the app's own code (window.APP + window.TasThemes)
// and mixes its sound with OfflineAudioContext. The Node script (scripts/render.js) calls R.init, R.frames, R.audio.
(function () {
  "use strict";
  const A = window.APP, FPS = 30, SR = 44100, PANEL_TOP = 510, PANEL_H = 880, MAXW = 720;
  const S = { job: null, th: null, cv: null, ctx: null, logo: null, frame: null, mix: null, dur: 0, N: 0 };
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("image " + src)); im.src = src; });

  // ---------- Allah ke 3 naam: same panel, colours and fonts as the app's quote layout ----------
  function asmaPlan(ctx, d) {
    let plan = null;
    for (let a = 120; a >= 30; a -= 2) {
      const e = Math.round(a * .44), u = Math.round(a * .42), gap = Math.round(a * .55), blocks = [];
      let tot = 0, maxLine = 0;
      d.names.forEach((x, i) => {
        ctx.direction = "rtl"; ctx.font = "700 " + a + "px AmiriLocal, serif"; const la = A.shWrap(ctx, x.a, MAXW);
        la.forEach(l => { maxLine = Math.max(maxLine, ctx.measureText(l).width); });
        ctx.direction = "ltr"; ctx.font = "italic " + e + "px Georgia, serif"; const tr = x.n + " \u00B7 " + x.e; maxLine = Math.max(maxLine, ctx.measureText(tr).width);
        ctx.direction = "rtl"; ctx.font = "400 " + u + "px NastaliqLocal, serif"; const lu = A.shWrap(ctx, x.u, MAXW);
        lu.forEach(l => { maxLine = Math.max(maxLine, ctx.measureText(l).width); });
        const h = la.length * a * 1.55 + e * 1.6 + lu.length * u * 2.05;
        blocks.push({ la, tr, lu, h }); tot += h + (i ? gap : 0);
      });
      plan = { a, e, u, gap, blocks, tot, maxLine };
      if (tot <= PANEL_H && maxLine <= MAXW + 2) break;
    }
    return plan;
  }
  function asmaDraw(ctx, p, d, alpha) {
    const W = A.SW; let y = PANEL_TOP + (PANEL_H - p.tot) / 2;
    ctx.save(); ctx.globalAlpha = alpha; ctx.shadowColor = "rgba(0,0,0,.65)"; ctx.shadowBlur = 10; ctx.textAlign = "center";
    p.blocks.forEach((b, i) => {
      if (i) y += p.gap;
      ctx.direction = "rtl"; ctx.fillStyle = "#fff6d8"; ctx.font = "700 " + p.a + "px AmiriLocal, serif";
      b.la.forEach(l => { y += p.a * 1.55; ctx.fillText(l, W / 2, y - p.a * .42); });
      ctx.direction = "ltr"; ctx.fillStyle = "#f0d27a"; ctx.font = "italic " + p.e + "px Georgia, serif";
      y += p.e * 1.6; ctx.fillText(b.tr, W / 2, y - p.e * .35);
      ctx.direction = "rtl"; ctx.fillStyle = "#efe7cb"; ctx.font = "400 " + p.u + "px NastaliqLocal, serif";
      b.lu.forEach(l => { y += p.u * 2.05; ctx.fillText(l, W / 2, y - p.u * .6); });
    });
    ctx.direction = "ltr"; ctx.fillStyle = "#f0d27a"; ctx.font = "700 46px Georgia, serif"; ctx.fillText(d.ref, W / 2, 1470);
    ctx.restore();
  }

  // the quote layout of the app: does everything fit inside the panel?
  function quoteFit(ctx, plan) {
    let maxLine = 0;
    const m = (font, dir, lines) => { ctx.font = font; ctx.direction = dir; lines.forEach(l => { maxLine = Math.max(maxLine, ctx.measureText(l).width); }); };
    m("700 " + plan.a + "px AmiriLocal, serif", "rtl", plan.la);
    m("400 " + plan.u + "px NastaliqLocal, serif", "rtl", plan.lu);
    m(plan.e + "px Georgia, serif", "ltr", plan.le);
    return { fontPx: plan.a, height: Math.round(plan.tot), maxHeight: PANEL_H, maxLine: Math.round(maxLine), maxWidth: MAXW, ok: plan.tot <= PANEL_H && maxLine <= MAXW + 2 };
  }

  // How wide (at 44px Amiri bold) the Arabic may be so it still fits the text box of each theme family,
  // worked out from the box sizes in the app's theme files (lines x width, scaled from the smallest font), with room for word wrap.
  function textLimit(mod) {
    const box = { sun: [3, 640, 40], tf: [3, 640, 40], oa: [3, 640, 36], mb: [3, 640, 36], sh: [2, 290, 30], f5: [1, 600, 30], f6: [2, 330, 30], f7: [1, 620, 44] }[mod] || [1, 600, 44];
    const raw = box[0] * box[1] * 44 / box[2];
    return Math.round(box[0] === 1 ? raw : raw * .8);
  }
  // first words of the Arabic + "…", as long as they fit `maxW` at 44px
  function shortAr(ctx, ar, maxW) {
    ctx.direction = "rtl"; ctx.font = "700 44px AmiriLocal, serif";
    const w = String(ar).replace(/\s+/g, " ").trim().split(" "); let out = w[0];
    for (let i = 1; i < w.length; i++) { const t = out + " " + w[i]; if (ctx.measureText(t + " \u2026").width > maxW) break; out = t; }
    return out + " \u2026";
  }

  const HEAD_Y = { C: [540, 64], D: [600, 58], F: [172, 58] };
  // heading at the top of the picture ("Ayat of the Day" ...), with an optional Urdu line under it
  function drawHeading(ctx, text, sub) {
    if (!text) return;
    const W = A.SW;
    ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.shadowColor = "rgba(0,0,0,.7)"; ctx.shadowBlur = 12;
    // tasbeeh themes whose own text sits in the top area: put the heading in the free gap instead (never over their text)
    const hy = (S.job && S.job.kind === "tasbeeh" && S.th && HEAD_Y[S.th.id[0]]) || null;
    const y = sub ? 150 : (hy ? hy[0] : 250), fpx = hy ? hy[1] : 68;
    ctx.direction = "ltr"; ctx.fillStyle = "#f6e3a1"; ctx.font = "700 " + fpx + "px Georgia, serif";
    ctx.fillText(text, W / 2, y);
    ctx.fillStyle = "rgba(246,227,161,.75)"; ctx.fillRect(W / 2 - 90, y + 28, 180, 3);
    if (sub) { ctx.direction = "rtl"; ctx.fillStyle = "#ffffff"; ctx.font = "400 46px NastaliqLocal, serif"; ctx.fillText(sub, W / 2, 262); }
    ctx.restore();
  }

  async function init(job) {
    S.job = job;
    await Promise.all([document.fonts.load("700 60px AmiriLocal"), document.fonts.load("400 40px AmiriLocal"), document.fonts.load("400 40px NastaliqLocal")]);
    const fontsOk = document.fonts.check("700 60px AmiriLocal") && document.fonts.check("400 40px NastaliqLocal");
    if (!fontsOk) throw new Error("app fonts did not load");
    S.th = TasThemes.list.find(t => t.id === job.theme);
    if (!S.th) throw new Error("theme " + job.theme + " not found");
    S.logo = await loadImg("/app/icon-192.png");
    S.cv = document.createElement("canvas"); S.cv.width = A.SW; S.cv.height = A.SHT; S.ctx = S.cv.getContext("2d");
    const ctx = S.ctx, th = S.th, dur = job.dur;
    S.dur = dur; S.N = Math.round(dur * FPS);
    let fit;
    const head = el => drawHeading(ctx, job.heading, job.sub);
    if (job.kind === "quote") {
      const d = job.d, plan = A.shPlan(ctx, d); fit = quoteFit(ctx, plan);
      // makeQuoteReel() in app.js + a heading on top ("Ayat of the Day" ...)
      S.frame = el => { A.shThemeBg(ctx, th, S.logo, el); head(el); const a = clamp01((el - .5) / 1.2) * clamp01((dur - el) / .7); if (a > 0) A.shDrawText(ctx, plan, d, a); };
      S.mix = off => { if (th.snd === "tally") TasThemes.amb(off, off.destination, 0, dur, "wind", 1); else th.pad(off, off.destination, 0, dur, 1); };
    } else if (job.kind === "asma") {
      const d = job.d, plan = asmaPlan(ctx, d);
      fit = { fontPx: plan.a, height: Math.round(plan.tot), maxHeight: PANEL_H, maxLine: Math.round(plan.maxLine), maxWidth: MAXW, ok: plan.tot <= PANEL_H && plan.maxLine <= MAXW + 2 };
      S.frame = el => { A.shThemeBg(ctx, th, S.logo, el); head(el); const a = clamp01((el - .5) / 1.2) * clamp01((dur - el) / .7); if (a > 0) asmaDraw(ctx, plan, d, a); };
      S.mix = off => { if (th.snd === "tally") TasThemes.amb(off, off.destination, 0, dur, "wind", 1); else th.pad(off, off.destination, 0, dur, 1); };
    } else if (job.kind === "tasbeeh") {
      // 1) a title card: heading "Tasbeeh of the Day" + the full text in the app's quote panel
      // 2) the counter, exactly like makeTasVideo() in app.js. A long text (e.g. Ayat ul Kursi) does not fit a theme's small
      //    text box (some only one line), so the counter then shows only the first words + "…" (the card showed it all).
      const t0 = job.t, T0 = job.times;
      const lim = textLimit(th.mod);
      ctx.direction = "rtl"; ctx.font = "700 44px AmiriLocal, serif";
      const arW = ctx.measureText(t0.ar || "").width;
      const long = !job.isFatima && (arW > lim || (t0.en || "").length > 110);
      const d = { ar: t0.ar, ur: t0.ur || "", en: t0.en || "", ref: t0.title + " \u00B7 " + t0.target + "x" };
      const plan = A.shPlan(ctx, d);
      let L = long ? Math.round(Math.min(25, Math.max(10, 8 + ((d.ar.length + d.ur.length * .4 + d.en.length * .5) / 60)))) : 5;
      let T = T0;
      if (job.fixedSec) {
        // under 100 counts: the whole reel is fixedSec (30 s); the counting speed is set to fill it
        L = Math.max(4, Math.min(L, job.fixedSec - A.VLEAD - A.VEND - T0.steps * .6));
        const step = (job.fixedSec - L - A.VLEAD - A.VEND) / T0.steps;
        T = { per: T0.per, steps: T0.steps, step, dur: +(job.fixedSec - L).toFixed(3) };
      }
      const taps = []; for (let k = 0; k < t0.target; k++) taps.push(A.VLEAD + Math.floor(k / T.per) * T.step);
      const V = { taps, th };
      const t = long ? Object.assign({}, t0, { ar: arW > lim ? shortAr(ctx, t0.ar, Math.min(lim, 600)) : t0.ar, en: "" }) : t0;
      fit = Object.assign(quoteFit(ctx, plan), { intro: L, shortened: long, arWidth44: Math.round(arW), boxLimit44: lim, stepSec: +T.step.toFixed(3) });
      if (job.noIntro) L = 0;      // all tasbeeh except Ayat ul Kursi: no title card, straight into the animated counter
      const introFrame = el => { A.shThemeBg(ctx, th, S.logo, el); head(el); const a = clamp01((el - .4) / .8) * clamp01((L - el) / .6); if (a > 0) A.shDrawText(ctx, plan, d, a); };
      S.dur = +(L + T.dur).toFixed(3); S.N = Math.round(S.dur * FPS);
      S.frame = el => { if (el < L) introFrame(el); else { A.vidFrame(ctx, V, t, el - L, T, job.isFatima); head(el); } };
      S.mix = off => {
        if (L > 0) { if (th.snd === "tally") TasThemes.amb(off, off.destination, 0, L, "wind", 1); else th.pad(off, off.destination, 0, L, 1); }
        th.pad(off, off.destination, L, T.dur, 1);
        for (let s = 0; s < T.steps; s++) th.click(off, off.destination, L + A.VLEAD + s * T.step + (th.delay || 0), 1, s % 3);
      };
    } else throw new Error("unknown kind " + job.kind);
    return { N: S.N, dur: S.dur, fit, theme: th.id + " " + th.label, snd: th.snd };
  }

  // frames i0 .. i0+n-1 as JPEG (base64, without the data: prefix)
  function frames(i0, n, q) {
    const out = [];
    for (let i = i0; i < Math.min(S.N, i0 + n); i++) {
      S.frame(Math.min(S.dur - .001, i / FPS));
      out.push(S.cv.toDataURL("image/jpeg", q || .92).slice(23));
    }
    return out;
  }

  // the sound, as a 16-bit stereo WAV (base64)
  async function audio() {
    const len = Math.ceil(SR * S.dur), off = new OfflineAudioContext(2, len, SR);
    if (S.th.snd === "oasis") { const b = await A.loadDrops(off); if (!b) throw new Error("water-drop samples did not load"); }
    S.mix(off);
    const buf = await off.startRendering();
    const L = buf.getChannelData(0), Rr = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, n = buf.length;
    const ab = new ArrayBuffer(44 + n * 4), v = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, "RIFF"); v.setUint32(4, 36 + n * 4, true); ws(8, "WAVE"); ws(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); ws(36, "data"); v.setUint32(40, n * 4, true);
    // some theme sounds peak a little above 1.0: lower the WHOLE track just enough (no clipping, same sound)
    let raw = 0; for (let i = 0; i < n; i++) raw = Math.max(raw, Math.abs(L[i]), Math.abs(Rr[i]));
    const gain = raw > .97 ? .97 / raw : 1;
    let o = 44, peak = 0;
    for (let i = 0; i < n; i++) {
      const x = L[i] * gain, y = Rr[i] * gain;
      peak = Math.max(peak, Math.abs(x), Math.abs(y));
      v.setInt16(o, Math.max(-1, Math.min(1, x)) * 32767, true); v.setInt16(o + 2, Math.max(-1, Math.min(1, y)) * 32767, true); o += 4;
    }
    const u8 = new Uint8Array(ab); let s = ""; const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return { wav: btoa(s), peak, rawPeak: raw, gain };
  }

  window.R = { init, frames, audio };
})();
