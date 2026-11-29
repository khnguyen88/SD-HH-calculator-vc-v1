# Spec 8a — Calc Engine Extraction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the calculation engine out of `storm-drain-design-calculator-dev.html` into a standalone `drainage-calculator/lib/calc-engine.js`, inlined at build time, with **zero behavior change** — so the Spec 8b QA/QC Checker can recompute a design without loading the calculator's DOM.

**Architecture:** The engine keeps its module-scoped mutable `state` singleton and gains `setState(model)` / `getState()` as the injection point (Spec 8a option A; option B — threading state through ~40 signatures — was rejected as too large). The calculator continues mutating the same object it does today and simply hands the engine a reference. `window.__sdc` keeps its exact surface by re-exporting the same function identities, so every existing test keeps passing unchanged.

**Tech Stack:** Plain `<script>` module attaching one global (`window.__calcEngine`), matching the established `lib/xlsx-shape-reader.js` pattern. Inlined by `drainage-calculator/build.js` and `visualizer/build-visualizer.js` via placeholder regex replacement. Verified by `node --test` (calculator + visualizer) and pytest (template).

**Spec:** `docs/superpowers/specs/2026-11-28-spec8a-calc-engine-extraction-design.md`

**Prerequisite:** Spec 8a-pre must be complete — `node --test tests/run-tests.mjs` at **98 pass / 0 fail**. Against a red baseline this plan's entire acceptance is unverifiable, because a post-refactor failure cannot be distinguished from a pre-existing one. If the suite is not green, stop and run the 8a-pre plan first.

---

## Orientation — read this before Task 1

**The two rules that will cost you the most time if you miss them:**

1. **Never edit `drainage-calculator/storm-drain-design-calculator.html`.** It is generated. Edit
   `storm-drain-design-calculator-dev.html` and run `node drainage-calculator/build.js`. The test
   suite loads the *generated* file, so an edit without a build looks like an edit with no effect.

2. **The built file must stay one self-contained offline HTML.** No CDN, no `<script src=`, no
   internet. This is non-negotiable (CLAUDE.md). The whole point of the placeholder pattern is that
   the dev file loads `lib/calc-engine.js` by `src` for a fast edit loop, while the build inlines it.
   Task 7 greps the built output to prove it.

**What makes this a refactor and not a rewrite:** the engine is already *reachable* —
`window.__sdc` (dev HTML line 7017) re-exports most of it for tests. What it is not is *portable*:
the functions are physically inline in a ~670 KB HTML and they close over a module-scoped mutable
`state`. This plan changes where the code lives and adds one injection point. It changes no formula.

**The cut has been verified, not assumed.** The engine occupies one nearly contiguous block, dev
HTML lines **1620–2144** (`circularAreaSf` through `hglMethodLabel`), plus four satellites. An
identifier audit of lines 1620–2144 shows it references exactly five things defined outside itself:

| Identifier | Refs | Disposition |
|---|---|---|
| `state` | 10 | becomes the engine's own module-scoped variable, set via `setState` |
| `G` (= 32.2, line 727) | 4 | moves into the engine |
| `STRUCTURE_CATALOG` (line 832) | 1 | moves into the engine (dragged in by `resolveStructureCategory`) |
| `lookupIntensity` (line 1259) | 1 | moves into the engine |
| `KB_COLUMN_FOR_TYPE` (line 1471) | 1 | moves into the engine |

No `num`, `round`, `fmt`, `el`, `toast`, or other UI/formatting helper is referenced from the engine
block. That is why this cut is clean and why Spec 8a's risk 1 ("hidden closure dependency") is low
rather than speculative — but Task 7 still performs a full audit, because the audit above covered
the big block and not every satellite.

**Correction to the spec's export list.** The spec's `window.__calcEngine` sketch is incomplete. It
names the functions a *consumer* wants but omits intra-engine helpers that must travel with the
moved code or the module will not run: `circularAreaSf`, `ellipticalLookup`, `interpKb`,
`kAhFromAngle`, `resolveStructureCategory`, `findStructure`, `findDrainage`, `findPipe`,
`getOutgoingPipes`, `getIncomingPipes`, `getOutgoingPipe`, `capturedQFor`, plus the constants `G`,
`KB_COLUMN_FOR_TYPE`, and `STRUCTURE_CATALOG`. Task 3's export block is the authoritative list.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `drainage-calculator/lib/calc-engine.js` | **Create** | The engine. Attaches `window.__calcEngine`. No DOM, no SheetJS, no I/O. |
| `drainage-calculator/storm-drain-design-calculator-dev.html` | Modify | Delete moved bodies; add placeholder, destructure block, and one `setState` call. |
| `drainage-calculator/build.js` | Modify | Inline the engine; throw if the marker is missing. |
| `visualizer/build-visualizer.js` | Modify | Same inline step (availability only; visualizer internals untouched). |
| `visualizer/storm-drain-visualizer-dev.html` | Modify | Add the placeholder pair. |
| `visualizer/visualizer-tests/_harness.js` | Modify | Eagerly inline the engine for jsdom, mirroring its shape-reader handling. |
| `tests/engine-characterization.mjs` | **Create** | Golden-master guard. Replaces the value guards 8a-pre had to delete. |
| `tests/baseline/engine-baseline.json` | **Create** | Recorded pre-refactor values. |
| `tests/package.json` | Modify | Add the characterization file to the test script. |

---

## Task 1: Record a characterization baseline

**Why this comes first:** Spec 8a's acceptance is "no computed value changes." The two tests that
used to assert exactly that — #76 (`exported HGL elevation matches live computed value`) and #96
(`exported Upstream EGL matches live computed EGL`) — had to be deleted in 8a-pre, because the
export format no longer carries HGL or EGL values for them to compare against. Nothing currently
in the suite would catch a one-structure HGL drift introduced by this refactor.

A golden-master (characterization) test is the right instrument here, and it covers strictly more
surface than #76/#96 did: it records *every* computed field for *every* structure and pipe, not
just the two that happened to be exported. It must be recorded **before** any code moves.

This is the one place where Spec 8a's "no new tests" non-goal is deliberately overridden. The
non-goal exists to stop scope creep, not to forbid the one guard that makes the acceptance
criterion real.

**Files:**
- Create: `tests/engine-characterization.mjs`
- Create: `tests/baseline/engine-baseline.json` (generated, then committed)
- Modify: `tests/package.json`

- [ ] **Step 1: Write the characterization test with a record mode**

Create `tests/engine-characterization.mjs`:

