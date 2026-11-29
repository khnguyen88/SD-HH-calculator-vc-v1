"use strict";
/* Shared harness: boot the built app in jsdom and hand back its window + doc.
   Keeps each test file terse and avoids three ad-hoc copies of `boot()` that
   drift apart. check() still needs a model explicitly — this helper only owns
   the DOM/script boot step. */
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const BUILT = path.join(__dirname, "..", "qa-qc-checker.html");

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
  return { win, doc, dom };
}

module.exports = { loadShell };
