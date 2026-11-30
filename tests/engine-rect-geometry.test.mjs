// Spec 7b Tasks 6 and 7: rectangular branch in pipeGeometry + per-barrel
// division in calcPipeRow.
//
// Before this change, calc-engine's pipeGeometry handled circular and
// elliptical only — a rectangular pipe fell through, got parsed as
// elliptical, failed TABLE46 lookup, and returned null. calcPipeRow then
// reported null Qfull so the pipe could not be sized. This file pins the
// new behaviour: rectangular gets true A, P, R; calcPipeRow honours
// row.barrelCount with a |1 default for backward compat.
//
// The characterization baseline must NOT move (checked by run-tests.mjs).
// New behaviour only affects rectangular pipes (not in baseline) and
// multi-barrel pipes (not in baseline).

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../drainage-calculator/lib/calc-engine.js");

// pipeGeometry depends on setState being called at least once so it has a
// state reference (ellipticalLookup consults state.table46). A minimal
// state suffices.
engine.setState({
  pipes: [], structures: [], drainage: [], kb: [], pipeMaterials: [],
  rainfall: {}, hydraulics: {}, project: "",
});

test("pipeGeometry returns true area for a 36x24 rectangular pipe", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "36x24" });
  assert.ok(got, "pipeGeometry must not return null for rectangular");
  assert.equal(got.areaSf, 864 / 144);
});

test("pipeGeometry returns true R for a 36x24 rectangular pipe", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "36x24" });
  // R_full = B*H / (2*(B+H)) in inches; convert to ft by /12.
  //        = 864 / (2*60) = 7.2 in = 0.6 ft
  assert.ok(got.hydraulicRadiusFt, "pipeGeometry must expose hydraulicRadiusFt");
  assert.ok(Math.abs(got.hydraulicRadiusFt - 0.6) < 1e-9,
    `R_full = 0.6 ft for 36x24, got ${got.hydraulicRadiusFt}`);
});

test("pipeGeometry's equivDiamIn for rectangular is the hydraulic-radius-equivalent", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "36x24" });
  // 2*B*H/(B+H) = 1728/60 = 28.8 in.
  assert.equal(got.equivDiamIn, 2 * 36 * 24 / (36 + 24));
});

test("pipeGeometry parses size as WxH regardless of case", () => {
  const a = engine.pipeGeometry({ shape: "rectangular", size: "36X24" });
  const b = engine.pipeGeometry({ shape: "rectangular", size: "36x24" });
  assert.equal(a.areaSf, b.areaSf);
  assert.equal(a.hydraulicRadiusFt, b.hydraulicRadiusFt);
});

test("pipeGeometry returns null when rectangular size is empty", () => {
  // Dimension defaulting (2026-11-30): size "36" alone now defaults to
  // the square 36x36 (see engine-dim-defaulting.test.mjs). Only a
  // truly empty size returns null.
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "" }), null);
});

test("circular pipeGeometry carries hydraulicRadiusFt = D/48 (unchanged math)", () => {
  const got = engine.pipeGeometry({ shape: "circular", size: "24" });
  assert.equal(got.equivDiamIn, 24);
  assert.ok(Math.abs(got.hydraulicRadiusFt - 24 / 48) < 1e-9);
});

test("calcPipeRow doubles Qfull for a 2-barrel pipe vs 1-barrel", () => {
  const base = {
    shape: "circular", size: "24", n: "0.013", slope: "0.005", length: "100",
    upstreamInvert: "", downstreamInvert: "",
  };
  const one = engine.calcPipeRow({ ...base, barrelCount: 1 });
  const two = engine.calcPipeRow({ ...base, barrelCount: 2 });
  assert.ok(Math.abs(two.V - one.V) < 1e-9,
    "velocity must not change with barrel count");
  assert.ok(Math.abs(two.Qfull - 2 * one.Qfull) < 1e-6,
    `Qfull must double: 1-barrel=${one.Qfull}, 2-barrel=${two.Qfull}`);
});

test("calcPipeRow treats missing barrelCount as 1 (backward compat)", () => {
  const row = {
    shape: "circular", size: "24", n: "0.013", slope: "0.005", length: "100",
    upstreamInvert: "", downstreamInvert: "",
  };
  const r = engine.calcPipeRow(row);
  assert.ok(r.Qfull > 0, "no barrelCount should default to 1, not to NaN");
});

test("calcPipeRow computes a positive Qfull for a 36x24 rectangular pipe", () => {
  const r = engine.calcPipeRow({
    shape: "rectangular", size: "36x24", n: "0.013", slope: "0.005",
    length: "100", barrelCount: 1,
    upstreamInvert: "", downstreamInvert: "",
  });
  assert.ok(r.Qfull !== null && r.Qfull > 0,
    `rectangular pipe must produce a numeric Qfull, got ${r.Qfull}`);
});