```js
// Golden-master guard for Spec 8a. Records every computed field for every
// structure and pipe in the seed state, then asserts they do not move.
//
//   node engine-characterization.mjs --record     regenerate the baseline
//   node --test engine-characterization.mjs       assert against the baseline
//
// Replaces the deleted tests #76/#96, which compared exported HGL/EGL against
// live computed values. The current export format carries neither, so the
// comparison moved in-process and widened to every field.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASELINE = join(HERE, "baseline", "engine-baseline.json");

async function boot() {
  const html = readFileSync(
    join(HERE, "..", "drainage-calculator", "storm-drain-design-calculator.html"),
    "utf8"
  );
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
  });
  const deadline = Date.now() + 5000;
  while (!dom.window.__sdc) {
    if (Date.now() > deadline) throw new Error("__sdc never appeared — app failed to boot");
    await new Promise(r => setTimeout(r, 25));
  }
  return dom;
}

// Round every number so float noise in the last bits cannot fail the run.
// 6 decimals is far tighter than any engineering tolerance in this project
// (HGL is reported to 2) while still absorbing reassociation noise.
const r6 = (v) => (typeof v === "number" && isFinite(v)) ? Number(v.toFixed(6)) : v;

function snapshot(sdc) {
  const out = { structures: {}, pipes: {}, drainage: {} };

  for (const st of sdc.state.structures) {
    const key = st.structureId || st.id;
    const c = sdc.computeStructureCalc(st.id);
    out.structures[key] = c ? {
      totalQ: r6(c.totalQ), captured: r6(c.captured),
      Sf: r6(c.Sf), Hf: r6(c.Hf), kb: r6(c.kb), Hb: r6(c.Hb),
      Vout: r6(c.Vout), vhOut: r6(c.vhOut),
      elevation: r6(c.elevation), egl: r6(c.egl),
      inflowCount: c.inflowCount, kbColumn: c.kbColumn,
      downstreamElev: r6(c.downstreamElev),
      warningCount: (c.warnings || []).length,
    } : null;
  }

  for (const p of sdc.state.pipes) {
    const c = sdc.calcPipeRow(p);
    out.pipes[p.id] = c ? {
      designQ: r6(sdc.pipeDesignQ(p)),
      slope: r6(sdc.pipeEffectiveSlope(p)),
      idealMinSlope: r6(sdc.pipeIdealMinSlope(p)),
      Qfull: r6(c.Qfull), V: r6(c.V), areaSf: r6(c.areaSf), R: r6(c.R),
      n: r6(sdc.pipeEffectiveN(p)),
    } : null;
  }

  for (const d of sdc.state.drainage) {
    const key = d.structureId || d.id;
    const c = sdc.calcDrainageRow(d);
    out.drainage[key] = c ? { i: r6(c.i), CA: r6(c.CA), Q: r6(c.Q), tc: r6(c.tc) } : null;
  }

  return out;
}

if (process.argv.includes("--record")) {
  const dom = await boot();
  const snap = snapshot(dom.window.__sdc);
  mkdirSync(join(HERE, "baseline"), { recursive: true });
  writeFileSync(BASELINE, JSON.stringify(snap, null, 2) + "\n", "utf8");
  const n = Object.keys(snap.structures).length + Object.keys(snap.pipes).length
          + Object.keys(snap.drainage).length;
  console.log(`recorded ${n} entries -> ${BASELINE}`);
  dom.window.close();
} else {
  const { test } = await import("node:test");
  const assert = (await import("node:assert/strict")).default;
  const dom = await boot();
  const sdc = dom.window.__sdc;
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  const actual = snapshot(sdc);

  test("characterization: baseline is not empty", () => {
    assert.ok(Object.keys(baseline.structures).length > 0, "no structures in baseline");
    assert.ok(Object.keys(baseline.pipes).length > 0, "no pipes in baseline");
    assert.ok(Object.keys(baseline.drainage).length > 0, "no drainage areas in baseline");
  });

  for (const kind of ["structures", "pipes", "drainage"]) {
    test(`characterization: ${kind} match the recorded baseline`, () => {
      assert.deepEqual(Object.keys(actual[kind]).sort(), Object.keys(baseline[kind]).sort(),
        `${kind} key set changed — seed state differs from when the baseline was recorded`);
      for (const key of Object.keys(baseline[kind])) {
        assert.deepEqual(actual[kind][key], baseline[kind][key],
          `${kind}/${key} drifted from baseline`);
      }
    });
  }

  test.after(() => dom.window.close());
}
```

- [ ] **Step 2: Record the baseline against unmodified code**

```bash
node drainage-calculator/build.js
cd tests && node engine-characterization.mjs --record
```

Expected: `recorded N entries -> .../baseline/engine-baseline.json` with N > 0.

This must be run **before any engine code moves**. If you have already started moving code, revert
to a clean tree first — a baseline recorded mid-refactor proves nothing.

- [ ] **Step 3: Confirm the test passes against its own baseline**

```bash
cd tests && node --test engine-characterization.mjs 2>&1 | tail -10
```

Expected: 4 pass / 0 fail.

- [ ] **Step 4: Sanity-check that the guard actually detects drift**

A golden-master test that cannot fail is worse than no test. Prove it bites before trusting it.

Temporarily edit `drainage-calculator/storm-drain-design-calculator-dev.html` line 1651,
`manningFullFlow`, changing the Manning constant:

```js
  const V = (1.486/n) * Math.pow(R, 2/3) * Math.sqrt(Math.max(slope,0));
```

to

```js
  const V = (1.487/n) * Math.pow(R, 2/3) * Math.sqrt(Math.max(slope,0));
```

Then:

```bash
node drainage-calculator/build.js
cd tests && node --test engine-characterization.mjs 2>&1 | tail -20
```

Expected: FAIL on `pipes match the recorded baseline` — and **only** that bucket.

Corrected 2026-11-28 during execution: this step originally predicted `structures` would fail too,
"since velocity feeds the velocity head and the HGL walk." It does not. `Vout` is a continuity
velocity (`totalFlow/areaSf`, dev line ~2064), not Manning's full-flow `V`, and `Sf` comes from the
separate `frictionSlope` (dev line ~1666) which carries its own `1.486`. So `manningFullFlow` is
not on the HGL path at all.

