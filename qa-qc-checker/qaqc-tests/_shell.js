"use strict";
/* Shared harness: boot the built app in jsdom and hand back its window + doc.
   Keeps each test file terse and avoids three ad-hoc copies of `boot()` that
   drift apart. check() still needs a model explicitly — this helper only owns
   the DOM/script boot step. */
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const BUILT = path.join(__dirname, "..", "qa-qc-checker.html");

/* Cross-realm array normalizer. jsdom runs scripts in its own realm, so
   arrays produced inside the window (SheetNames, !cols, etc.) use a
   different Array prototype than node's. assert.deepStrictEqual sees
   that prototype mismatch and fails with "same structure but not
   reference-equal". We rebuild returned objects with host-realm literals
   so tests can assert against plain JSON without caring where the object
   was built. Pure test infrastructure — the shell itself is unchanged. */
function toHostRealm(v){
  if(v == null || typeof v !== "object") return v;
  if(Array.isArray(v)){
    // Array.from forces a host-realm Array; v.map keeps jsdom's realm
    // via Symbol.species, which defeats the whole point of normalizing.
    const out = [];
    for(let i = 0; i < v.length; i++) out.push(toHostRealm(v[i]));
    return out;
  }
  const out = {};
  for(const k of Object.keys(v)) out[k] = toHostRealm(v[k]);
  return out;
}

async function loadShell(){
  const html = fs.readFileSync(BUILT, "utf8");
  const dom = new JSDOM(html, { runScripts: "dangerously" });
  const win = dom.window;
  const doc = win.document;
  // Give init scripts a tick in case any defer to DOMContentLoaded.
  await new Promise((r) => setTimeout(r, 0));
  if(!win.__qaqcShell){
    throw new Error("__qaqcShell missing — built file did not boot");
  }
  // Wrap workbook-returning members so arrays land in the host realm.
  // The read-only-guarantee test passes a workbook in and checks it is
  // not mutated — pass it through unchanged so that check is honest.
  const origBuild = win.__qaqcShell.buildReportWorkbook;
  win.__qaqcShell.buildReportWorkbook = function(src){
    const wb = origBuild.call(this, src);
    return toHostRealm(wb);
  };
  const origOpts = win.__qaqcShell.getWriteOptions;
  win.__qaqcShell.getWriteOptions = function(){
    return toHostRealm(origOpts.call(this));
  };
  return { win, doc, dom };
}

module.exports = { loadShell };
