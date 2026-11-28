# Spec 8a — Calc Engine Extraction (shared module)

- **Date:** 2026-11-28
- **Status:** Design approved. Prerequisite for Spec 8b. **Blocked by Spec 8a-pre.**
- **Type:** Pure refactor. Zero behavior change.

## Prerequisite: Spec 8a-pre

`tests/run-tests.mjs` was red at design time — 27 of 115 failing, all stale tests from Specs
"drop legacy writer" and 6. 8a's entire acceptance criterion is "zero behavior change, verified by
the existing suites," which is unverifiable against a red baseline: a post-refactor failure cannot
be distinguished from a pre-existing one.

**Spec 8a-pre repairs the suite first** (4 tests repointed, 6 rewritten, 17 deleted) and lands on
**98 pass / 0 fail**. That is the number this spec holds steady against. Do not start 8a until
8a-pre's final verification reads 98/0.

8a-pre also removes two guards that 8a would have wanted — #76 (exported HGL vs live computed) and
#96 (exported Upstream EGL vs live computed) — because neither value is exported any more. Their
replacement is 8a's first task: a recorded characterization baseline, which covers strictly more
surface than the two deleted tests did. See the "No new tests" non-goal below, which is relaxed
for exactly this.

## Problem

The calculation engine lives inline in `drainage-calculator/storm-drain-design-calculator-dev.html`
inside an IIFE. `window.__sdc` (line ~7017) already re-exports most of it for tests, so the
functions are *reachable* — but they are not *portable*. A separate app cannot consume the engine
without loading the entire calculator HTML (DOM, CSS, UI handlers, SheetJS, the base64 golden
template — ~670 KB of unrelated payload).

Spec 8b (QA/QC Checker) needs to recompute a design independently and compare against stored
values. That requires the engine as a standalone module.

## The real constraint: the `state` singleton

The engine functions are not pure. They read a module-scoped mutable `state` object:

- `computeTotalFlow(structureId, seen, stormOverride)` walks `state.pipes`
- `computeStructureCalc(structureId, ...)` resolves structures via `state.structures`
- `computeRowIntensity(row, settings)` reads `state.rainfall`
- `calcDrainageRow(row)` reads `state.hydrology`

Two ways to make this consumable:

| Option | Description | Cost |
|---|---|---|
| **A. Keep the singleton; add `setState(model)`** | Engine keeps reading one module-scoped `state`. Consumers assign it before calling. Calculator keeps mutating the same object it does today. | Low. Mechanical move. |
| **B. Thread state as a parameter** | Every engine function takes `state` explicitly. Pure functions. | High. ~40 call-site signatures, hundreds of internal callers. |

**Decision: A.** B is the better long-term shape but it is a large, risky, behavior-sensitive
refactor that would swamp the actual goal. A preserves the calculator's existing semantics exactly
(the calculator never calls `setState`; it continues mutating the live object), while giving 8b a
clean injection point. Revisit B only if a future consumer needs two models in memory at once.

## Design

### New file: `drainage-calculator/lib/calc-engine.js`

Follows the established shared-module pattern (`lib/xlsx-shape-reader.js`): a plain script that
attaches a single global, inlined at build time by each consuming app's build script.

```js
window.__calcEngine = {
  setState,        // (model) => void   — replaces the module-scoped state
  getState,        // () => state       — for the calculator's own mutation path
  // geometry + Manning
  pipeGeometry, manningFullFlow, pipeEffectiveN, frictionSlope,
  pipeInvertState, pipeEffectiveSlope, pipeIdealMinSlope, pipeCrownMatchCheck,
  // flow accumulation
  computeTotalFlow, computeContributingArea, computeSplitterSplit, pipeDesignQ,
  // per-row calcs
  calcDrainageRow, calcPipeRow, computeStructureCalc,
  // Tc / TR-55
  computeTr55, tr55SegmentCalc, tr55SheetFlowTt, tr55ShallowVelocity,
  tr55TravelTime, tr55ChannelVelocity, tr55DefaultSegment,
  // intensity
  lookupIntensity, interpolatePL, computeRowIntensity,
  // HGL
  hglMethodFromLabel, hglMethodLabel,
  // constants
  TR55_SHALLOW_CP, TR55_SHEET_N, TR55_CHANNEL_N, TR55_SEGMENT_TYPES,
  MDSHA_INTENSITY, MOCO_INTENSITY, NOAA_ATLAS14, kAhFromAngle,
};
```

Note `pipeGeometry`, `manningFullFlow`, `pipeEffectiveN`, and `pipeInvertState` are **not**
currently in `window.__sdc` — they get exposed for the first time here. That is additive and
cannot break existing callers.

### Explicitly out of the engine

These stay in the calculator; they are UI, I/O, or presentation concerns, not computation:

- Rating curves / BMP outlet (`computeRatingCurve`, `weirQ`, `orificeOrPipeQ`, `deviceQ`,
  `resolveTailwater`, `generateStageList`, `circularSegment`) — the checker does not review BMPs.
  Revisit if a future spec adds BMP QA rules.
- Inlet spacing (`computeInletRow`, `computeInletChain`, `computeSpread`, `computeInterception`,
  `computeSxEff`) — same reasoning; no inlet-spacing QA rules in 8b's catalog.
- All `build*Sheet` / `render*` functions, `captureState` / `restoreState`, `buildWorkbook`,
  `importExcel`, visualizer handoff.

