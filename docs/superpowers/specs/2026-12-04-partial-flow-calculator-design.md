# Partial-Flow Pipe Calculator — Design

**Date:** 2026-12-04 · **Status:** Approved · **Prompt:** `2026-12-04-partial-flow-calculator-prompt.md`

A standalone, offline, single-file HTML tool for one storm drain pipe run
flowing partially full. Independent of the main calculator, its templates and
its engine. US customary units only.

## 1. Files

```
partial-flow-calculator/
  partial-flow-calculator-dev.html   edit this (references lib/*.js via <script src>)
  lib/pf-engine.js                   pure math; UMD-style: window.PF + module.exports
  lib/pf-data.js                     size series + materials (data only)
  build-pf.js                        inlines lib/*.js -> partial-flow-calculator.html
  partial-flow-calculator.html       built output; committed; never hand-edit
  pf-tests/                          node --test suite (package.json "test")
```

Built file: no external requests, no CDN, opens by double-click. Deployed to
gh-pages as `partial-flow.html`.

## 2. Inputs

| Input | Unit | Notes |
|---|---|---|
| Design Q (total) | cfs | > 0 |
| U/S invert, D/S invert | ft | S = (US − DS) / L; S ≤ 0 → error, no results |
| Length L | ft | > 0 |
| Barrels N | — | integer ≥ 1; Q_b = Q / N; identical barrels |
| Shape | — | circular / elliptical (horizontal) / rectangular (closed box) |
| Size | — | series dropdown per shape + "Custom" (free entry) |
| Material | — | sets default n; n field editable (override flagged "custom n") |

**Size series**
- Circular, D (in): 12, 15, 18, 21, 24, 27, 30, 33, 36, 42, 48, 54, 60, 66, 72,
  78, 84, 90, 96, 102, 108, 114, 120, 132, 144.
- Elliptical, span × rise (in), MDSHA Table 4-6 (same list as
  `docs/template-analysis/partial_flow_tables.py`): 23×14, 30×19, 34×22, 38×24,
  42×27, 45×29, 53×34, 60×38, 68×43, 76×48, 83×53, 91×58, 98×63, 106×68,
  113×72, 121×77.
- Rectangular, span × rise (ft), ASTM C1433 precast box: every span 3–12 ft
  paired with every rise 2 ft ≤ rise ≤ span (integer feet). Haunches neglected
  (sharp-cornered rectangle) — stated in the step-by-step notes.

**Materials (MDSHA Table 4-13, p 4-45, design n):** Concrete pipe 0.013;
Concrete box 0.013; Spiral rib metal 0.013; Corrugated metal (2⅔×½, 3×1, 5×1,
6×1) 0.024; Structural plate (6×2, 9×2½) 0.035; HDPE smooth (Type S) 0.013;
HDPE corrugated (Type C) 0.024; PVC smooth 0.013; Polypropylene smooth 0.013.
Rectangular defaults to Concrete box.

## 3. Hydraulics (constant n)

Manning: V = (1.486/n) R^(2/3) S^(1/2); Q = V·A. Per barrel; totals = N × per-barrel.
"D" in y/D means rise (diameter for circular).

- **Circular:** θ = 2·acos(1 − 2y/D); A = D²(θ − sin θ)/8; P = Dθ/2.
- **Elliptical** (a = span/2, b = rise/2, z = y − b): A closed-form (same as
  `partial_flow_tables.elliptical_area`); P = ∫ arc length, Simpson, 4096 panels.
  Full P via Ramanujan II (check: Simpson full P within 1e-6 of Ramanujan).
- **Rectangular** (b = span, h = rise): y < h → A = b·y, P = b + 2y.
  Full: A = b·h, P = 2b + 2h. Normal depth stays implicit (R depends on y), so
  it also iterates; table is short.

**Full flow:** A_f, P_f, R_f, V_f, Q_f (per barrel and total).

