// Spec 8b Task 0 — the engine must load under Node, not only in a browser.
//
// The QA/QC Checker recomputes imported values against this engine. If any part
// of that runs headless, `require` has to work. Before the dual-export guard,
// the engine's single `window.__calcEngine = {...}` assignment threw
// ReferenceError the moment the module was evaluated.
//
// This file deliberately exercises the *module boundary*, not the math. The
// math is already covered by run-tests.mjs and pinned by the characterization
// baseline. All this asserts is: it loads, it exports what the browser gets,
// and loading it did not invent a global.

import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push([true, name]);
  } catch (err) {
    results.push([false, name + " -- " + err.message]);
  }
}

test("engine loads under node without throwing", () => {
  const engine = require("../drainage-calculator/lib/calc-engine.js");
  assert.equal(typeof engine, "object");
  assert.notEqual(engine, null);
});

test("engine exports the same 54 names the browser destructures", () => {
  const engine = require("../drainage-calculator/lib/calc-engine.js");
  const names = Object.keys(engine);
  // The dev HTML destructures every export in one block. If that count drifts
  // without the destructure being updated, the browser gets `undefined` and
  // then a TypeError on first render. Asserting the exact number makes a
  // silent drift loud. If you ADD an export on purpose, bump this number and
  // add the name to the destructure block in the dev file in the same commit.
  assert.equal(names.length, 54, "expected 54 exports, got " + names.length);
});

test("a representative export is callable and returns real numbers", () => {
  const engine = require("../drainage-calculator/lib/calc-engine.js");
  // manningFullFlow is pure arithmetic with no state dependency, so it is safe
  // to call on a freshly-required module before setState has ever been called.
  // 24 in circular, n = 0.013, S = 1%.
  const got = engine.manningFullFlow(0.013, Math.PI * 1 * 1, 24, 0.01);
  assert.equal(got.R, 0.5, "R for a 24 in circle must be D/4 = 0.5 ft");
  assert.ok(got.V > 0 && Number.isFinite(got.V), "V must be a finite positive number");
  assert.ok(got.Qfull > 0 && Number.isFinite(got.Qfull), "Qfull must be finite positive");
});

test("requiring the engine does not create a global named __calcEngine", () => {
  require("../drainage-calculator/lib/calc-engine.js");
  // Under Node the module must hand back its exports via module.exports only.
  // If it also wrote a global, two consumers in one process would share
  // mutable engine state through the back door.
  assert.equal(
    typeof globalThis.__calcEngine,
    "undefined",
    "engine must not attach a global under node",
  );
});

let failed = 0;
for (const [ok, name] of results) {
  console.log((ok ? "  ok   " : "  FAIL ") + name);
  if (!ok) failed++;
}
console.log(`\n${results.length - failed} pass / ${failed} fail`);
process.exit(failed ? 1 : 0);