### Calculator dev-file changes

1. Delete the moved function bodies.
2. Insert the placeholder pair before the app IIFE, matching the shape-reader convention:

```html
<!-- CALC_ENGINE_PLACEHOLDER -->
<script src="lib/calc-engine.js"></script>
```

3. Inside the IIFE, destructure from the global once so the ~200 existing call sites keep their
   current bare-name form and need no edits:

```js
const { calcPipeRow, computeStructureCalc, computeTotalFlow, /* ... */ } = window.__calcEngine;
```

4. Point the engine at the calculator's live `state` once during init: `__calcEngine.setState(state)`.
5. Keep `window.__sdc` exactly as it is — it re-exports the same function identities, so every
   existing test keeps passing unchanged. `__sdc` becomes a thin alias layer over `__calcEngine`.

### Build-script changes

`drainage-calculator/build.js` and `visualizer/build-visualizer.js` each gain one inline step,
copied from their existing `xlsx-shape-reader` block: read `lib/calc-engine.js`, regex-replace the
placeholder comment plus the dev-mode `<script src>`, escape `$`, throw if the marker is missing.

Relative order of the engine and the shape reader does not matter — `xlsx-shape-reader.js`
references no engine function (verified by grep). Both must be inlined before the app IIFE runs,
which the existing placeholder positions already guarantee.

### Visualizer

The visualizer currently carries its own copy of some pipe-geometry logic. Scope for 8a is
*availability only* — inline the module and leave the visualizer's internals untouched.
De-duplicating the visualizer onto the shared engine is a follow-on (8d), deliberately excluded
here so 8a's zero-change acceptance stays verifiable.

## Acceptance — strict

**Prerequisite:** Spec 8a-pre must be complete. Against a red baseline this acceptance is
unverifiable, because a post-refactor failure cannot be distinguished from a pre-existing one.
8a-pre shipped on `feature/spec8a-pre-test-repair`; the three counts below were **measured on
2026-11-28** after its final commit, not projected.

| Suite | Command | Expected |
|---|---|---|
| Calculator | `node --test tests/run-tests.mjs` | **98 pass / 0 fail**, plus the characterization tests added by 8a's first task |
| Visualizer | `node --test *.test.js` in `visualizer/visualizer-tests/` | **133 pass / 0 fail** |
| Template | `pytest docs/template-analysis/` | **87 passed / 5 skipped** |
| Built output | `node drainage-calculator/build.js` | single file, opens offline, no 404 for `lib/calc-engine.js` |

Note on the visualizer command: those files are `*.test.js`, not `*.test.mjs`. A bare `node --test`
in that directory discovers nothing and exits `0` with `# tests 0` — a green run that proves
nothing. Pass the glob.

The three counts are 8a-pre's measured outcome. 8a must not change any of them. The only permitted
movement is *upward* on the calculator suite, from the characterization baseline 8a adds before it
touches any engine code — and every one of those new tests must pass before the extraction starts,
not after.

**If any computed value changes, 8a has a bug.** Revert and investigate rather than updating the
expected value. This bar matters because Spec 8b's `RCP-*` rules compare stored values against this
engine — drift here turns into false positives for every reviewer downstream.

Additional check: grep the built HTML for `<script src=` to confirm nothing references an external
file. The single-file/offline rule is non-negotiable (CLAUDE.md).

## Side benefit

Outstanding item **§C.4** ("round-trip does not re-import — `importExcel` not exposed") is
*partially* addressed. `importExcel` stays out of the engine (it is I/O, not computation), so that
item is not closed by 8a — but once the engine is a module, a test can construct a model, call
`setState`, and assert computed outputs without standing up the calculator's DOM. The remaining
gap is only the file-input change path.

## Non-goals

- No pure-function refactor (option B).
- No visualizer de-duplication (8d).
- **No new tests, with one exception:** a characterization baseline recorded *before* the extraction
  begins. It replaces the #76/#96 value guards that 8a-pre had to delete, and it is what makes
  "identical values" an assertion rather than a claim. Beyond that baseline, 8a adds no coverage —
  it is verified by existing suites holding steady.
- No change to `window.__sdc`'s surface.
- No rating-curve or inlet-spacing extraction.

## Risks

1. **Hidden closure dependency.** A moved function may close over a helper or constant still left
   behind in the HTML, producing a `ReferenceError` only on a code path tests do not cover.
   *Mitigation:* after extraction, load the built file and exercise every tab manually; grep the
   module for identifiers it neither defines nor imports.
2. **Inline ordering.** Engine must be inlined before the shape reader and before app init.
   *Mitigation:* both build scripts throw on a missing marker; add an ordering assertion.
3. **Dev-mode vs built-mode divergence.** The dev file loads `lib/calc-engine.js` over `file://`,
   which some browsers block for local scripts. *Mitigation:* already true for the shape reader, so
   the existing dev workflow handles it; document in the runbook if it bites.

## Deliverables

1. `drainage-calculator/lib/calc-engine.js`
2. Updated `storm-drain-design-calculator-dev.html` (bodies removed, placeholder + destructure added)
3. Updated `drainage-calculator/build.js`
4. Updated `visualizer/build-visualizer.js`
5. Rebuilt `storm-drain-design-calculator.html` and `storm-drain-visualizer.html`

## Estimate

Half a day. The move is mechanical; most of the time goes to verifying nothing shifted.
