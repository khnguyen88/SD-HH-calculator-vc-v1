"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const rulesSrc = require("../lib/qaqc-rules.js");

test("exposes a catalog version and a rule array", () => {
  assert.match(rulesSrc.CATALOG_VERSION, /^\d+\.\d+\.\d+$/);
  assert.ok(Array.isArray(rulesSrc.rules));
  assert.ok(rulesSrc.rules.length > 0);
});

test("every rule declares id, category, title, citation, requires, eval", () => {
  for(const r of rulesSrc.rules){
    assert.match(r.id, /^(GEO|HYD|RCP|CHK|INT|PGC)-\d{3}$/, "bad id: " + r.id);
    assert.ok(["geometry","hydraulic","recompute","checklist","integrity"]
      .includes(r.category), r.id + " bad category: " + r.category);
    assert.ok(r.title && r.title.length > 0, r.id + " missing title");
    assert.ok(r.citation && r.citation.source, r.id + " missing citation.source");
    assert.ok(Array.isArray(r.requires), r.id + " missing requires[]");
    assert.equal(typeof r.eval, "function", r.id + " missing eval");
  }
});

test("rule ids are unique", () => {
  const seen = new Set();
  for(const r of rulesSrc.rules){
    assert.ok(!seen.has(r.id), "duplicate rule id: " + r.id);
    seen.add(r.id);
  }
});

test("a rule returning no findings produces exactly one pass row", () => {
  const out = rulesSrc.run(cleanModel(), cleanRecomputed());
  const geo1 = out.filter(f => f.ruleId === "GEO-001");
  assert.equal(geo1.length, 1);
  assert.equal(geo1[0].severity, "pass");
});

test("a missing required input produces an info row and never calls eval", () => {
  const m = withDefect(mm => { mm.pipes.forEach(p => { p.usInvert = ""; }); });
  const out = rulesSrc.run(m, cleanRecomputed(m));
  const geo1 = out.filter(f => f.ruleId === "GEO-001");
  assert.equal(geo1.length, 1);
  assert.equal(geo1[0].severity, "info");
  assert.match(geo1[0].detail, /not evaluated/i);
  assert.match(geo1[0].detail, /invUp/);
});

test("every finding conforms to the finding data model", () => {
  const out = rulesSrc.run(cleanModel(), cleanRecomputed());
  for(const f of out){
    assert.ok(f.ruleId, "missing ruleId");
    assert.ok(["fail","warn","info","pass"].includes(f.severity),
      f.ruleId + " bad severity: " + f.severity);
    assert.ok(f.category, f.ruleId + " missing category");
    assert.ok(f.target && f.target.kind && "id" in f.target,
      f.ruleId + " bad target");
    assert.ok(["pipe","structure","project"].includes(f.target.kind),
      f.ruleId + " bad target.kind");
    assert.ok(f.title, f.ruleId + " missing title");
    assert.ok(f.citation && f.citation.source, f.ruleId + " missing citation");
  }
});

test("an unknown requires key throws rather than silently passing", () => {
  const bogus = { id:"GEO-999", category:"geometry", title:"x",
    citation:{source:"x"}, requires:["notARealKey"], eval(){ return []; } };
  assert.throws(() => rulesSrc.runOne(bogus, cleanModel(), cleanRecomputed()),
    /unknown requires key/i);
});
