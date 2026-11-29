"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const { cleanModel } = require("./_model.js");
const A = require("../lib/qaqc-adapter.js");

// The engine is a browser script attaching window.__calcEngine. Give it a
// window, evaluate it, and pull the global back out.
function loadEngine(){
  const src = fs.readFileSync(path.join(__dirname, "..", "..",
    "drainage-calculator", "lib", "calc-engine.js"), "utf8");
  const sandbox = { window: {} };
  new Function("window", src)(sandbox.window);
  assert.ok(sandbox.window.__calcEngine, "calc-engine did not attach");
  return sandbox.window.__calcEngine;
}

const engine = loadEngine();
const RC = require("../lib/qaqc-recompute.js");

test("returns one recomputed row per pipe, in model order", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  assert.equal(r.pipes.length, m.pipes.length);
  assert.equal(r.pipes[0].fromId, "I-1");
  assert.equal(r.pipes[2].toId, "OUT-1");
});

test("computes finite capacity and velocity for every pipe", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  for(const p of r.pipes){
    assert.ok(Number.isFinite(p.qFull), p.fromId + " qFull not finite");
    assert.ok(p.qFull > 0, p.fromId + " qFull not positive");
    assert.ok(Number.isFinite(p.velocity), p.fromId + " velocity not finite");
  }
});

test("resolves a finite HGL elevation at every structure", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  for(const s of r.structures){
    assert.ok(Number.isFinite(s.hgl),
      s.structureId + " HGL not finite — check the outfall pin");
  }
});

test("uses a fresh seen-set per structure", () => {
  // If seen were shared, later structures would short-circuit to NaN.
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  const finite = r.structures.filter(s => Number.isFinite(s.hgl)).length;
  assert.equal(finite, m.structures.length);
});

test("carries the stored side alongside the recomputed side", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  assert.ok(r.stored, "missing stored bundle");
  assert.equal(r.stored.pipes.length, m.pipes.length);
  assert.equal(r.stored.drainage.length, m.drainage.length);
});

test("restores the engine's previous state so callers are not surprised", () => {
  const m = cleanModel();
  const before = engine.getState();
  RC.recompute(m, A.toEngineState(m), engine);
  assert.strictEqual(engine.getState(), before);
});
