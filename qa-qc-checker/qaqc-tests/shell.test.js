"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { cleanModel } = require("./_model.js");

const BUILT = path.join(__dirname, "..", "qa-qc-checker.html");

function boot(){
  const html = fs.readFileSync(BUILT, "utf8");
  const dom = new JSDOM(html, { runScripts: "dangerously" });
  return dom.window;
}

test("the built file loads with all five globals attached", () => {
  const w = boot();
  for(const g of ["__calcEngine","__xlsxShapeReader","__qaqcAdapter",
                  "__qaqcRecompute","__qaqcRules","__qaqcShell"]){
    assert.ok(w[g], g + " missing from the built file");
  }
});

test("check() runs the whole pipeline and returns findings", () => {
  const w = boot();
  const out = w.__qaqcShell.check(cleanModel(), "none");
  assert.ok(Array.isArray(out.findings));
  assert.ok(out.findings.length >= 38);
});

test("every rule in the catalog produced at least one finding row", () => {
  const w = boot();
  const out = w.__qaqcShell.check(cleanModel(), "none");
  const seen = new Set(out.findings.map(f => f.ruleId));
  for(const r of w.__qaqcRules.rules){
    assert.ok(seen.has(r.id), r.id + " produced no row at all — a rule that "
      + "emits nothing is invisible to the reviewer");
  }
});

test("findings are rendered as HTML with escaped content", () => {
  const w = boot();
  const model = JSON.parse(JSON.stringify(cleanModel()));
  // Rename the structure AND the pipe endpoint together so the network stays
  // consistent, then invert the first pipe so GEO-001 fires with a target.id
  // that carries the malicious string. Without a tripped rule, no finding
  // pins the string into target.id and the escape assertion is vacuous.
  model.structures[0].structureId = "<script>x</script>";
  model.pipes[0].fromId = "<script>x</script>";
  model.pipes[0].dsInvert = model.pipes[0].usInvert + 1.0;  // GEO-001 fail
  const out = w.__qaqcShell.check(model, "none");
  const html = out.findings.map(f => f.target.id).join("");
  assert.ok(html.includes("<script>"),
    "the model should carry the raw string; escaping happens at render");
  // And the rendered DOM must not contain a live script element.
  assert.equal(w.document.querySelectorAll("#findings script").length, 0);
});
