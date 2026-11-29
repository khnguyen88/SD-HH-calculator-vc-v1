"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect } = require("./_model.js");
const A = require("../lib/qaqc-adapter.js");

test("maps every structure, pipe, and drainage row", () => {
  const st = A.toEngineState(cleanModel());
  assert.equal(st.structures.length, 4);
  assert.equal(st.pipes.length, 3);
  assert.equal(st.drainage.length, 2);
});

test("pipe endpoints resolve to internal structure ids, not labels", () => {
  const m = cleanModel();
  const st = A.toEngineState(m);
  const byId = new Map(st.structures.map(s => [s.id, s.structureId]));
  for(let i = 0; i < m.pipes.length; i++){
    assert.equal(byId.get(st.pipes[i].fromStructureId), m.pipes[i].fromId,
      "pipe " + i + " fromStructureId mismapped");
    assert.equal(byId.get(st.pipes[i].toStructureId), m.pipes[i].toId,
      "pipe " + i + " toStructureId mismapped");
  }
});

test("computes slope from inverts and length", () => {
  const st = A.toEngineState(cleanModel());
  // (312.50 - 311.90) / 120 = 0.005
  assert.ok(Math.abs(st.pipes[0].slope - 0.005) < 1e-9);
});

test("links each drainage row to its structure by internal id", () => {
  const st = A.toEngineState(cleanModel());
  const byId = new Map(st.structures.map(s => [s.id, s.structureId]));
  assert.equal(byId.get(st.drainage[0].structureId === undefined
    ? null : st.structures.find(s => s.drainageAreaId === st.drainage[0].id).id),
    "I-1");
});

test("the outfall is force-elevated so the HGL walk has a start", () => {
  const st = A.toEngineState(cleanModel());
  const out = st.structures.find(s => s.structureId === "OUT-1");
  assert.equal(out.forceElev, true);
  assert.ok(Number.isFinite(Number(out.startElev)));
});

test("a dangling endpoint yields a null id rather than throwing", () => {
  const m = withDefect(mm => { mm.pipes[0].toId = "GHOST-9"; });
  const st = A.toEngineState(m);
  assert.equal(st.pipes[0].toStructureId, null);
});

test("blank numeric cells arrive as empty strings, not zeros", () => {
  const m = withDefect(mm => { mm.pipes[0].n = ""; });
  const st = A.toEngineState(m);
  assert.equal(st.pipes[0].n, "");
});

test("hglMethod is always hec22 after Spec 6", () => {
  const st = A.toEngineState(cleanModel());
  assert.equal(st.hydraulics.hglMethod, "hec22");
});
