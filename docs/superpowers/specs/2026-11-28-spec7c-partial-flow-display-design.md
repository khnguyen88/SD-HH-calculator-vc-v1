# Spec 7c — Partial-Flow Equation + Process Display

- **Date:** 2026-11-28
- **Status:** Design approved. Sequenced after Spec 7b.
- **Scope:** Calculator app, visualizer, xlsx template

## Problem

Partial-flow depth drives the HGL walk — the velocity at partial depth sets the velocity head, and
the depth determines whether a reach is in open-channel or pressure flow. The solve itself runs
through a `DATA2` table lookup (col A = `AR^(2/3)/d₀^(8/3)`, col B = `y/d₀`, col C = `A/d₀²`).

A reviewer sees the resulting depth and velocity but not how either was obtained. The lookup is
opaque: there is no visible equation, no intermediate dimensionless parameter, and no indication
of which table or method produced the answer. That makes the single most-questioned step in the
HGL computation the hardest one to check.

## Goal

Make the partial-flow derivation visible and checkable in all three surfaces, showing both the
general method and the actual substituted numbers per pipe.

## Approved decision

**Both static reference and per-pipe worked numbers** (option C of three considered):

| Option | Chosen | Reasoning |
|---|---|---|
| A. Static equation reference only | no | Shows the method but not the arithmetic; a reviewer still cannot verify a specific pipe. |
| B. Per-pipe worked numbers only | no | Shows arithmetic with no statement of the governing method or its source. |
| **C. Static derivation + per-pipe substitution** | **yes** | The reference states the method once; the detail sheets prove it per pipe. |

Per-pipe output goes in the existing printable detail-sheet pattern (alongside
`buildPipesDetailSheet` / `buildHglRowSheet` / `buildHglDetailSheet`) rather than crowding the HGL
tab, which is already dense.

## Sequencing — 7b first

Spec 7b changes how partial flow is solved per shape: a `partialFlowMethod` Config toggle selects
equivalent-D (circular table via shape-equivalent diameter) versus per-shape lookup (HDS-5 Chart 24
for elliptical, closed-form for rectangular).

If 7c ships first, every display it adds has to be rewritten once 7b lands. **7b precedes 7c.**

Consequence for this design: the display is not allowed to imply a single universal method. Every
per-pipe block must name the method and the table that produced its numbers — e.g.
`method: equivalent-D (DATA2)` or `method: per-shape lookup (HDS-5 Ch.24, 18×29)`. Without that
label the worked numbers are unreproducible for non-circular shapes.

## The derivation to display

Full-flow Manning (English units, constant 1.486 as used throughout this project):

```
Q_full = (1.486 / n) · A · R^(2/3) · S^(1/2)
```

For partial flow the depth is unknown, so the equation is rearranged into a dimensionless
parameter that depends only on `y/d₀`:

```
          A · R^(2/3)          Q · n
         ─────────────  =  ──────────────────
            d₀^(8/3)        1.486 · S^(1/2) · d₀^(8/3)
```

The left side is a pure function of the depth ratio, which is what makes a lookup table sufficient
and avoids an iterative solve. The process:

1. Compute the dimensionless parameter from known `Q`, `n`, `S`, `d₀`.
2. Look it up in `DATA2` col A; read `y/d₀` from col B and `A/d₀²` from col C.
3. Recover physical values: `y = (y/d₀) · d₀`, `A = (A/d₀²) · d₀²`.
4. Velocity at partial depth: `V = Q / A`.
5. Velocity head: `h_v = V² / 2g`, which is what the HGL/EGL walk consumes.

The exact hand-off from step 5 into the HGL walk should be read from `calcPipeRow` /
`computeStructureCalc` during implementation rather than assumed from this spec — the display must
match the code path actually taken, including any open-channel versus pressure-flow branch.

## Surfaces

### 1. Calculator app

- **Static derivation** → `buildFormulasReferenceSheet`. Add a partial-flow section carrying the
  rearrangement above, the table-lookup rationale, and the governing citation.
