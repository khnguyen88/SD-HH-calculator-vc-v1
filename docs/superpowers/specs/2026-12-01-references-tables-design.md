# References & Lookup Tables (in both apps) — Design

Date: 2026-12-01
Related: Spec 7c (partial-flow display), 2026-11-30 Visualizer Examples view.

## Problem

Spec 7c's per-pipe partial-flow blocks and the 2026-11-30 Examples
view both reference external documents (HEC-22, HDS-5, MDSHA, MCDOT,
PG County SWM) and internal lookup tables (DATA2 for circular
partial flow, TABLE46 for elliptical equivalent diameters, HEC-22
Table 9.4 for structure-loss k_Ah). The references sit inline as
plain text; a reviewer who wants to audit a number against the
source has to leave the app.

The user asked for (a) hyperlinks to the public sources where they
exist, and (b) the referenced tables embedded in the app so the
audit can happen without leaving.

The same material has to live in **both** the calculator and the
visualizer (the user's explicit ask). The calculator's natural home
is a new section in the formulas-reference view. The visualizer
gets a new top-level view "References" alongside iso / profile /
Examples.

## Non-goals

- Not clickable-to-fetch URLs. The app stays single-file / offline;
  links open in a new tab via the user's browser, no network calls
  at build or load time.
- Not inlining the HDS-5 Chart 24 as an image. HDS-5 is not in the
  repo (verified during Spec 7b planning). The TABLE46 lookup
  (circular-equivalent sizes for 20 ASCE elliptical dimensions) is
  the data the engine actually uses — it is the HDS-5 Chart 24
  **proxy** the apps consume. The external chart URL stays in the
  References block.
- Not inlining the MDSHA / MCDOT / PG County PDFs themselves. The
  repo already carries them; the URLs in the References block point
  at the public hosts for users outside the repo context.
- Not refactoring where references already live inline in the
  Examples view. Those stay. The new section is the authoritative
  reference; the inline mentions become cross-links in spirit.
- Not sharing a single data/renderer module across the two apps.
  The calculator extends `buildFormulasReferenceSheet` directly
  (its established pattern); the visualizer gets new lib modules
  for data + renderer (its established pattern).

## Design

### Reference content (same in both apps)

**A: External document references (table)**

| Doc | Section / table / chart | Public URL |
|---|---|---|
| FHWA HEC-22 (4th ed., 2024) | Table 9.4 (k_Ah values) | https://www.fhwa.dot.gov/engineering/hydraulics/pubs/24006/hif24006.pdf |
| FHWA HDS-5 (3rd ed., 2012) | Chart 24 (elliptical partial flow) | https://www.fhwa.dot.gov/engineering/hydraulics/library_arc.cfm?pub_number=7&id=13 |
| MDSHA Drainage Manual (Sept 2023) | Ch. 5 §5.3.4, Fig. 5-8 | https://www.roads.maryland.gov/OPPEN/DrainageManual.pdf |
| MCDOT Drainage Manual (June 2014) | §4.3.2.3, p. 46 | (County DOT site) |
| PG County SWM Manual (Sept 2014) | Ch. 8 §8.2.1; C-19/G-8/G-9/C-20/C-21/H-6/L-4/I-2 | (County DPIE site) |

**B: Full DATA2 table (circular partial-flow lookup)**

100 rows (y/d₀ = 0.01 … 1.00) with columns y/d₀, A·R^(2/3)/d₀^(8/3),
A/d₀². Values computed on demand from `engine.partialFlowCircular`
— matches the xlsx DATA2 to 2×10⁻³ (verified in Spec 7c Task 8).
Rendered scrollable. Wrapped in a `<details>` element so the
default-collapsed state keeps the page short; the user clicks to
expand.

**C: Full HEC-22 Table 9.4 (k_Ah values)**

Five rows (the HEC-22 knots), both as a text table and as the
existing SVG curve render. Columns: interior angle θ (°),
deflection (°), k_Ah. Values from `engine.kAhFromAngle("access_hole", d)`.

**D: TABLE46 (HDS-5 Chart 24 proxy — circular/elliptical equivalents)**

~20 rows pulled from `engine.TABLE46`. Columns: circular diameter
(in), circular area (sf), elliptical span (in), elliptical rise
(in), elliptical area (sf). This is the lookup the engine uses when
`pipeGeometry` encounters an elliptical shape.

### Placement

**Calculator:** new section 11 in `buildFormulasReferenceSheet`
("References & Lookup Tables"). Follows sections 1-10 immediately;
same `csSection` / `csTable` scaffolding the other sections use.

**Visualizer:** new top-level view `"references"` alongside
`"iso"` / `"profile"` / `"examples"`. Button next to the Examples
segment. Reuses the same `examplesHost` div approach — a dedicated
`referencesHost` div that `renderActiveView` shows/hides based on
`state.ui.view`.

### Component / file layout

**New files:**

| File | Role |
|---|---|
| `visualizer/lib/references-data.js` | `REFERENCES` constant — array of `{doc, section, url}` entries. Pure data. |
| `visualizer/lib/references-renderer.js` | `renderReferencesView(engine, el, fmt)` — composes the four sub-blocks. Table-render helpers for DATA2 full, HEC-22, TABLE46. |

**Modified files:**

| File | Change |
|---|---|
| `visualizer/storm-drain-visualizer-dev.html` | Placeholder pairs; new `referencesHost` div; `renderActiveView` gains a `"references"` branch; topbar gains a fourth segment; CSS for tables / details. |
| `visualizer/build-visualizer.js` | Two new inline passes. |
| `visualizer/visualizer-tests/_harness.js` | Two new eager-inlines. |
| `drainage-calculator/storm-drain-design-calculator-dev.html` | `buildFormulasReferenceSheet` gains section 11 that renders all four sub-blocks inline using the existing `csSection` / `csTable` helpers. No new global file; the data constants live inside the function. |
| `docs/engineering-methodology.md` | §3.1 pointer updated: "and a References & Lookup Tables section of the calculator's formulas-reference view." |
| `docs/HANDOFF.md` | Closure line. |

## Verification contract

- `cd tests && npm test` → 149 pass / 0 fail (147 + 2 new for the
  calculator References section).
- `cd visualizer/visualizer-tests && npm test` → 160 pass / 0 fail
  (154 + 6 new: 2 References-view tests, 2 DATA2-full tests,
  2 TABLE46 tests).
- `cd qa-qc-checker/qaqc-tests && npm test` → 104 / 0 fail.
- `cd docs/template-analysis && python -m pytest` → 145 / 5 skipped.
- `git log -1 --oneline -- tests/baseline/engine-baseline.json` →
  `68fc63b`.
- `grep -c '<script src=' visualizer/storm-drain-visualizer.html` → 0.
- `grep -c 'REFERENCES_DATA_PLACEHOLDER'
  visualizer/storm-drain-visualizer.html` → 0.
- `grep -c 'REFERENCES_RENDERER_PLACEHOLDER'
  visualizer/storm-drain-visualizer.html` → 0.

Guards embedded in new tests:

1. Every rendered References block contains at least one `<a href>`
   pointing at a known host (`fhwa.dot.gov` or the Maryland /
   Montgomery / Prince George's roads site).
2. Full DATA2 render has 100 rows + 1 header = 101 `<tr>` total;
   the row at y/d₀ = 0.50 has `A/d₀² = π/8 = 0.3927` to the
   displayed precision.
3. TABLE46 render has the row for `cdia = 24`, `espan = 30`,
   `erise = 19`, `earea = 4.1` — the first non-circular canonical
   entry — exactly as the engine exposes it.
4. HEC-22 Table 9.4 render has exactly 5 rows; the deflection = 90°
   row has `k_Ah = 1.00` from the engine.

## Acceptance

- Calculator formulas-reference view renders section 11 with the
  four sub-blocks; `Print this reference` preserves pagination.
- Visualizer "References" view renders the same material; button
  switches it on/off alongside iso/profile/Examples.
- All four test suites pass; characterization baseline unmoved;
  built apps pass the single-file / offline rule.
- Methodology §3.1 and HANDOFF reflect the new feature.

## Commit granularity

Four commits:

1. `feat(viz): references-data + references-renderer lib modules`
2. `feat(viz): References view wired into the switcher`
3. `feat(calc): References & Lookup Tables section in the formulas reference`
4. `docs: references feature closure + methodology pointer`
