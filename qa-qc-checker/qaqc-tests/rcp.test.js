"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

const T = R.THRESHOLDS;
function run(model, rc, id){
  return R.run(model, rc).filter(f => f.ruleId === id);
}

test("RCP-001 passes when stored and recomputed design Q agree", () => {
  const m = cleanModel();
  assert.equal(run(m, cleanRecomputed(m), "RCP-001")[0].severity, "pass");
});

test("RCP-001 warns on a divergence past the warn tolerance", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].designQ = rc.pipes[0].designQ * (1 + T.rcpRelWarn * 2);
  const got = run(m, rc, "RCP-001");
  assert.equal(got[0].severity, "warn");
  assert.equal(got[0].target.id, "I-1→MH-1");
});

test("RCP-001 fails on a divergence past the fail tolerance", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].designQ = rc.pipes[0].designQ * (1 + T.rcpRelFail * 2);
  assert.equal(run(m, rc, "RCP-001")[0].severity, "fail");
});

test("RCP-002 and RCP-003 compare their own fields", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].qFull = rc.pipes[0].qFull * 1.5;
  assert.equal(run(m, rc, "RCP-002")[0].severity, "fail");
  // Velocity untouched, so RCP-003 must still pass.
  assert.equal(run(m, rc, "RCP-003")[0].severity, "pass");
});

test("RCP-004 uses an absolute Tc tolerance, not relative", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.drainage[0].tc = rc.drainage[0].tc + T.rcpTcFailMin * 2;
  assert.equal(run(m, rc, "RCP-004")[0].severity, "fail");
});

test("RCP-006 uses an absolute HGL tolerance in feet", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].hgl = rc.pipes[0].hgl + T.rcpHglFailFt * 2;
  const got = run(m, rc, "RCP-006");
  assert.equal(got[0].severity, "fail");
  assert.match(got[0].actual, /ft/);
});

test("a missing stored value reports info, never a spurious divergence", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes.forEach(p => { p.designQ = NaN; });
  const got = run(m, rc, "RCP-001");
  assert.equal(got[0].severity, "info");
  assert.match(got[0].detail, /no stored value/i);
});

test("a zero stored value does not produce an infinite relative error", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].designQ = 0;
  const got = run(m, rc, "RCP-001");
  assert.ok(["warn","fail"].includes(got[0].severity));
  assert.ok(!/Infinity|NaN/.test(got[0].actual), "leaked Infinity/NaN: "
    + got[0].actual);
});
