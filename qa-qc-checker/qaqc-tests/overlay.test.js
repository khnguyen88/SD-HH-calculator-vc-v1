"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

test("the default overlay adds nothing", () => {
  const base = R.run(cleanModel(), cleanRecomputed());
  const none = R.run(cleanModel(), cleanRecomputed(), { overlay: "none" });
  assert.equal(none.length, base.length);
});

test("an overlay only adds rules — never removes or downgrades one", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  const base = R.run(m, rc);
  const over = R.run(m, rc, { overlay: "pgco" });
  assert.ok(over.length > base.length, "overlay added nothing");

  const sevById = new Map(base.map(f => [f.ruleId + "|" + f.target.id,
                                          f.severity]));
  for(const f of over){
    const key = f.ruleId + "|" + f.target.id;
    if(!sevById.has(key)) continue; // an added rule
    assert.equal(f.severity, sevById.get(key),
      key + " severity changed under overlay — overlays must be additive");
  }
  for(const key of sevById.keys()){
    assert.ok(over.some(f => f.ruleId + "|" + f.target.id === key),
      key + " disappeared under overlay");
  }
});

test("overlay rule ids are namespaced and do not collide with the base", () => {
  const baseIds = new Set(R.rules.map(r => r.id));
  for(const r of R.OVERLAYS.pgco){
    assert.match(r.id, /^PGC-\d{3}$/, "bad overlay id: " + r.id);
    assert.ok(!baseIds.has(r.id), "overlay id collides with base: " + r.id);
  }
});

test("an unknown overlay throws rather than silently checking nothing", () => {
  assert.throws(
    () => R.run(cleanModel(), cleanRecomputed(), { overlay: "atlantis" }),
    /unknown jurisdiction overlay/i);
});
