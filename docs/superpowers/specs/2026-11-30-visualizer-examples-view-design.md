# Visualizer Examples view — Design

Date: 2026-11-30
Related: Spec 7c partial-flow display (`docs/superpowers/specs/2026-11-28-spec7c-partial-flow-display-design.md`)

## Problem

Spec 7c added per-pipe partial-flow blocks to the calculator and the
visualizer. That works for a user who already has a network loaded,
but it does not answer the reviewer question "what equations did you
use, and where did each number come from?"

The user asked for a dedicated examples section in the visualizer
that walks through the pipe hydraulics across every shape × barrel
combination, with the equations and substituted arithmetic shown in
detail, and with the underlying table or chart referenced in context.
The ask covers SD capacity (Manning full-flow), partial flow, and
HGL components (friction + structure loss).

## Non-goals

- Not making examples editable. Fixed configurations only.
- Not inlining the full elliptical/rectangular DATA3 partial-flow
  tables into the visualizer. The equivalent-D approximation path
  the engine already uses is what's documented; a note points at
  the DATA3 block in the xlsx template for the per-shape numbers.
- Not adding IDF / rainfall-intensity examples. SD capacity + HGL
  only, per the user's framing.
- Not touching the calculator app. Visualizer-only.
- Not re-solving anything: every number comes from a
  `window.__calcEngine` call.

## Design

A new top-level view **"Examples"** in the visualizer, alongside
ISO / Profile / Ledger / HGL. It renders seven pipe-hydraulic
examples as a scrollable, printable reference.

### Example matrix

**Shared parameters** (so comparison is meaningful across the six
shape × barrel cases):

| Parameter | Value |
|---|---|
| Manning's `n` | 0.013 |
| Pipe slope `S` | 0.012 ft/ft |
| Length `L` | 100 ft |
| Design Q | 4.82 cfs (the half-full reference case from Spec 7c) |

**Six shape × barrel configurations:**

| # | Shape | Size | Barrels |
|---|---|---|---|
| 1 | Circular | 24″ | 1 |
| 2 | Circular | 24″ | 2 |
| 3 | Elliptical | 23×14 (span × rise) | 1 |
| 4 | Elliptical | 23×14 | 2 |
| 5 | Rectangular | 24×24 | 1 |
| 6 | Rectangular | 36×24 | 2 |

**Seventh example — junction:** two inflow pipes converging into a
manhole at 30° and 90° deflection, one outgoing pipe. Shows the
controlling-angle rule, kB interpolation off the engine's `TABLE46`
curve (rendered as a mini SVG with the picked point marked), and
Hb = kB · Vout² / 2g.

### Walkthrough content per example

Each of the six pipe examples renders:

1. **Given** block: shape label, size, barrels, n, S, L, Q.
2. **Shape geometry**: shape-specific formulas for A, P, R, D_eq,
   rendered as equation → substituted → result.
   - Circular: `A = π·d²/4`, `P = π·d`, `R = d/4`, `D_eq = d`.
   - Elliptical: `A ≈ π·S·T/4`, `P` via Ramanujan I, `R = A/P`,
     `D_eq = √(S·T)` (equivalent-D).
   - Rectangular: `A = W·H`, `P = 2(W+H)`, `R = A/P`,
     `D_eq = 2·W·H/(W+H)`.
3. **SD capacity (Manning full-flow)**: `Qfull_per_barrel =
   (1.486/n)·A·R^(2/3)·S^(1/2)`, then `Qfull_total = Qfull_per_barrel
   × barrels`.
4. **Partial-flow derivation**: reuses `partialFlowSteps` from
   Spec 7c. Method label present.
5. **Table/chart reference**: for circular, a seven-row slice of
   DATA2 (±3 around the picked `y/d₀`) with the picked row
   highlighted. For elliptical and rectangular, a plain-text note
   naming the equivalent-D approximation and the DATA3 block in the
   xlsx template; no inlined DATA3 slice in this scope.
6. **Ratios**: `Vp/Vf` and `Qp/Qf` with brief explanation.
7. **Friction loss**: `Sf = (Q·n / (1.486·A·R^(2/3)))²`, then
   `Hf = Sf·L`, substituted with the example's numbers.

The junction example (seventh) renders:

1. **Given** block: two inflow angles (30°, 90°), two inflow Q's,
   one outgoing pipe geometry.
2. **Controlling-angle rule**: cites MDSHA Ch. 5 / MCDOT §4.3.2.3;
   picks the smaller-Lv angle (default).
3. **kB interpolation**: mini SVG showing the engine's `TABLE46`
   curve (angle vs kB) with the picked point marked; prints the two
   bracketing rows and the linear-interpolated kB.
4. **Structure loss**: `Hb = kB · Vout² / 2g`, substituted.

### Data flow

```
User clicks "Examples" view
  ↓
renderActiveView() → renderExamplesView()
  ↓
reads EXAMPLES from examples-data.js
  ↓
for each example:
  renderExample(example, window.__calcEngine, el, fmt)
    → calls engine.pipeGeometry(fakeRow) → A, P, R, D_eq
    → calls engine.manningFullFlow(n, A, D_eq, S, R)
    → calls engine.partialFlowSteps({...})
    → for circular: renderData2Slice(centerYr)
    → for junction: engine.interpKb(angle) + renderKbCurve(angle, TABLE46)
    → composes into one <section>
  ↓
Seven sections render in a scrollable Examples view.
```

Every displayed number comes from an engine call. The renderer
performs no arithmetic. This matches the Spec 7c pattern and makes
the "no locally recomputed number" guard test straightforward.

