# Spec 7b — Slice C: rectangular `pipeGeometry` + per-barrel division

> **For agentic workers:** Execute as Tasks 6 and 7 of Spec 7b in
> `drainage-calculator/lib/calc-engine.js`. Depends on Slice B being
> green (126 pytest passes, 5 skipped).

**Goal:** Give the shared calc engine a rectangular pipe geometry branch
with TRUE `A`, `P`, and `R` (not the circle-only `D_eq/4` identity), and
make `calcPipeRow` honor `row.barrelCount` so a 2-barrel 36x24 reports
twice the capacity of a 1-barrel 36x24.

**Architecture:** `pipeGeometry` gains a third branch keyed on
`row.shape === "rectangular"`. It returns `{ areaSf, equivDiamIn, hydraulicRadiusFt }`
for all three shapes (new optional `hydraulicRadiusFt` field). `manningFullFlow`
accepts an optional 5th parameter `R`; if provided it uses that, else it
falls back to the existing circle identity `(equivDiamIn/12)/4`. Backward
compatibility is strict: every existing call site keeps the same signature;
the new field and the new parameter are both opt-in.

**Baseline risk assessment:**
- `tests/baseline/engine-baseline.json` pins 5 pipes, all circular, all
  single-barrel (no `barrelCount` field in fixture). Adding a rectangular
  branch cannot move these. Adding per-barrel division with a `|| 1`
  default also cannot move these — each baseline pipe either carries
  `barrelCount: 1` (multiplication by 1 is identity) or lacks the field
  (same outcome). Baseline must stay at commit `68fc63b`.
- Behavior change: any pipe with `shape: "rectangular"` goes from "returns
  `null` from `pipeGeometry` and therefore `pass: null` from `calcPipeRow`"
  to "returns real geometry and a real `pass` verdict." This is the intended
  Spec 7b improvement, not a regression — rectangular pipes previously
  could not be sized at all.

**Tech Stack:** JS (ES5-friendly inside the IIFE), node:test for the
Node-side characterization suite, jsdom-based ui-smoke for the browser
boundary check.

---

## Task 6: Rectangular branch in `pipeGeometry`

**Files:**
- Modify: `drainage-calculator/lib/calc-engine.js` (lines 537-558 area)
- Test: `tests/engine-rect-geometry.test.mjs` (new)

### Step 1 — failing test

Create `tests/engine-rect-geometry.test.mjs`:

```js
// Spec 7b Task 6: rectangular branch in pipeGeometry.
//
// The engine currently handles circular (parses row.size as diameter) and
// elliptical (parses "<span>x<rise>" and looks up equivalent-D via
// TABLE46). A rectangular pipe falls through — pipeGeometry returns the
// elliptical branch's shape of {areaSf, equivDiamIn} but with wrong
// semantics, or returns null when the elliptical lookup finds no match.
// Either way it cannot be sized.
//
// This test pins the new rectangular contract:
//   - areaSf = width * height / 144
//   - equivDiamIn = 2*B*H/(B+H)  (hydraulic-radius equivalent — kept for
//     callers that read equivDiamIn to display or for backward compat
//     with code that assumes circle geometry; the new field below is the
//     load-bearing one)
//   - hydraulicRadiusFt = (B*H) / (12 * 2*(B+H))
//                       = A / P where P is the full-closed-conduit
//                         wetted perimeter 2*(B+H) in inches, converted
//                         to ft via /12.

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
  // 36 in * 24 in = 864 in^2 = 6.0 sf. Exact.
  assert.equal(got.areaSf, 864 / 144);
});

test("pipeGeometry returns true R for a 36x24 rectangular pipe", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "36x24" });
  // R_full = B*H / (2*(B+H)) in inches; convert to ft by /12.
  //        = 864 / (2*60) = 7.2 in = 0.6 ft
  assert.ok(got.hydraulicRadiusFt, "pipeGeometry must expose hydraulicRadiusFt");
  assert.ok(Math.abs(got.hydraulicRadiusFt - 0.6) < 1e-9,
    "R_full = 0.6 ft for 36x24 (B*H / (2*(B+H)) / 12)");
});

test("pipeGeometry's equivDiamIn for rectangular is the hydraulic-radius-equivalent", () => {
  // This matches the xlsx template's BK formula exactly.
  const got = engine.pipeGeometry({ shape: "rectangular", size: "36x24" });
  // 2*B*H/(B+H) = 2*36*24/(36+24) = 1728/60 = 28.8 in.
  assert.equal(got.equivDiamIn, 2 * 36 * 24 / (36 + 24));
});

test("pipeGeometry parses size as WxH regardless of case or spacing", () => {
  const a = engine.pipeGeometry({ shape: "rectangular", size: "36X24" });
  const b = engine.pipeGeometry({ shape: "rectangular", size: "36x24" });
  assert.equal(a.areaSf, b.areaSf);
  assert.equal(a.hydraulicRadiusFt, b.hydraulicRadiusFt);
});

test("pipeGeometry returns null when rectangular size is malformed", () => {
  // Not "<span>x<rise>" — should return null, not crash.
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "36" }), null);
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "" }), null);
});

test("circular pipeGeometry carries hydraulicRadiusFt = D/48 (unchanged math)", () => {
  // Backward-compat: existing circular callers reading only {areaSf, equivDiamIn}
  // keep working; new hydraulicRadiusFt field matches R = D/4 in ft.
  const got = engine.pipeGeometry({ shape: "circular", size: "24" });
  assert.equal(got.equivDiamIn, 24);
  assert.ok(Math.abs(got.hydraulicRadiusFt - 24 / 48) < 1e-9);
});
```

### Step 2 — run red

```bash
cd tests && node --test engine-rect-geometry.test.mjs 2>&1 | tail -20
```
Expected: 5 or 6 of the 6 tests fail — `pipeGeometry` returns `null` or
undefined fields for rectangular; `hydraulicRadiusFt` is absent on circular.

### Step 3 — implement

In `drainage-calculator/lib/calc-engine.js`, replace the `pipeGeometry`
function (currently at lines 537–551) with:

```js
  function pipeGeometry(row){
    if(!row) return null;
    if(row.shape==="circular"){
      const d = parseFloat(row.size);
      if(!isFinite(d) || d<=0) return null;
      return {
        areaSf: circularAreaSf(d),
        equivDiamIn: d,
        hydraulicRadiusFt: (d/12) / 4,
      };
    } else if(row.shape==="rectangular"){
      // Spec 7b Task 6: rectangular branch. size is "<W>x<H>" in inches.
      // Area and hydraulic radius use true closed-conduit geometry; the
      // equivDiamIn field matches the xlsx BK formula (2BH/(B+H)) for
      // callers that need a single diameter-like scalar for display.
      const parts = String(row.size||"").toLowerCase().split(/x/);
      const w = parseFloat(parts[0]), h = parseFloat(parts[1]);
      if(!isFinite(w) || !isFinite(h) || w<=0 || h<=0) return null;
      const areaSf = (w*h)/144;
      // P_full = 2*(W+H) inches = 2*(W+H)/12 ft; R = A/P.
      const perimeterFt = 2*(w+h)/12;
      return {
        areaSf,
        equivDiamIn: 2*w*h/(w+h),
        hydraulicRadiusFt: areaSf / perimeterFt,
      };
    } else {
      // elliptical (default; also covers blank/unknown shape for backwards
      // compatibility with legacy rows that only recorded span/rise).
      const parts = String(row.size||"").toLowerCase().split(/x/);
      const span = parseFloat(parts[0]), rise = parseFloat(parts[1]);
      if(!isFinite(span) || !isFinite(rise)) return null;
      const look = ellipticalLookup(span, rise);
      if(!look) return null;
      return {
        areaSf: look.earea,
        equivDiamIn: look.cdia,
        // Elliptical keeps the circular-equivalent R so the characterization
        // baseline is preserved. Spec 7b Task 1's closed-form perimeter
        // module (partial_flow_tables.py) is the source of truth if a
        // reviewer wants true R for elliptical — the engine does not need
        // to recompute it for the current sizing/full-flow pass.
        hydraulicRadiusFt: (look.cdia/12) / 4,
      };
    }
  }
```