That makes a second sabotage necessary to prove the HGL/EGL path — the actual #76/#96 replacement —
is guarded. Change `frictionSlope`'s `1.486` to `1.487` and expect `structures match the recorded
baseline` to FAIL. A third edit to a TR-55 shallow-flow `cp` fails `drainage`. All three were run
and confirmed; do not trust the guard on the Manning edit alone.

- [ ] **Step 5: Revert the sabotage and confirm green again**

```bash
git checkout -- drainage-calculator/storm-drain-design-calculator-dev.html
node drainage-calculator/build.js
cd tests && node --test engine-characterization.mjs 2>&1 | tail -10
```

Expected: 4 pass / 0 fail. Do not proceed until this is true — the baseline must describe
unmodified code.

- [ ] **Step 6: Wire the file into the test script**

In `tests/package.json`, change:

```json
  "scripts": { "test": "node --test run-tests.mjs" },
```

to:

```json
  "scripts": {
    "test": "node --test run-tests.mjs engine-characterization.mjs",
    "test:unit": "node --test run-tests.mjs",
    "test:characterize": "node --test engine-characterization.mjs",
    "record-baseline": "node engine-characterization.mjs --record"
  },
```

The separate `test:unit` script matters: Spec 8a-pre's **98** figure is the count for
`run-tests.mjs` alone, and that is the number this plan must hold steady. Keeping a script that
reports it in isolation stops the two counts from being confused later.

- [ ] **Step 7: Commit**

```bash
git add tests/engine-characterization.mjs tests/baseline/engine-baseline.json tests/package.json
git commit -m "test(calc): add engine characterization baseline for Spec 8a

Replaces the deleted #76/#96 export-value guards with an in-process golden
master over every computed structure, pipe, and drainage field. Recorded
against unmodified code so the extraction has something to hold steady."
```

---

## Task 2: Create an empty engine module and wire both builds

Establish the whole plumbing path — module file, dev-file placeholder, both build scripts, the
visualizer harness — while the module is still empty. If something about the inlining is wrong, you
find out now against a green suite instead of while debugging moved code.

**Files:**
- Create: `drainage-calculator/lib/calc-engine.js`
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html:698`
- Modify: `drainage-calculator/build.js:27`
- Modify: `visualizer/storm-drain-visualizer-dev.html:83`
- Modify: `visualizer/build-visualizer.js`
- Modify: `visualizer/visualizer-tests/_harness.js:23`

- [ ] **Step 1: Create the module skeleton**

Create `drainage-calculator/lib/calc-engine.js`:

```js
/* =======================================================================
   calc-engine.js — shared storm drain calculation engine (Spec 8a)

   Plain script, attaches one global. Inlined at build time by
   drainage-calculator/build.js and visualizer/build-visualizer.js, the same
   way lib/xlsx-shape-reader.js is.

   No DOM. No SheetJS. No I/O. Computation only.

   STATE MODEL (Spec 8a option A): the engine reads one module-scoped mutable
   `state`. Consumers assign it once with setState(model) and the engine then
   sees every later mutation, because it holds a reference rather than a copy.
   The calculator calls setState(state) once and keeps mutating that same
   object exactly as it always has. A headless consumer (the Spec 8b QA/QC
   checker) builds a model from an imported workbook and calls setState before
   computing.

   Option B — threading state through every signature — was considered and
   rejected: ~40 call-site signatures and hundreds of internal callers for no
   gain the current consumers can use. Revisit only if something needs two
   models resident at once.
   ======================================================================= */
(function () {
  "use strict";

  // Default to an empty-but-shaped model so a call that lands before
  // setState() degrades to "nothing to compute" instead of throwing on
  // state.pipes.filter. Every consumer is expected to call setState first;
  // this is a guardrail for load-order accidents, not a supported mode.
  let state = {
    structures: [], pipes: [], drainage: [],
    outletStructures: [], outletDevices: [],
    pipeMaterials: [], kb: [],
    rainfall: {}, hydraulics: {}, hydrology: {},
  };

  function setState(model) {
    if (!model || typeof model !== "object") {
      throw new TypeError("calc-engine setState: expected a model object");
    }
    state = model;
  }

  function getState() { return state; }

  /* ---- MOVED ENGINE CODE GOES HERE (Tasks 3-5) ---- */

  window.__calcEngine = {
    setState, getState,
  };
})();
```

- [ ] **Step 2: Add the placeholder pair to the calculator dev file**

In `drainage-calculator/storm-drain-design-calculator-dev.html`, lines 696-699 currently read:

```html
<script>/* SHEETJS_BUNDLE */</script>
<!-- XLSX_SHAPE_READER_PLACEHOLDER -->
<script src="lib/xlsx-shape-reader.js"></script>
<!-- TEMPLATE_GOLDEN_B64_PLACEHOLDER -->
```

Insert the engine pair after the shape-reader line:

```html
<script>/* SHEETJS_BUNDLE */</script>
<!-- XLSX_SHAPE_READER_PLACEHOLDER -->
<script src="lib/xlsx-shape-reader.js"></script>
<!-- CALC_ENGINE_PLACEHOLDER -->
<script src="lib/calc-engine.js"></script>
<!-- TEMPLATE_GOLDEN_B64_PLACEHOLDER -->
```

Both of these sit above the app IIFE (which opens just before the `"use strict"` at line 725), so
`window.__calcEngine` exists before any app code runs. Relative order of the engine and the shape
reader does not matter — `xlsx-shape-reader.js` references no engine function (verified by grep).

- [ ] **Step 3: Add the inline step to `build.js`**

In `drainage-calculator/build.js`, after the shape-reader block that ends at line 27, insert:

```js
// Spec 8a: inline the calc engine so window.__calcEngine is available before
// the app IIFE runs. Mirrors the xlsx-shape-reader block above, but asserts
// the marker — a silent no-op here would ship a built file whose
// <script src="lib/calc-engine.js"> 404s offline.
const calcEngineSrc = fs.readFileSync(
  path.join(__dirname, 'lib', 'calc-engine.js'), 'utf8'
);
const calcEngineRe =
  /<!--\s*CALC_ENGINE_PLACEHOLDER\s*-->[\s\S]*?<script src="lib\/calc-engine\.js"><\/script>/;
if (!calcEngineRe.test(out)) {
  console.error('ERROR: CALC_ENGINE_PLACEHOLDER marker not found in dev file');
  process.exit(1);
}
out = out.replace(calcEngineRe, () => '<script>\n' + calcEngineSrc + '\n</script>');
```

Two deliberate differences from the shape-reader block directly above it:

- **It validates the marker.** The existing shape-reader replacement does not, so if that
  placeholder were ever renamed the build would silently emit a file with a live `<script src>` and
  break the offline rule with no warning. Do not copy that omission. (The pre-existing gap in the
  shape-reader block is left alone here — fixing it is unrelated to 8a and belongs in a hygiene
  commit.)
