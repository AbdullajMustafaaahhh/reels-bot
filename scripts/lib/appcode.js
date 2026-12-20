// Takes the Reel drawing code OUT of the app's own app.js (by name), so the bot always draws exactly what the app draws.
// Nothing is copied by hand: if the app changes the quote layout or a theme, the bot follows automatically.
// If a piece cannot be found (the app code was renamed), this fails loudly instead of drawing something wrong.
"use strict";
const fs = require("fs");
const path = require("path");

// from `start`, find the end of a balanced {...} / (...) / [...] block, skipping strings, regexes are not used in these parts
function blockEnd(src, start) {
  let depth = 0, i = start, q = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i); continue; }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i) + 1; continue; }
    if (c === "{" || c === "(" || c === "[") depth++;
    else if (c === "}" || c === ")" || c === "]") { depth--; if (depth === 0) return i + 1; }
  }
  throw new Error("unbalanced code block");
}

function fn(src, name) {
  const i = src.indexOf("function " + name + "(");
  if (i < 0) throw new Error("app.js: function " + name + " not found");
  const b = src.indexOf("{", src.indexOf(")", i));
  return src.slice(i, blockEnd(src, b));
}
// `const NAME = ...;` up to the end of that statement (one line or one bracketed value)
function cst(src, name) {
  const re = new RegExp("(const|let|var) " + name + "\\s*=");
  const m = re.exec(src); if (!m) throw new Error("app.js: const " + name + " not found");
  const i = m.index; let j = i + m[0].length;
  while (src[j] === " ") j++;
  if ("{[(".indexOf(src[j]) >= 0) { j = blockEnd(src, j); while (src[j] !== ";" && src[j] !== "," && src[j] !== "\n") j++; }
  else { j = src.indexOf(";", j); }
  return src.slice(i, j).replace(/,$/, "") + ";";
}
// a single declaration that is part of a `const A = 1, B = 2;` line
function cstOne(src, name) {
  const m = new RegExp("\\b" + name + "\\s*=\\s*(\"[^\"]*\"|[0-9.]+)").exec(src);
  if (!m) throw new Error("app.js: " + name + " not found");
  return "const " + name + " = " + m[1] + ";";
}

function extract(appDir) {
  const src = fs.readFileSync(path.join(appDir, "app.js"), "utf8");
  const parts = [
    cstOne(src, "SW"), cstOne(src, "SHT"),
    cstOne(src, "SHARE_HANDLE"), cstOne(src, "SHARE_NAME"),
    cstOne(src, "SUN_DONE_AR"), cstOne(src, "SUN_DONE_EN"),
    cstOne(src, "VLEAD"), cstOne(src, "VEND"), cstOne(src, "VSTEP"),
    cst(src, "FPH"), cst(src, "fatimaPhase"),
    fn(src, "shBrand"), fn(src, "shWrap"), fn(src, "shPlan"), fn(src, "shDrawText"), fn(src, "shThemeBg"),
    fn(src, "vidFrame"),
    cst(src, "DROPS"), fn(src, "dropSound"), fn(src, "loadDrops"), fn(src, "playDropSample")
  ];
  const hook = src.match(/TasThemes\.hooks\.drop = [^\n]*/);
  if (!hook) throw new Error("app.js: TasThemes.hooks.drop not found");
  parts.push(hook[0]);
  const exportNames = ["SW", "SHT", "SHARE_HANDLE", "SHARE_NAME", "SUN_DONE_AR", "SUN_DONE_EN", "VLEAD", "VEND", "VSTEP", "FPH", "fatimaPhase",
    "shBrand", "shWrap", "shPlan", "shDrawText", "shThemeBg", "vidFrame", "DROPS", "loadDrops"];
  return "(function(){\n\"use strict\";\n" + parts.join("\n") + "\nwindow.APP = {" + exportNames.join(", ") + "};\n})();\n";
}

module.exports = { extract };