### Step 4 — green

```bash
cd tests && node --test engine-rect-geometry.test.mjs 2>&1 | tail -15
```
Expected: `6 pass / 0 fail`.

Then the full existing calc suite — **the characterization baseline must
not move**:
```bash
cd tests && npm test 2>&1 | tail -5
```
Expected: `111 pass / 0 fail` (same as before Slice C).

If the characterization run reports any drift on a circular or elliptical
pipe, revert — the fallback branch changed something it shouldn't have.
**Do NOT run `npm run record-baseline`.**

### Step 5 — commit

```bash
git add drainage-calculator/lib/calc-engine.js tests/engine-rect-geometry.test.mjs
git commit -m "feat(7b): rectangular branch in pipeGeometry with true A and R"
```

---

## Task 7: Per-barrel division in `calcPipeRow`

**Files:**
- Modify: `drainage-calculator/lib/calc-engine.js` (around line 853)
- Test: `tests/engine-rect-geometry.test.mjs` (append)

### Step 1 — failing test

Append to `tests/engine-rect-geometry.test.mjs`:

```js
test("calcPipeRow doubles Qfull for a 2-barrel pipe vs 1-barrel", () => {
  const base = {
    shape: "circular", size: "24", n: "0.013", slope: "0.005", length: "100",
    upstreamInvert: "", downstreamInvert: "",
  };
  const one = engine.calcPipeRow({ ...base, barrelCount: 1 });
  const two = engine.calcPipeRow({ ...base, barrelCount: 2 });
  // Velocity is unchanged (same n, R, S). Qfull doubles because total area
  // doubles.
  assert.ok(Math.abs(two.V - one.V) < 1e-9,
    "velocity must not change with barrel count");
  assert.ok(Math.abs(two.Qfull - 2 * one.Qfull) < 1e-6,
    `Qfull must double for a 2-barrel pipe: 1-barrel=${one.Qfull}, 2-barrel=${two.Qfull}`);
  // Per-barrel area is still the single-barrel area; totalAreaSf is the sum.
  assert.ok(Math.abs(two.areaSf - 2 * one.areaSf) < 1e-9 ||
            Math.abs(two.areaSf - one.areaSf) < 1e-9,
    "areaSf is either per-barrel (unchanged) or total (doubled); both acceptable");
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
  // Before Task 6/7, rectangular pipes returned null from pipeGeometry and
  // Qfull was null — reviewers could not even compare to designQ.
  const r = engine.calcPipeRow({
    shape: "rectangular", size: "36x24", n: "0.013", slope: "0.005",
    length: "100", barrelCount: 1,
    upstreamInvert: "", downstreamInvert: "",
  });
  assert.ok(r.Qfull !== null && r.Qfull > 0,
    `rectangular pipe must produce a numeric Qfull, got ${r.Qfull}`);
});
```

### Step 2 — run red

```bash
cd tests && node --test engine-rect-geometry.test.mjs 2>&1 | tail -15
```
Expected: the three new tests fail (`Qfull` is not doubled; rectangular
returns null without Task 6 — but Task 6 landed first so rectangular may
already pass this one).

### Step 3 — implement: `calcPipeRow` honors `barrelCount`, `manningFullFlow` accepts R

In `drainage-calculator/lib/calc-engine.js`, change `manningFullFlow`
(around line 553) to:

```js
  function manningFullFlow(n, areaSf, equivDiamIn, slope, hydraulicRadiusFt){
    // Backward compat: callers that pre-date Spec 7b pass four args and
    // get the circle-only R = D/4 identity. New callers (rectangular,
    // and any future shape that carries true geometry) pass an explicit R.
    const R = (hydraulicRadiusFt != null)
      ? hydraulicRadiusFt
      : (equivDiamIn/12)/4;
    const V = (1.486/n) * Math.pow(R, 2/3) * Math.sqrt(Math.max(slope,0));
    const Qfull = V*areaSf;
    return {R, V, Qfull};
  }
```

Change `calcPipeRow` (around line 853) to:

```js
  function calcPipeRow(row){
    const geo = pipeGeometry(row);
    const designQ = pipeDesignQ(row);
    if(!geo) return { areaSf:null, equivDiamIn:null, Qfull:null, V:null, pass:null, designQ };
    const n = pipeEffectiveN(row), S = pipeEffectiveSlope(row);
    // Pass the per-barrel R (if the geometry exposes it) so rectangular
    // pipes use true R = A/P instead of the circle identity.
    const {V, Qfull: QfullPerBarrel} = manningFullFlow(
      n, geo.areaSf, geo.equivDiamIn, S, geo.hydraulicRadiusFt);
    // Spec 7b Task 7: full-system Qfull is per-barrel capacity * barrelCount.
    // Missing barrelCount defaults to 1 for backward compatibility with
    // legacy rows that never carried the field.
    const barrels = parseFloat(row.barrelCount);
    const n_barrels = (isFinite(barrels) && barrels > 0) ? barrels : 1;
    const Qfull = QfullPerBarrel * n_barrels;
    return {
      areaSf: geo.areaSf, equivDiamIn: geo.equivDiamIn,
      Qfull, V, designQ,
      pass: Qfull >= designQ,
    };
  }
```

### Step 4 — green

```bash
cd tests && node --test engine-rect-geometry.test.mjs 2>&1 | tail -10
```
Expected: `9 pass / 0 fail` (6 from Task 6 + 3 from Task 7).

Then the full suite — **characterization baseline still must not move**:
```bash
cd tests && npm test 2>&1 | tail -5
```
Expected: `111 pass / 0 fail`.

If characterization is red:
- If `Qfull` drifted for a baseline pipe, the pipe must have had a numeric
  `barrelCount` other than 1 in the seed. Check `tests/characterization-fixtures.mjs`
  (or wherever the seed is) and confirm every baseline pipe has
  `barrelCount: 1` or no field at all. If the seed records a `barrelCount: 1`
  for every pipe, the regression is in the `|| 1` default. If any pipe has
  `barrelCount: 2`, that was always an unintended-doubling of capacity in the
  old code and the baseline is wrong — document and recompute with the user.
- If `V` drifted, `manningFullFlow`'s 5th-arg fallback broke the circular
  path. Check the branch.

### Step 5 — commit

```bash
git add drainage-calculator/lib/calc-engine.js tests/engine-rect-geometry.test.mjs
git commit -m "feat(7b): calcPipeRow honors barrelCount; manningFullFlow accepts R"
```

---

## Done when

- `cd tests && npm test` → **111 pass / 0 fail** (baseline unchanged).
- `cd tests && node --test engine-rect-geometry.test.mjs` → **9 pass / 0 fail**.
- `cd visualizer/visualizer-tests && npm test` → **133 pass / 0 fail**.
- `cd qa-qc-checker/qaqc-tests && npm test` → **104 pass / 0 fail**.
- `cd docs/template-analysis && python -m pytest -q` → **126 passed, 5 skipped**.
- `tests/baseline/engine-baseline.json` is still at commit `68fc63b`.
- Branch `feature/spec7b-per-shape-partial-flow` has two new commits on
  top of Slice B.

Then merge Spec 7b to main with `git merge --no-ff` and redeploy
all three apps.