- **It uses a function replacer** `() => ...` rather than a string. A string replacement would
  interpret `$&` and `$$` sequences inside the engine source as replacement patterns.
  `build-visualizer.js` already does this for the same reason; the `.replace(/\$/g,'$$$$')` escaping
  used elsewhere in `build.js` is the alternative spelling of the same fix.

- [ ] **Step 4: Build and verify the calculator suite is untouched**

```bash
node drainage-calculator/build.js
cd tests && npm test 2>&1 | tail -20
```

Expected: `run-tests.mjs` still at 98 pass, characterization still 4 pass, 0 fail overall. The
module is empty, so nothing should move. If anything fails here, the plumbing is wrong — fix it
before moving a single function.

- [ ] **Step 5: Confirm the built file is still self-contained**

```bash
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html
```

Expected: `0`. Any non-zero result means a placeholder did not match and the offline rule is broken.

- [ ] **Step 6: Add the placeholder pair to the visualizer dev file**

Spec 8a's scope for the visualizer is **availability only** — inline the module and leave the
visualizer's internals untouched. De-duplicating its own pipe-geometry copy onto the shared engine
is a follow-on (8d), excluded here so this plan's zero-change acceptance stays verifiable.

In `visualizer/storm-drain-visualizer-dev.html`, lines 82-83 currently read:

```html
<!-- XLSX_SHAPE_READER_PLACEHOLDER -->
<script src="../drainage-calculator/lib/xlsx-shape-reader.js"></script>
```

Append the engine pair:

```html
<!-- XLSX_SHAPE_READER_PLACEHOLDER -->
<script src="../drainage-calculator/lib/xlsx-shape-reader.js"></script>
<!-- CALC_ENGINE_PLACEHOLDER -->
<script src="../drainage-calculator/lib/calc-engine.js"></script>
```

- [ ] **Step 7: Add the inline step to `build-visualizer.js`**

In `visualizer/build-visualizer.js`, add the path constant next to the existing `SHAPE_READER` (line
14):

```js
// Spec 8a: share the calculation engine with the calculator.
const CALC_ENGINE = path.join(ROOT, "..", "drainage-calculator", "lib", "calc-engine.js");
```

Add an existence check alongside the others (after line 20):

```js
  if (!fs.existsSync(CALC_ENGINE)) throw new Error("calc engine not found: " + CALC_ENGINE);
```

And after the shape-reader replacement block (which ends at line 49), insert:

```js
  // Spec 8a: inline the calc engine. Availability only for 8a — the
  // visualizer's own geometry code is untouched (de-dup is Spec 8d).
  const calcEngineSrc = fs.readFileSync(CALC_ENGINE, "utf8");
  const calcEngineRe = /<!--\s*CALC_ENGINE_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\.\/drainage-calculator\/lib\/calc-engine\.js"><\/script>/;
  if (!calcEngineRe.test(out)) {
    throw new Error("CALC_ENGINE_PLACEHOLDER marker not found in dev HTML");
  }
  out = out.replace(
    calcEngineRe,
    () => "<script>\n/* ==== calc-engine (inlined by build-visualizer.js) ==== */\n"
        + calcEngineSrc
        + "\n/* ==== end calc-engine ==== */\n</script>"
  );
```

- [ ] **Step 8: Teach the visualizer test harness to inline the engine**

`visualizer/visualizer-tests/_harness.js` loads the **dev** HTML in jsdom, and jsdom cannot resolve
`<script src="../drainage-calculator/...">` from that path — which is why the harness already
inlines the shape reader eagerly. The engine needs identical treatment or the visualizer suite will
boot a page where `window.__calcEngine` is undefined.

Add the path constant after line 8:

```js
const CALC_ENGINE_PATH = path.join(__dirname, "..", "..",
  "drainage-calculator", "lib", "calc-engine.js");
```

And after the shape-reader replacement (which ends at line 23), insert:

```js
  // Spec 8a: same eager inline for the calc engine — jsdom cannot fetch it
  // by relative src either.
  const calcEngineSrc = fs.readFileSync(CALC_ENGINE_PATH, "utf8");
  html = html.replace(
    /<script src="\.\.\/drainage-calculator\/lib\/calc-engine\.js"><\/script>/,
    () => "<script>\n" + calcEngineSrc + "\n</script>"
  );
```

Use the function replacer form here too, for the `$&`/`$$` reason given in Step 3.

- [ ] **Step 9: Build and verify the visualizer suite is untouched**

```bash
node visualizer/build-visualizer.js
cd visualizer/visualizer-tests && npm test 2>&1 | tail -20
```

Expected: 133 pass / 0 fail, unchanged.

```bash
grep -c '<script src=' visualizer/storm-drain-visualizer.html
```

Expected: `0`.

- [ ] **Step 10: Commit**

```bash
git add drainage-calculator/lib/calc-engine.js \
        drainage-calculator/storm-drain-design-calculator-dev.html \
        drainage-calculator/storm-drain-design-calculator.html \
        drainage-calculator/build.js \
        visualizer/storm-drain-visualizer-dev.html \
        visualizer/storm-drain-visualizer.html \
        visualizer/build-visualizer.js \
        visualizer/visualizer-tests/_harness.js
git commit -m "build: add empty calc-engine module and wire it into both builds"
```

---

## How the moves work (read once, applies to Tasks 3-5)

Each move is the same four mechanical edits. Doing them in this order keeps the file runnable
between batches, so a failure localises to the batch you just did.

1. **Cut** the declaration from the dev HTML.
2. **Paste** it into `calc-engine.js` at the `/* ---- MOVED ENGINE CODE GOES HERE ---- */` marker,
   preserving order so intra-engine call sites still resolve.
3. **Add** the name to the `window.__calcEngine = { ... }` export object.
4. **Add** the name to the calculator's destructure block, so the ~200 existing bare-name call
   sites in the dev HTML need no edits at all.

The destructure block does not exist yet. Create it in Task 3 Step 3 and extend it in later tasks.

**Why a destructure and not `__calcEngine.foo()` everywhere:** there are roughly 200 call sites.
Rewriting them all would be a large diff with hundreds of chances to typo a name, and every typo
produces a runtime `TypeError` on a code path the tests may not cover. Destructuring once rebinds
every bare name to the same function identity, so the rest of the file is untouched. This also
keeps `window.__sdc` working with no changes — it re-exports the destructured bindings, which *are*
the engine's functions.

