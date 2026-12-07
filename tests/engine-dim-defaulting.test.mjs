// Dimension defaulting (2026-11-30): pipeGeometry defaults a missing
// WxH dim to the sibling for non-circular pipes. Rectangular with one
// dim becomes a square. Elliptical with one axis degenerates to a
// circle (ellipticalLookup does not cover equal-axis).
//
// The characterization baseline must NOT move. The 5 baseline pipes
// all carry both dims and never take the new branch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../drainage-calculator/lib/calc-engine.js");

// pipeGeometry depends on setState being called at least once.
engine.setState({
  pipes: [], structures: [], drainage: [], kb: [], pipeMaterials: [],
  rainfall: {}, hydraulics: {}, project: "",
});

test("rectangular w-only defaults h = w (square)", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "24" });
  assert.ok(got, "pipeGeometry returned null for size='24'");
  const ref = engine.pipeGeometry({ shape: "rectangular", size: "24x24" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("rectangular h-only defaults w = h (square, via 'x36')", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "x36" });
  assert.ok(got, "pipeGeometry returned null for size='x36'");
  const ref = engine.pipeGeometry({ shape: "rectangular", size: "36x36" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("elliptical span-only degenerates to circle of diameter span", () => {
  const got = engine.pipeGeometry({ shape: "elliptical", size: "30" });
  assert.ok(got, "pipeGeometry returned null for elliptical size='30'");
  const ref = engine.pipeGeometry({ shape: "circular", size: "30" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("elliptical rise-only degenerates to circle of diameter rise", () => {
  const got = engine.pipeGeometry({ shape: "elliptical", size: "x42" });
  assert.ok(got, "pipeGeometry returned null for elliptical size='x42'");
  const ref = engine.pipeGeometry({ shape: "circular", size: "42" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("both dims empty still returns null", () => {
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "" }), null);
  assert.equal(engine.pipeGeometry({ shape: "elliptical", size: "" }), null);
});

test("zero or negative single dim returns null", () => {
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "0" }), null);
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "-5" }), null);
});

test("single-number size takes its second dimension from row.width", () => {
  const rect = engine.pipeGeometry({ shape: "rectangular", size: "48", width: "24" });
  assert.deepEqual(rect, engine.pipeGeometry({ shape: "rectangular", size: "48x24" }));
  const ell = engine.pipeGeometry({ shape: "elliptical", size: "23", width: 14 });
  assert.deepEqual(ell, engine.pipeGeometry({ shape: "elliptical", size: "23x14" }));
  // An explicit second number in size wins over row.width.
  const both = engine.pipeGeometry({ shape: "rectangular", size: "48x24", width: "99" });
  assert.deepEqual(both, engine.pipeGeometry({ shape: "rectangular", size: "48x24" }));
});