- **Per-pipe substitution** → the pipe and HGL detail sheets. One compact block per reach:

```
PARTIAL FLOW — I-3 → MH-4            method: equivalent-D (DATA2)
  Q = 4.82 cfs   n = 0.013   S = 0.0120 ft/ft   d₀ = 18 in (1.500 ft)
  AR^(2/3)/d₀^(8/3) = (4.82 × 0.013) / (1.486 × 0.1095 × 3.080) = 0.1249
  DATA2 →  y/d₀ = 0.52      A/d₀² = 0.4227
  y = 0.52 × 1.500 = 0.780 ft        A = 0.4227 × 2.250 = 0.951 sf
  V = 4.82 / 0.951 = 5.07 fps        h_v = V²/2g = 0.399 ft
```

Numbers above are illustrative formatting only, not verified values.

### 2. Visualizer

The visualizer's concern is the profile, not the arithmetic. Add the same per-reach block to its
existing per-pipe inspection panel, reusing the calculator's formatter so the two cannot drift.
No change to profile rendering.

### 3. xlsx template

- **Static derivation** → `EQUATIONS + INSTRUCTIONS`, matching how other governing equations are
  already documented there.
- **Per-pipe substitution** → the intermediate values already exist as columns on
  `STORM DRAIN COMPS` (the `AY..BF` partial-flow block). The work is labelling, not computing:
  confirm each column has a row-8 header naming what it holds, and add a short note pointing from
  the `EQUATIONS` derivation to the specific column letters. Column letters move between specs, so
  the note should name headers rather than hard-coded letters wherever practical.

## Shared formatter

One function produces the per-pipe block for all three surfaces, so the calculator, visualizer, and
any future consumer cannot disagree about the same pipe. It lives in the Spec 8a engine module
(`calc-engine.js`) if 8a has landed, otherwise in the calculator with the visualizer reaching for
it the way it already reaches for the shape reader.

It returns structured step data — label, expression, substituted values, result, units — and each
surface renders that structure in its own idiom. It must not return pre-formatted HTML; a print
sheet, a canvas panel, and an xlsx cell have incompatible needs.

## Testing

- Unit-test the formatter: a known pipe produces the expected dimensionless parameter, depth,
  area, velocity, and velocity head. These are the same numbers `calcPipeRow` already returns, so
  the test doubles as a consistency check between the display and the computation.
- Assert the displayed `V` equals the `V` the HGL walk consumed. A display that recomputes
  independently and drifts from the engine is worse than no display.
- Round-trip the method label for each shape so a non-circular pipe never renders an unlabelled
  block.

## Non-goals

- No change to how partial flow is computed — 7c is display only. Any method change belongs to 7b.
- No new DATA2/DATA3 tables.
- No per-pipe display in the visualizer's profile graphics (panel only).
- No supercritical-flow treatment; storm drain reaches are assumed subcritical, consistent with 7b.

## Risks

1. **Display/engine drift.** A formatter that recomputes rather than reading engine output can
   disagree with the HGL numbers on the same sheet. *Mitigation:* the formatter consumes
   `calcPipeRow` output; the test above asserts equality.
2. **Unlabelled method after 7b.** A non-circular pipe showing a bare lookup with no method name is
   unreproducible. *Mitigation:* the method label is required, and tested per shape.
3. **Detail-sheet bloat.** Adding a block per reach lengthens an already long print output.
   *Mitigation:* keep the block to the six lines sketched above; consider a print toggle if
   reviewers find it excessive.

## Deliverables

1. Shared per-pipe partial-flow formatter + unit tests
2. Partial-flow section in `buildFormulasReferenceSheet`
3. Per-reach block in the calculator's pipe and HGL detail sheets
4. Per-reach block in the visualizer's pipe inspection panel
5. `EQUATIONS + INSTRUCTIONS` derivation section + column-reference note
6. Verified row-8 headers across the `AY..BF` partial-flow block

## Estimate

Half to one day, assuming 7b has landed and the method labels already exist.
