"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

function only(model, id){
  return R.run(model, cleanRecomputed(model)).filter(f => f.ruleId === id);
}

test("GEO-001 passes on a clean model", () => {
  const got = only(cleanModel(), "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-001 fails when the downstream invert is higher", () => {
  const m = withDefect(mm => { mm.pipes[0].dsInvert = 312.95; });
  const got = only(m, "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "fail");
  assert.equal(got[0].target.id, "I-1→MH-1");
  assert.match(got[0].actual, /\+0\.45 ft/);
});

test("GEO-001 ignores a pipe with a blank invert instead of reporting NaN", () => {
  const m = withDefect(mm => { mm.pipes[1].usInvert = ""; });
  const got = only(m, "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-001 treats a 0.00 invert as present, not missing", () => {
  const m = withDefect(mm => {
    mm.pipes[0].usInvert = 0.00; mm.pipes[0].dsInvert = 0.50;
  });
  const got = only(m, "GEO-001");
  assert.equal(got[0].severity, "fail");
});
