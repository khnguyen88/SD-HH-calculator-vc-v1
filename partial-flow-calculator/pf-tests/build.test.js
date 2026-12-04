"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

test("built file is single, self-contained and offline", () => {
  execFileSync(process.execPath, [path.join(__dirname, "..", "build-pf.js")]);
  const html = fs.readFileSync(path.join(__dirname, "..", "partial-flow-calculator.html"), "utf8");
  assert.ok(html.includes("root.PF = PF"), "engine inlined");
  assert.ok(html.includes("root.PF_DATA = data"), "data inlined");
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /(src|href)\s*=\s*["']https?:/i);
  assert.doesNotMatch(html, /<link[^>]+stylesheet/i);
});
