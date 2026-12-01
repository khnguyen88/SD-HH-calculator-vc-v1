"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

const T = R.THRESHOLDS;
function only(model, id, rc){
  return R.run(model, rc || cleanRecomputed(model)).filter(f => f.ruleId === id);
}
// Perturb one recomputed field on pipe 0.
function withRc(model, mutate){
  const rc = cleanRecomputed(model);
  mutate(rc);
  return rc;
}

test("no threshold was left unsourced", () => {
  for(const [k, v] of Object.entries(T)){
    assert.ok(Number.isFinite(v),
      "threshold " + k + " is not a number — still FROM_CITATION_TABLE?");
  }
});

test("HYD-001 fails below the minimum-velocity fail threshold", () => {
  const m = cleanModel();
  const rc = withRc(m, r => { r.pipes[0].velocity = T.vMinFail - 0.1; });
  assert.equal(only(m, "HYD-001", rc)[0].severity, "fail");
});

test("HYD-001 warns between the fail and warn velocity thresholds", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    r.pipes[0].velocity = (T.vMinFail + T.vMinWarn) / 2;
  });
  assert.equal(only(m, "HYD-001", rc)[0].severity, "warn");
});

test("HYD-001 passes at an adequate velocity", () => {
  assert.equal(only(cleanModel(), "HYD-001")[0].severity, "pass");
});

test("HYD-002 warns above the maximum-velocity threshold (no sourced hard fail exists)", () => {
  const m = cleanModel();
  const rc = withRc(m, r => { r.pipes[0].velocity = T.vMaxWarn + 1; });
  assert.equal(only(m, "HYD-002", rc)[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-002")[0].severity, "pass");
});

test("HYD-002 passes at exactly the maximum-velocity threshold", () => {
  const m = cleanModel();
  const rc = withRc(m, r => { r.pipes[0].velocity = T.vMaxWarn; });
  assert.equal(only(m, "HYD-002", rc)[0].severity, "pass");
});

test("HYD-003 fails below the minimum mainline pipe size", () => {
  const m = withDefect(mm => { mm.pipes[0].size = T.sizeMinFailIn - 1; });
  assert.equal(only(m, "HYD-003")[0].severity, "fail");
  assert.equal(only(cleanModel(), "HYD-003")[0].severity, "pass");
});

test("HYD-004 fails when capacity is below design Q", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    r.pipes[0].qFull = 2.00; r.pipes[0].designQ = 4.00;
  });
  const got = only(m, "HYD-004", rc);
  assert.equal(got[0].severity, "fail");
  assert.match(got[0].detail, /2\.00/);
  assert.equal(only(cleanModel(), "HYD-004")[0].severity, "pass");
});

test("HYD-005 fails below the minimum cover", () => {
  // Rim minus crown < coverMinFailFt.
  const m = withDefect(mm => {
    const crown = 312.50 + 18 / 12;
    mm.structures[0].rim = crown + T.coverMinFailFt - 0.1;
  });
  assert.equal(only(m, "HYD-005")[0].severity, "fail");
  assert.equal(only(cleanModel(), "HYD-005")[0].severity, "pass");
});

test("HYD-006 warns below the Tc floor", () => {
  const m = withDefect(mm => { mm.drainage[0].tc = T.tcMinWarnMin - 1; });
  assert.equal(only(m, "HYD-006")[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-006")[0].severity, "pass");
});

test("HYD-007 warns when Manning's n does not match the material", () => {
  const m = withDefect(mm => { mm.pipes[0].n = 0.009; });
  assert.equal(only(m, "HYD-007")[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-007")[0].severity, "pass");
});

test("HYD-008 fails when HGL is above the rim", () => {
  const m = cleanModel();
  const rc = withRc(m, r => { r.structures[0].hgl = 319.00; });
  assert.equal(only(m, "HYD-008", rc)[0].severity, "fail");
  assert.equal(only(cleanModel(), "HYD-008")[0].severity, "pass");
});

test("HYD-008 warns on inadequate rim clearance", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    r.structures[0].hgl = 318.00 - T.hglRimWarnFt / 2;
  });
  assert.equal(only(m, "HYD-008", rc)[0].severity, "warn");
});

test("HYD-009 warns on inadequate crown clearance", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    // Crown of pipe I-1→MH-1 is 312.50 + 1.50 = 314.00.
    r.structures[0].hgl = 314.00 + T.hglCrownWarnFt / 2;
    r.structures[0].crown = 314.00;
  });
  assert.equal(only(m, "HYD-009", rc)[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-009")[0].severity, "pass");
});

test("HYD-010 warns when the junction angle rule is not controlling-angle", () => {
  const m = withDefect(mm => { mm.config.junctionAngleRule = "flow-weighted"; });
  const got = only(m, "HYD-010");
  assert.equal(got[0].severity, "warn");
  assert.match(got[0].detail, /MCDOT/);
  assert.equal(only(cleanModel(), "HYD-010")[0].severity, "pass");
});

test("HYD-011 warns on an undeclared invert drop past the 2-ft PGCo trigger", () => {
  const m = withDefect(mm => { mm.pipes[2].usInvert = 309.00; });
  assert.equal(only(m, "HYD-011")[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-011")[0].severity, "pass");
});

test("HYD-011 stays silent on a sub-2-ft construction drop", () => {
  const m = withDefect(mm => { mm.pipes[2].usInvert = 310.60; });
  const got = only(m, "HYD-011");
  assert.ok(got.every(f => f.severity === "pass"),
    "expected no HYD-011 warn/fail below the 2-ft trigger, got "
      + JSON.stringify(got.map(f => f.severity)));
});