**Normal depth:** solve Q_calc(y) = Q_b by false position (Illinois) on y ∈ [0, y_peak], where
y_peak is the depth of max Q (found once by golden-section search on the
shape's Q(y) curve: ≈0.938D circular). Stop at |ΔQ|/Q_b < 1e-6 or 60 iterations.
- Q_b > Q_peak → **Surcharged**: no normal depth; show full-flow results and
  "pressure flow — design Q exceeds max open-channel capacity (Q_peak = …)".
- Q_b between Q_f and Q_peak → valid depth above 0.938D, flagged
  "unstable zone (y/D > 0.94 region; small Q change → pipe fills)" for circular
  and the equivalent for elliptical. For a closed box Q_peak = Q just before
  the top touches, so Q_b > that → surcharged.

**Results shown:** y (ft and in), y/D, A, P, R, V, Q_calc, Q/Q_f, V/V_f,
top width T, Froude number Fr = V / √(g·A/T) — and "% full" by depth.
(T and Fr are cheap extras that tell the engineer sub/supercritical; keep.)

## 4. Tabs

1. **Calculator** — inputs | result cards (Full / Partial / Ratios) |
   step-by-step | iteration table.
   - Step-by-step: each equation printed symbolically, then with numbers
     substituted, then the result, e.g.
     `θ = 2·acos(1 − 2·0.812/2.000) = 2·acos(0.188) = 2.764 rad`.
     Elliptical P line states "Simpson's rule, 4096 panels".
   - Iteration table columns: #, y_lo, y_hi, y_trial, y/D, A, P, R, Q_calc,
     Q_calc − Q_b, % error. Rows for all three shapes. Converged row highlighted.
2. **Chart** — inline SVG (no library): x = ratio 0–1.1, y = y/D 0–1, curves
   Q/Q_f and V/V_f for the current shape (elliptical: current span:rise;
   rectangular: current aspect). Design point marked with crosshairs + label.
   Hover readout. Gridlines at 0.1.
3. **Lookup table** — y/D 0.01–1.00 by 0.01, columns A/A_f, P/P_f, R/R_f,
   V/V_f, Q/Q_f for the current shape/size. Interpolation panel: choose input
   kind (Q/Q_f, V/V_f, Q_partial cfs, V_partial ft/s); partial values convert
   with the current pipe's Q_f/V_f per barrel. Linear interpolation between
   bracketing rows; reports **every** root (V/V_f peaks ≈0.81 and Q/Q_f ≈0.94,
   so a value can map to two depths); out-of-range → explicit message.
   Bracketing rows highlighted in the table.

## 5. Layout

```
DESKTOP ≥1100px
┌──────────────────────────────────────────────────────────┐
│ Partial-Flow Pipe Calculator        [Calc][Chart][Table] │
├───────────────┬──────────────────────────────────────────┤
│ INPUTS        │ RESULTS  full | partial | ratios (cards) │
│ (sticky)      │ STEP-BY-STEP                             │
│               │ ITERATION TABLE (scrolls)                │
└───────────────┴──────────────────────────────────────────┘
TABLET 700–1099px: inputs as 2-col grid on top; results below
MOBILE <700px: single column; tab bar scrolls; tables scroll horizontally
PRINT: inputs + results + steps + iteration table; light palette; no tab bar
```

Dark engineering aesthetic, system fonts, monospace numerics (matches the main
app's look but shares no code). Recompute on every input change; invalid input
→ inline field error and results panel shows what is missing.

## 6. Tests (`pf-tests`, node --test)

- Circular: Q_peak/Q_f = 1.0757 ± 0.001 at y/D 0.938 ± 0.002; V_peak/V_f =
  1.1397 ± 0.001 at y/D 0.81 ± 0.01; y/D 0.5 → Q/Q_f = 0.5 exactly.
- Elliptical: A/A_f and R/R_f at y/rise 0.25/0.5/0.75 match
  `docs/template-analysis/hds5_chart24_elliptical.csv` to 1e-4.
- Rectangular: hand case 4×3 ft box, n 0.013, S 0.005, Q 40 cfs → y matches
  an independent Newton solve to 1e-6.
- Solver: round-trip (y → Q → y) to 1e-6 for each shape at 10 depths.
- Surcharge flag fires at Q_b = 1.01·Q_peak; no flag at 0.99·Q_peak.
- Lookup: interpolation returns two roots for V/V_f = 1.10 (circular).
- Build: built HTML has no `src=` / `href=` to http(s) and contains `window.PF`.

## 7. Deployment & docs

- `node partial-flow-calculator/build-pf.js`; commit dev + built on main.
- gh-pages worktree `../gh-pages-deploy`: copy built file to `partial-flow.html`.
- URL: https://khnguyen88.github.io/SD-HH-calculator-vc-v1/partial-flow.html
- Add the tool + URL to `README.md` (main), gh-pages `README.md`, and
  `docs/deployment-runbook.md` (fourth app).

## 8. Out of scope

Variable-n (Camp) curves; SI units; HGL/EGL; inlet/outlet control; vertical
elliptical; arch pipe; Excel export.