## Component / file layout

**New files:**

| File | Role |
|---|---|
| `visualizer/lib/examples-data.js` | `EXAMPLES` — seven configurations as a pure data array. Each entry: `{id, label, shape, size, barrels, n, S, L, Q}`. The junction entry adds `{inflows: [{angle, Q, size}], outgoing: {shape, size, n, S, L}}`. |
| `visualizer/lib/examples-renderer.js` | `renderExample(example, engine, el, fmt)`; `renderData2Slice(pickedYr, el, fmt)` where `pickedYr` is the y/d₀ returned by `engine.solvePartialFlow` for the example; `renderKbCurve(angle, table46, el)`. Takes DOM helpers and the engine as parameters — no globals. |
| `visualizer/visualizer-tests/examples-view.test.js` | 28 tests across seven examples: step count, equation presence, engine-sourced numbers, table-slice correctness, kB-curve interpolation agreement. |

**Modified files:**

| File | Change |
|---|---|
| `visualizer/storm-drain-visualizer-dev.html` | Add placeholder + script-src pairs for the two new modules (same pattern as `CALC_ENGINE_PLACEHOLDER`). Add `view-examples` to the view switcher. Add topbar entry. Expose `renderExamplesView` on `window`. |
| `visualizer/build-visualizer.js` | Add two inline passes mirroring the existing `calcEngineRe` block — function replacer, strict regex, failure on missing marker. |
| `docs/engineering-methodology.md` | §3.1 (Spec 7c addition) gains one line: "live worked examples of this derivation, across all shape × barrel combinations, are in the Visualizer's Examples view." |
| `docs/HANDOFF.md` | New line under "Cleared on 2026-11-30" (or new date if session rolls over) summarising the feature and its commit range. |

## Verification contract

- `cd tests && npm test` → 147 pass / 0 fail (unchanged — Chain B is visualizer-only).
- `cd visualizer/visualizer-tests && npm test` → **~165 pass / 0 fail** (137 existing + ~28 new).
- `cd qa-qc-checker/qaqc-tests && npm test` → 104 pass / 0 fail.
- `cd docs/template-analysis && python -m pytest` → 145 passed / 5 skipped.
- `git log -1 --oneline -- tests/baseline/engine-baseline.json` → `68fc63b` (unmoved).
- `grep -c '<script src=' visualizer/storm-drain-visualizer.html` → 0.
- `grep -c 'EXAMPLES_DATA_PLACEHOLDER' visualizer/storm-drain-visualizer.html` → 0.
- `grep -c 'EXAMPLES_RENDERER_PLACEHOLDER' visualizer/storm-drain-visualizer.html` → 0.

Three cross-surface guards embedded in the new tests:

1. **Every rendered example cites its table or notes the
   approximation.** Circular → mentions "DATA2" in text; elliptical
   and rectangular → mention "equivalent-D" and the partial-flow
   method label; junction → mentions "kB".
2. **No locally recomputed number.** For each example, the test
   reads the rendered text, locates the `Qfull` substring, asserts
   the engine-computed value is present. Same for partial-flow V
   and friction Hf.
3. **Shape geometry formulas are correct for the printed numbers.**
   Picks one geometry number per shape (circular `A = 3.14 sf` for
   24″; rect `A = 4.00 sf` for 24×24; elliptical `A = 1.76 sf` for
   23×14). Drifts fail the test.

## Risk + rollback

- **Risk: TABLE46 shape.** The kB curve values are embedded in the
  engine; the renderer needs to know whether TABLE46 is an array of
  `[angle, kB]` pairs or a keyed object. Mitigation: Task 1 of the
  plan reads TABLE46 before touching the renderer.
- **Risk: shared parameters surcharge some examples.** `Q = 4.82,
  S = 0.012, n = 0.013, d = 24″` is the half-full reference; a
  2-barrel 36×24 rectangular pipe at the same Q will be far below
  half full. That's honest — the partial-flow block reports a
  small y/d₀ and the reader learns something. If you later want
  comparable depths rather than comparable Q, the plan can pick
  per-example Q.
- **Risk: print pagination.** Seven examples with mini-charts will
  span 5-8 pages. The renderer puts `page-break-inside: avoid` on
  each example section.
- **Rollback:** each of the four commits is independently
  revertable; the UI wire-up (commit 2) depends on the lib modules
  (commit 1), so revert in reverse order.

## Commit granularity

Four commits land in order:

| # | Commit | What lands |
|---|---|---|
| 1 | `feat(viz): add examples-data + examples-renderer lib modules` | Both new `lib/*.js`; `build-visualizer.js` inlines them; placeholders in dev HTML; no UI wire-up yet. |
| 2 | `feat(viz): Examples view with 7 shape×barrel+junction walkthroughs` | Dev HTML gains the view id + topbar entry + `renderExamplesView`. Rebuild. |
| 3 | `test(viz): snapshot-grade tests for the 7 examples` | The 28-test file. Must pass against commit 2's built HTML. |
| 4 | `docs: methodology pointer to the Examples view; handoff` | §3.1 pointer; HANDOFF closure. |

## Acceptance

- Clicking the Examples view in the built visualizer renders all
  seven examples, each with its geometry → Qfull → partial-flow →
  ratios → friction-loss walkthrough, equations and substituted
  arithmetic visible.
- The junction example renders a legible kB mini-chart with the
  picked angle marked.
- "Print this reference" produces a clean PDF.
- All four test suites pass; characterization baseline unmoved;
  built visualizer passes the single-file / offline rule.
- HANDOFF and methodology doc reflect the new feature.