**Function declarations hoist; `const` bindings do not.** Inside the dev HTML the moved functions
were `function foo(){}` declarations, callable from anywhere in the IIFE regardless of position.
After the move they become `const` bindings from the destructure, which are only usable *after* the
destructure line executes. Put the destructure block near the top of the IIFE — immediately after
`"use strict";` at line 725 — so nothing can reference a binding before it exists.

**Do not move `state` itself.** The calculator keeps `const state = {...}` at line 1538. Task 6
hands the engine a reference to it. Deleting the calculator's `state` would break several hundred
direct `state.pipes` references in UI and print code that are explicitly out of the engine's scope.

---

## Task 3: Move the constants

Smallest batch, and it proves the move mechanism end to end before any logic travels.

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html` (lines 727, 832, 869, 876, 894, 1471, 1749-1786)
- Modify: `drainage-calculator/lib/calc-engine.js`

- [ ] **Step 1: Move these ten declarations**

Cut each from the dev HTML and paste into `calc-engine.js` at the marker, in this order:

| Dev HTML line | Declaration | Note |
|---|---|---|
| 727 | `const G = 32.2;` | 4 refs from the engine block |
| 832 | `const STRUCTURE_CATALOG = {` | dragged in by `resolveStructureCategory`; UI also uses it, so it is destructured back |
| 869 | `const MDSHA_INTENSITY = {` | |
| 876 | `const MOCO_INTENSITY = {` | |
| 894 | `const NOAA_ATLAS14 = {` | |
| 1471 | `const KB_COLUMN_FOR_TYPE = {` | single-line; read by `computeStructureCalc` |
| 1749 | `const TR55_SHALLOW_CP = {` | |
| 1759 | `const TR55_SHEET_N = {` | |
| 1774 | `const TR55_CHANNEL_N = {` | |
| 1785 | `const TR55_SEGMENT_TYPES = [...]` | single-line |

Each is a complete object or array literal. Take the whole literal including its closing `};` — the
line numbers above are opening lines only. Work from the **bottom up** (1785 first, 727 last) so
earlier edits do not shift the line numbers of ones you have not done yet.

- [ ] **Step 2: Add them to the engine's export object**

In `calc-engine.js`, replace:

```js
  window.__calcEngine = {
    setState, getState,
  };
```

with:

```js
  window.__calcEngine = {
    setState, getState,
    // constants
    G, STRUCTURE_CATALOG, KB_COLUMN_FOR_TYPE,
    MDSHA_INTENSITY, MOCO_INTENSITY, NOAA_ATLAS14,
    TR55_SHALLOW_CP, TR55_SHEET_N, TR55_CHANNEL_N, TR55_SEGMENT_TYPES,
  };
```

- [ ] **Step 3: Create the destructure block in the dev HTML**

Line 725 is `"use strict";`. Insert immediately after it:

```js
/* =======================================================================
   Spec 8a: the calculation engine lives in lib/calc-engine.js (inlined at
   build time). Destructure it once so the ~200 existing bare-name call
   sites below need no changes, and so window.__sdc keeps re-exporting the
   same function identities the tests already assert.
   ======================================================================= */
if (!window.__calcEngine) {
  throw new Error("calc-engine not loaded — did you open the BUILT file?");
}
const {
  // constants
  G, STRUCTURE_CATALOG, KB_COLUMN_FOR_TYPE,
  MDSHA_INTENSITY, MOCO_INTENSITY, NOAA_ATLAS14,
  TR55_SHALLOW_CP, TR55_SHEET_N, TR55_CHANNEL_N, TR55_SEGMENT_TYPES,
} = window.__calcEngine;
```

The guard clause mirrors the visualizer's existing
`if (!window.__xlsxShapeReader) throw new Error("... did you open the BUILT file?")` at
`storm-drain-visualizer-dev.html:899`. It converts the confusing cascade of `undefined is not a
function` errors you get from opening the dev file directly into one message that names the cause.

- [ ] **Step 4: Build and verify**

```bash
node drainage-calculator/build.js && cd tests && npm test 2>&1 | tail -20
```

Expected: 98 pass in `run-tests.mjs`, 4 pass in characterization, 0 fail.

If you see `Identifier 'G' has already been declared`, the original `const G = 32.2;` at line 727 is
still present — the cut did not happen, only the paste.

- [ ] **Step 5: Commit**

```bash
git add drainage-calculator/lib/calc-engine.js \
        drainage-calculator/storm-drain-design-calculator-dev.html \
        drainage-calculator/storm-drain-design-calculator.html
git commit -m "refactor(calc): move engine constants into calc-engine.js"
```

---

## Task 4: Move the main engine block (dev HTML 1620-2144)

The bulk of the work, and the cleanest cut in the file: one contiguous run from `circularAreaSf` to
`hglMethodLabel` containing nothing but engine code.

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html` (lines 1620-2144, post-Task-3 numbering will differ)
- Modify: `drainage-calculator/lib/calc-engine.js`

- [ ] **Step 1: Move the block, preserving source order**

Cut lines 1620-2144 — but **re-locate the boundaries first**, because Task 3 removed declarations
above this range and shifted every line number. Anchor on content, not numbers:

- First line to move: `function circularAreaSf(diamIn){`
- Last line to move: the closing `}` of `function hglMethodLabel(){`
- Do **not** move the next declaration, `const fmt = (v,d=2)=> ...` — that is a UI formatter and
  stays in the calculator.

Paste the whole block into `calc-engine.js` at the marker, **keeping its existing internal order**.
The order matters less than it looks (these are hoisted function declarations within the module's
IIFE) but preserving it keeps the diff reviewable and keeps related functions adjacent.

The 31 declarations in the block, in source order:

```
circularAreaSf, ellipticalLookup, pipeGeometry, manningFullFlow, pipeEffectiveN,
frictionSlope, interpKb, kAhFromAngle, resolveStructureCategory, calcDrainageRow,
tr55SheetFlowTt, tr55ShallowVelocity, tr55TravelTime, tr55ChannelVelocity,
tr55DefaultSegment, tr55SegmentCalc, computeTr55,
findStructure, findDrainage, findPipe,
getOutgoingPipes, getIncomingPipes, getOutgoingPipe, capturedQFor,
computeSplitterSplit, computeTotalFlow, computeContributingArea, pipeDesignQ,
pipeInvertState, pipeEffectiveSlope, pipeIdealMinSlope, pipeCrownMatchCheck,
calcPipeRow, computeStructureCalc, hglMethodFromLabel, hglMethodLabel
```

(That list names 36; the TR-55 *constants* inside the range moved in Task 3, which is why the
range's declaration count differs from the function count.)

Note what is **not** in this range and therefore stays in the calculator, even though it sits
nearby: `circularSegment`, `orificeOrPipeQ`, `weirQ`, `deviceQ`, `resolveTailwater`,
`generateStageList`, `computeRatingCurve`, `deviceFineSettings` (BMP/rating-curve, line 2161
onward), and the inlet-spacing functions `computeSxEff`, `computeSpread`, `computeInterception`,
`computeInletRow`, `computeInletChain` (lines 1286-1459). Spec 8a excludes both groups: the QA/QC
checker's rule catalog has no BMP or inlet-spacing rules. Revisit if a later spec adds them.

- [ ] **Step 2: Add all 36 names to the engine's export object**

In `calc-engine.js`, extend `window.__calcEngine`:

```js
  window.__calcEngine = {
    setState, getState,
    // constants
    G, STRUCTURE_CATALOG, KB_COLUMN_FOR_TYPE,
    MDSHA_INTENSITY, MOCO_INTENSITY, NOAA_ATLAS14,
    TR55_SHALLOW_CP, TR55_SHEET_N, TR55_CHANNEL_N, TR55_SEGMENT_TYPES,
    // geometry + Manning
    circularAreaSf, ellipticalLookup, pipeGeometry, manningFullFlow,
    pipeEffectiveN, frictionSlope, interpKb, kAhFromAngle, resolveStructureCategory,
    // state lookups
    findStructure, findDrainage, findPipe,
    getOutgoingPipes, getIncomingPipes, getOutgoingPipe, capturedQFor,
    // flow accumulation
    computeSplitterSplit, computeTotalFlow, computeContributingArea, pipeDesignQ,
    // pipe invert / slope
    pipeInvertState, pipeEffectiveSlope, pipeIdealMinSlope, pipeCrownMatchCheck,
    // per-row calcs
    calcDrainageRow, calcPipeRow, computeStructureCalc,
    // Tc / TR-55
    computeTr55, tr55SegmentCalc, tr55SheetFlowTt, tr55ShallowVelocity,
    tr55TravelTime, tr55ChannelVelocity, tr55DefaultSegment,
    // HGL
    hglMethodFromLabel, hglMethodLabel,
  };
```

- [ ] **Step 3: Extend the calculator's destructure block**

Replace the destructure added in Task 3 with the full list. Keep the groupings identical to the
export object above so the two can be diffed by eye:

```js
const {
  // constants
  G, STRUCTURE_CATALOG, KB_COLUMN_FOR_TYPE,
  MDSHA_INTENSITY, MOCO_INTENSITY, NOAA_ATLAS14,
  TR55_SHALLOW_CP, TR55_SHEET_N, TR55_CHANNEL_N, TR55_SEGMENT_TYPES,
  // geometry + Manning
  circularAreaSf, ellipticalLookup, pipeGeometry, manningFullFlow,
  pipeEffectiveN, frictionSlope, interpKb, kAhFromAngle, resolveStructureCategory,
  // state lookups
  findStructure, findDrainage, findPipe,
  getOutgoingPipes, getIncomingPipes, getOutgoingPipe, capturedQFor,
  // flow accumulation
  computeSplitterSplit, computeTotalFlow, computeContributingArea, pipeDesignQ,
  // pipe invert / slope
  pipeInvertState, pipeEffectiveSlope, pipeIdealMinSlope, pipeCrownMatchCheck,
  // per-row calcs
  calcDrainageRow, calcPipeRow, computeStructureCalc,
  // Tc / TR-55
  computeTr55, tr55SegmentCalc, tr55SheetFlowTt, tr55ShallowVelocity,
  tr55TravelTime, tr55ChannelVelocity, tr55DefaultSegment,
  // HGL
  hglMethodFromLabel, hglMethodLabel,
} = window.__calcEngine;
```

- [ ] **Step 4: Build — expect this to fail, and read why**

```bash
node drainage-calculator/build.js && cd tests && npm test 2>&1 | tail -30
```

**Expected at this point: FAILURE**, with every computed value either `NaN`, `null`, or zero. The
engine now owns its own empty `state` and nobody has called `setState` yet, so
`state.structures` is `[]` inside the engine while the calculator's real data sits in a different
object. Task 6 fixes exactly this.

This failure is informative, so do not try to fix it here. What you are checking in this step is
that the failure is *only* about empty data:

- **Good:** characterization failures showing `null` or `NaN` where numbers were recorded.
- **Bad:** `ReferenceError: <name> is not defined`. That means a moved function references
  something still left behind in the HTML — Spec 8a's risk 1. Note the name, move that declaration
  into the engine as well (or, if it is genuinely UI code, pass it in as a parameter), and re-run.
- **Known exception, added 2026-11-28 during execution:** `ReferenceError: lookupIntensity is not
  defined` is *expected* here and is not a defect. This task moves `calcDrainageRow`, which calls
  `lookupIntensity` via `intensityFor`, but `lookupIntensity` is assigned to Task 5. The error
  surfaces during `init` (`renderDrainage` → `calcDrainageRow`) and dominates the output, so the
  "only empty state should fail" criterion above cannot hold as written. The tasks are still
  correctly ordered — 4 red, 5 red, 6 green — but do not spend time hunting this one. Treat any
  *other* name in a `ReferenceError` as a real finding.
- **Bad:** `Identifier '<name>' has already been declared`. A cut that did not happen.

- [ ] **Step 5: Commit the intermediate state**

Committing a known-red intermediate is deliberate: it makes Task 6's one-line fix reviewable in
isolation, which is worth more than a tidy history here.

```bash
git add drainage-calculator/lib/calc-engine.js \
        drainage-calculator/storm-drain-design-calculator-dev.html \
        drainage-calculator/storm-drain-design-calculator.html
git commit -m "refactor(calc): move main engine block into calc-engine.js

Red until Task 6 wires setState — the engine holds its own empty state
object until the calculator hands it a reference."
```

---

## Task 5: Move the intensity trio

Three non-adjacent functions in the rainfall-intensity area. They are separated from the main block
by inlet-spacing and seed code that stays behind, which is why they are their own batch.

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html` (`interpolatePL`, `lookupIntensity`, `computeRowIntensity`)
- Modify: `drainage-calculator/lib/calc-engine.js`

- [ ] **Step 1: Move the three functions**

Anchor on content — line numbers have shifted twice by now.

| Function | Originally at | Depends on |
|---|---|---|
| `interpolatePL(tc, breakpoints)` | 1215 | nothing external |
| `lookupIntensity(tc, source, storm, county, customNoaa, fetchedNoaa)` | 1259 | `interpolatePL`, `MDSHA_INTENSITY`, `MOCO_INTENSITY`, `NOAA_ATLAS14` — all already in the engine |
| `computeRowIntensity(row, settings)` | 1460 | `lookupIntensity`, `state` |

Move each in full. Do **not** move `parseNoaaResponse` (line 1232), which sits between the first two
— it parses an HTTP response body and is I/O, not computation. Spec 8a keeps it in the calculator.

`lookupIntensity` is called from six places that stay in the calculator (`computeInletRow`, the IDF
table renderer, two print-sheet builders, a detail-sheet builder), so it must be destructured back —
which Step 3 does.

- [ ] **Step 2: Add the three to the export object**

In `calc-engine.js`, add a group to `window.__calcEngine`:

```js
    // intensity
    lookupIntensity, interpolatePL, computeRowIntensity,
```

- [ ] **Step 3: Add the three to the destructure block**

In the dev HTML, add the matching group:

```js
  // intensity
  lookupIntensity, interpolatePL, computeRowIntensity,
```

- [ ] **Step 4: Build and confirm the failure mode has not changed**

```bash
node drainage-calculator/build.js && cd tests && npm test 2>&1 | tail -30
```

Expected: still red for the same reason as Task 4 Step 4 (engine state is empty), with **no new
`ReferenceError` and no `already been declared`**. If a `ReferenceError` appears naming something
like `parseNoaaResponse`, you moved one function too many — move it back.

- [ ] **Step 5: Commit**

```bash
git add drainage-calculator/lib/calc-engine.js \
        drainage-calculator/storm-drain-design-calculator-dev.html \
        drainage-calculator/storm-drain-design-calculator.html
git commit -m "refactor(calc): move rainfall intensity functions into calc-engine.js"
```

---

### Task 6: Wire the engine to the calculator's live state

This is the task that turns the suite green again. Everything is already in place except one line:
the engine is still reading its own empty default state instead of the calculator's real `state`.

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html` (just after the `state` literal, ~line 1538)
- Rebuild: `drainage-calculator/storm-drain-design-calculator.html`

**Where the call goes, and why it is not inside `init()`.** The calculator declares its model as a
module-scoped literal:

```js
  const state = {
    project: { ... },
    structures: [ ... ],
    ...
  };
```

Several module-level statements run before `init()` — render helpers, the quick-save restore path,
and in the test harness `window.__sdc` itself. If `setState` were called inside `init()`, any engine
call made before `init()` would silently compute against the empty default and return `null`/`NaN`
instead of throwing. So the call goes immediately after the `};` that closes the literal, before
anything can use it.

**Why `window.__sdc` needs no change.** `__sdc` re-exports the *destructured bindings* created in
Task 3. Those bindings hold the engine's own function identities — the exact same objects
`window.__calcEngine` holds. A test calling `sdc.calcPipeRow(...)` therefore calls the engine
function directly. That identity aliasing is the entire reason the 98 existing tests keep passing
without being touched.

- [ ] **Step 1: Find the end of the `state` literal**

```bash
grep -n "^  const state = {" drainage-calculator/storm-drain-design-calculator-dev.html
```

Expected: one hit near line 1538. Read forward from there to the `};` at the same indentation that
closes it. Do not reuse a remembered line number — the file has shifted by several hundred lines
across Tasks 3–5.

- [ ] **Step 2: Insert the wiring call**

Immediately after that closing `};`, add:

```js

  // The engine reads one module-scoped state object. Point it at ours before
  // anything calls into it — several module-level statements run before init().
  window.__calcEngine.setState(state);
```

This is one of the few places a comment earns its keep: the *why* (ordering constraint, silent
failure mode if violated) is not recoverable from the code.

- [ ] **Step 3: Build**

```bash
node drainage-calculator/build.js
```

- [ ] **Step 4: Run the unit suite — expect green**

```bash
cd tests && npm run test:unit 2>&1 | tail -20
```

Expected: `# pass 98`, `# fail 0`.

This is the moment of truth for the whole refactor. If the number is anything else, read the failure
before changing anything:

| Result | Meaning | What to do |
|---|---|---|
| `98 pass / 0 fail` | Extraction is behavior-neutral | Continue to Step 5 |
| Fewer than 98 tests ran | A test got dropped or skipped | Find it; do not accept a lower denominator |
| `ReferenceError: X is not defined` | A moved function closes over something still in the HTML, or a destructure group is missing a name | Add `X` to the engine's export object **and** the destructure block |
| `X is not a function` | Name is in the destructure block but not the export object (typo on one side) | Diff the two lists |
| A computed value differs | **Stop.** This is the bug 8a's acceptance exists to catch | See "Report rather than work around" |

- [ ] **Step 5: Run the characterization suite — expect green**

```bash
cd tests && npm run test:characterize 2>&1 | tail -20
```

Expected: 4 pass / 0 fail, against the baseline recorded in Task 1 **before** any code moved.

The unit suite proves the API still works. This proves the *numbers* did not move. Both must pass;
neither substitutes for the other.

- [ ] **Step 6: Commit**

```bash
git add drainage-calculator/storm-drain-design-calculator-dev.html \
        drainage-calculator/storm-drain-design-calculator.html
git commit -m "refactor(calc): point calc-engine at the calculator's live state"
```

---

### Task 7: Final verification

No code changes. This task is the evidence that 8a's "zero behavior change" claim holds. Work every
check — a skipped check is the one that would have caught the bug.

**Files:** none modified.

- [ ] **Step 1: All three suites**

```bash
cd tests && npm run test:unit 2>&1 | tail -5
cd ../visualizer/visualizer-tests && npm test 2>&1 | tail -5
cd ../.. && pytest docs/template-analysis/ -q 2>&1 | tail -5
```

Expected, exactly:

| Suite | Expected |
|---|---|
| `tests/` (unit) | 98 pass / 0 fail |
| `visualizer/visualizer-tests/` | 133 pass / 0 fail |
| `docs/template-analysis/` | 87 passed / 5 skipped |

These are the numbers Spec 8a-pre left behind. "About the same" is not acceptance — the counts must
match. A *higher* unit count means a file is being double-collected; a lower one means something got
dropped.

- [ ] **Step 2: Characterization baseline**

```bash
cd tests && npm run test:characterize 2>&1 | tail -5
```

Expected: 4 pass / 0 fail.

- [ ] **Step 3: The single-file/offline rule — non-negotiable (CLAUDE.md)**

```bash
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html
grep -c '<script src=' visualizer/storm-drain-visualizer.html
```

Expected: `0` for both.

A non-zero count means a build script's regex did not match and the built file now depends on a file
users will not have. This is the worst possible outcome of this refactor: the app works on your
machine and is broken for everyone who downloads it.

Also confirm the engine was actually inlined rather than silently dropped:

```bash
grep -c '__calcEngine' drainage-calculator/storm-drain-design-calculator.html
grep -c 'CALC_ENGINE_PLACEHOLDER' drainage-calculator/storm-drain-design-calculator.html
```

Expected: a large positive number for the first, `0` for the second. A surviving placeholder comment
means the replacement never ran.

- [ ] **Step 4: Module identifier audit**

Re-run the audit that proved the cut was clean, now against the finished module. Every identifier
the module *uses* must be one it *defines*, a JS builtin, or reached through `window`.

```bash
node -e "
const fs=require('fs');
const src=fs.readFileSync('drainage-calculator/lib/calc-engine.js','utf8');
const defined=new Set([...src.matchAll(/(?:function|const|let|var)\s+([A-Za-z_\$][\w\$]*)/g)].map(m=>m[1]));
const used=new Set([...src.matchAll(/\b([A-Za-z_\$][\w\$]*)\s*\(/g)].map(m=>m[1]));
const builtin=new Set(['if','for','while','switch','catch','return','typeof','function','Math','Number','String','Array','Object','JSON','isNaN','isFinite','parseFloat','parseInt','Boolean','Map','Set','console']);
const missing=[...used].filter(u=>!defined.has(u)&&!builtin.has(u));
console.log('UNRESOLVED:',missing.length?missing.join(', '):'(none)');
"
```

Expected: `UNRESOLVED: (none)`.

Anything listed is a latent `ReferenceError` on a code path the tests do not reach — Spec 8a risk 1.
Resolve it by moving the identifier into the engine, not by adding a `window.` prefix.

- [ ] **Step 5: Manual walk of every calculator tab**

Open the **built** `drainage-calculator/storm-drain-design-calculator.html` by double-clicking it
(not through a dev server — the point is to exercise the file users actually get). Open the browser
console and leave it visible.

Visit every tab and interact enough to force a recompute:

| Tab | Action | What it proves |
|---|---|---|
| Project / Rainfall | Switch rainfall source; change design storm | Intensity updates (the moved intensity trio) |
| Drainage Areas | Edit an area and a C value | CA and Q update (`calcDrainageRow`) |
| TR-55 | Add a segment; change a segment type | Tc recomputes (all five `tr55*` functions) |
| Structures | Change structure type; change deflection angle | Junction loss updates (`resolveStructureCategory` + `kAhFromAngle` + `interpKb`) |
| Pipes | Change shape, size, slope, length | Capacity, velocity, partial-flow depth update (`pipeGeometry`, `manningFullFlow`, `pipeEffectiveN`) |
| HGL | Walk the chain | HGL/EGL elevations populate (`computeStructureCalc`) |
| Inlet Spacing | Edit a grate | Spread updates — these functions did **not** move, so this confirms the boundary held |
| BMP / Outlet | Build a rating curve | Stage-discharge table populates — also did not move |
| Detail sheets | Open each printable sheet | Renders real numbers, not `NaN` or blanks |
| Export | Export to xlsx, then re-import that file | Round-trips without error |

**The console must stay completely clean.** A single `ReferenceError` here is a real bug the suites
do not cover — which is exactly why this step is manual and mandatory.

- [ ] **Step 6: Visualizer smoke test**

Open the built `visualizer/storm-drain-visualizer.html` by double-clicking. Load a built-in sample
project, then import a calculator xlsx export. The profile should render exactly as before.

8a inlines the engine into the visualizer for *availability only* and changes none of its internals,
so any visual difference here is a bug, not an improvement. De-duplicating the visualizer onto the
shared engine is Spec 8d.

- [ ] **Step 7: Nothing to commit**

If every check passed, no files changed in this task. If Step 1's counts differ from the table, do
not adjust the table — fix the code, or stop and report.

---

## Done when

- [ ] `drainage-calculator/lib/calc-engine.js` exists and exposes `window.__calcEngine` with `setState`/`getState`
- [ ] `tests/engine-characterization.mjs` and its recorded baseline exist and pass
- [ ] Both build scripts inline the engine and **throw** on a missing marker
- [ ] `visualizer/visualizer-tests/_harness.js` eagerly inlines the engine for jsdom
- [ ] Unit 98 / visualizer 133 / pytest 87+5 — exact counts
- [ ] Characterization 4 pass
- [ ] `grep -c '<script src='` is `0` in both built files
- [ ] Identifier audit reports `UNRESOLVED: (none)`
- [ ] Every calculator tab exercised by hand with a clean console
- [ ] `window.__sdc`'s surface is unchanged

## Report rather than work around

Three failures in this plan are findings, not obstacles. Stop and report; do not make them go away.

**1. A computed value changed.** The characterization suite fails, or a unit test asserts a different
number than before. The extraction was not behavior-neutral — most likely a moved function now
closes over a *different* binding than it did inline (a shadowed variable, or a constant that moved
while a stale copy stayed behind). Do not update the baseline. Do not loosen the tolerance. Stash
the task's changes, confirm the baseline passes on the previous commit, and report which field moved
and by how much. Spec 8b's `RCP-*` rules compare stored design values against this engine; a 0.01 ft
drift here becomes a false positive on every reviewer's screen downstream.

**2. The built file contains a `<script src=`.** Do not "fix" it by shipping `lib/calc-engine.js`
next to the built HTML. The single-file rule exists because users download one file and open it
offline with no network and no sibling files. Fix the build script's regex.

**3. A tab throws `ReferenceError` in Step 5 while all suites are green.** This is Spec 8a risk 1
realized, and it is useful: it names a code path with zero test coverage. Fix the missing
identifier, then say which path it was — that gap belongs in the backlog even after the symptom is
gone.

One more trap, listed because it has already cost time on this codebase: `tests/run-tests.mjs` loads
the **built** `storm-drain-design-calculator.html`, not the dev file. If a change appears to have no
effect at all, you forgot `node drainage-calculator/build.js`. Check that before anything else.
