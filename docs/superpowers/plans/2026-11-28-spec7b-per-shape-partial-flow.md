# Spec 7b — Per-Shape Partial Flow + Rectangular Calc — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give elliptical and rectangular pipes real partial-flow hydraulics instead of a circular equivalent-diameter approximation, and make rectangular pipes compute at all in the calculator UI.

**Architecture:** A new `DATA3` sheet in the golden xlsx carries per-shape partial-flow tables, **generated from closed-form hydraulics in Python** rather than digitized from chart images. A `partialFlowMethod` Config toggle selects `per-shape-lookup` (**the default** — it is the accurate method) or `equivalent-d`, retained only to reproduce output from a prior submittal. The calculator's `pipeGeometry` gains a rectangular branch, and `calcPipeRow` gains per-barrel division.

**Default-method decision — settled, do not re-derive.** `per-shape-lookup` is the default for every shape. See spec corrections 4 and 5 for the measurements behind that. `equivalent-d` is **not** a defensible option for rectangular at all (it understates area by 22–25%) and the toggle must refuse it for that shape.

**Tech Stack:** Python 3.11 + openpyxl + pytest (template side); plain ES5-style JS in `drainage-calculator/lib/calc-engine.js` (app side, post-Spec-8a).

---

## Read this before starting: five spec corrections

The spec (`docs/superpowers/specs/2026-11-28-spec7b-per-shape-partial-flow-design.md`) is sound on intent and wrong on five specifics. Verified against the live code on 2026-11-28.

**1. The source PDFs do not contain the charts the spec wants digitized.** The spec's Phase A Tasks 1–2 say to digitize HDS-5 Chart 24 (elliptical) and Chart 10 (rectangular) from `docs/hif24006.pdf`. That file is **HEC-22 4th edition, not HDS-5**, and `docs/hif24006-hec22_v4.pdf` is a byte-identical duplicate of it. A full text scan of all 313 pages found:

| Search term | Hits in `hif24006.pdf` |
|---|---|
| `chart 24` | **0** |
| `hydraulic elements` | **0** |
| `equivalent diameter` | **0** |
| `elliptical` | 1 (p. 172, qualitative only) |
| `partial flow` | 4 (pp. 196, 205, 207, 209 — procedural prose) |

Page 172 discusses shape selection qualitatively (Table 9.1 Manning's *n*, Table 9.2 relative capacity) and cites HDS-5 only as the source of laboratory *n* values. `MDOTSHADrainageManual.pdf` has 6 mentions of "elliptical" and no partial-flow tables either.

**This plan therefore takes the fallback the spec itself recommends in its closing "Open question" section** — generate the tables from closed-form hydraulics — and keeps every downstream deliverable (DATA3, the toggle, the comparison block) intact. Only the *provenance* of the numbers changes: computed, not chart-read. This is strictly more accurate than reading pixels off a nomograph, and it removes the spec's own Risk 1 (digitization error) entirely.

**2. The Config row and column numbers are wrong.** The spec says "Add to Config sheet (row 8 — currently unused)", names `Config!B8`, and claims `projectName/exportTimestamp/templateShape/contractVersion` occupy `B1/B2/B6/B7`. None of that matches `build_golden.py`:

- `add_config_sheet` (line 76) builds rows from the `CONFIG_ROWS` tuple (line 59) via `enumerate(CONFIG_ROWS, start=3)`. There are exactly 3 entries, at rows **3, 4, 5**. Row 1 is a merged `A1:C1` header string. Rows 6+ are empty. There is no `projectName` or `contractVersion` on this sheet.
- Appending a 4th entry to `CONFIG_ROWS` therefore lands `partialFlowMethod` at **row 6**, cell **`Config!B6`** — not B8.
- Helper option-list columns are assigned `helper_col = 5 + (row_idx - 3)`, i.e. E, F, G for the three current toggles. A 4th toggle takes column **H**, and the code hides only `("E", "F", "G")` (line 143) — so **H would be left visible** unless that tuple is extended.
- Consequently the spec's "comparison block on `Config!E8:J20`" would **land on top of the hidden helper columns**. This plan puts the comparison block at **`Config!J3:O20`** instead, clear of helpers with room for a 5th toggle.

**3. Do not hardcode row 6 either.** Derive it, so a future 5th toggle cannot silently break the formulas. See Task 4 Step 3.

**4. The spec's default-method decision criterion measures the wrong quantity.** The spec (and Task 8 as originally worded) says to average the delta between methods and keep `equivalent-d` as the default if that average is <= 2%. That test was run ahead of time, closed-form, over all 16 ASCE elliptical sizes in `TABLE46`, at Q = 50% and Q = 75% of full capacity:

| Quantity compared | mean abs. delta | worst case |
|---|---|---|
| Flow area / velocity, Q = 50% full | 1.4% | 4.0% |
| Flow area / velocity, Q = 75% full | 1.2% | 2.9% |
| **Reported flow depth (y, and hence d/D)** | **+22% to +31%** | **+30.7%** |

Averaging over *all* outputs hides this: area agrees to about 1%, so a blended average passes the 2% gate while depth is wrong by a quarter. The cause is structural, not numerical — the equivalent diameter exceeds the actual rise, so depth has nowhere correct to land. A 23x14 elliptical pipe resolves to `D_eq = 18"`; at half capacity the true depth is 7.00" while the equivalent-D path reports 9.00". That is taller than the pipe's own rise would ever permit as a fraction.

**Therefore Task 8 must report area/velocity delta and depth delta as separate line items, and the decision is already made: `per-shape-lookup` is the default for every shape.** It is required outright for anything depth-dependent (reported `y`, `d/D`, freeboard checks, and the HGL walk that consumes depth). `equivalent-d` stays selectable only so a user can reproduce the numbers in a previously-submitted spreadsheet; it is not a design option. Do not re-derive the gate; do not average the two categories together.

Why `D_eq` fails on depth specifically, since knowing the mechanism prevents a wrong "fix": Table 4-6's equivalent diameter **is** the area-equivalent diameter. `SQRT(span*rise)` reproduces the published column to within 0.7 in across the series, because a circle of area `pi*D^2/4` matches an ellipse of area `pi*S*T/4` exactly when `D = sqrt(S*T)`. So the approximation is built to conserve area and makes no claim about depth — and since `D_eq` exceeds the pipe's rise (18 in against a 14 in rise for a 23x14), depth has nowhere correct to land. Area agreeing to ~1% is the approximation working as designed; depth being off 25% is it being asked a question it was never built to answer. Do not attempt to repair this by rescaling `D_eq`.

**5. Rectangular `D_eq` is not an approximation, it is wrong — and the two shapes use incompatible equivalence criteria.** Read `BK` in the live SDC sheet:

```
BK10 = IF(N10="rectangular", 2*O10*P10/(O10+P10),
       IF(N10="elliptical",  SQRT(O10*P10),
                             O10))
```

Those are two different criteria. `SQRT(span*rise)` matches **area** (above). `2*B*H/(B+H)` matches full-flow **hydraulic radius** — a rectangle's `R_full = B*H/(2*(B+H))`, a circle's is `D/4`, and equating them gives exactly that expression. Matching `R` does not match area, and the miss is large:

| Box | `D_eq` | equivalent-circle area | true area | error |
|---|---|---|---|---|
| 36x24 | 28.80 in | 651 in^2 | 864 in^2 | **-24.6%** |
| 48x36 | 41.14 in | 1330 in^2 | 1728 in^2 | **-23.1%** |
| 60x48 | 53.33 in | 2234 in^2 | 2880 in^2 | **-22.4%** |

`BF = BE*(AZ/12)^2` rebuilds flow area from that circle, so a rectangular pipe's reported partial-flow area is low by about a quarter. Worse, the criteria are cross-wired against the columns that consume them: full-flow capacity `W` uses `BI` (true per-shape area) with `BJ = BK/48` (equivalent-circle radius), so **rectangular gets the right `R` in `W` and the wrong area in `BF`, while elliptical gets the right area in `BF` and an `R` about 4% high in `W`** (`R_true` = 4.288 in vs 4.486 in for a 23x14). Each shape's `D_eq` suits one column and is then used in both.

Consequences for this plan, all three mandatory:

1. `per-shape-lookup` is the default. Task 3 writes that as the `CONFIG_ROWS` default value.
2. Task 4's branch must treat `equivalent-d` + `rectangular` as an invalid combination rather than computing it. Surface it the way the sheet already surfaces bad input, and state in `Config!C6` that the option exists only for legacy reproduction.
3. Task 6's rectangular branch in `calc-engine.js` must compute `R` from true geometry (`A/P`), not from any `D_eq`. The engine's `manningFullFlow` currently hardcodes `R = (equivDiamIn/12)/4`, which is a circle-only identity; a rectangular pipe cannot route through it.

Rectangular is the weaker case still, and for a different reason: a rectangle's flow area grows **linearly** with depth, a circle's does not. The disagreement there is a difference in character, not just magnitude, so no single-number tolerance describes it. Report it qualitatively.

### Unrelated finding — report, do not fix here

`CONFIG_ROWS[2]` still offers `hglMethod` option `"legacy both-end crown floor"`, but Spec 6 (commit `898504d`) deleted that method from the calculator; `legacy-both-crown` appears nowhere in the app, and `buildVisualizerPayload` hardcodes `hglMethod: "hec22"`. The template therefore presents a toggle value the app silently ignores. **Out of scope for 7b** — flag it to the user and let them decide whether it becomes Spec 7d. Do not quietly change it as a drive-by; it will break `test_config_sheet` assertions and the Spec 3 import contract.

---

## File structure

| Path | Change | Responsibility |
|---|---|---|
| `docs/template-analysis/partial_flow_tables.py` | **Create** | Closed-form hydraulics. Generates both CSVs. No openpyxl import — pure math, independently testable. |
| `docs/template-analysis/hds5_chart24_elliptical.csv` | **Create (generated)** | Elliptical `size, y_over_rise, a_over_afull, r_over_rfull`. |
| `docs/template-analysis/rectangular_partial_flow.csv` | **Create (generated)** | Rectangular `aspect, y_over_h, a_over_bh, r_over_h`. |
| `docs/template-analysis/build_golden.py` | Modify | Add `add_data3_sheet`; extend `CONFIG_ROWS` + hide column H; branch SDC BC/BE; add comparison block. |
| `docs/template-analysis/test_data3_sheet.py` | **Create** | Asserts DATA3 shape and analytic cross-checks. |
| `docs/template-analysis/test_partial_flow_tables.py` | **Create** | Unit-tests the math against closed-form identities, independent of any xlsx. |
| `drainage-calculator/lib/calc-engine.js` | Modify | Rectangular branch in `pipeGeometry`; per-barrel division in `calcPipeRow`. |
| `docs/template-analysis/partialflow_comparison_report.md` | **Create** | The equivalent-D vs per-shape delta study and the default-method decision. |

Note the engine path: **Spec 8a moved `pipeGeometry` and `calcPipeRow` out of the dev HTML and into `drainage-calculator/lib/calc-engine.js`.** The spec predates that and says to edit `storm-drain-design-calculator-dev.html`. Edit the engine file instead. If you add a new exported function, you must add its name in **two** places: the engine's `window.__calcEngine = {...}` export object, and the destructure block in the dev HTML (~line 738). Missing either gives `undefined`, then a `TypeError` on first render. `tests/ui-smoke.mjs` catches this.

---

## The math, stated once

Both shapes are closed-form. Deriving them here so no task has to re-derive.

**Rectangular**, width `B`, height `H`, depth `y`:
```
A(y) = B * y
P(y) = B + 2y          (open-channel: no top contact until y = H)
R(y) = A / P = B*y / (B + 2y)
A_full = B * H         P_full = 2B + 2H (closed conduit)   R_full = BH / (2B+2H)
```
Normalized by aspect `k = B/H`: `A/(B*H) = y/H`, and `R/H = (k*(y/H)) / (k + 2*(y/H))`.
Exact. No table strictly needed, but DATA3 carries it so the xlsx can `VLOOKUP` uniformly.

**Horizontal ellipse**, span `S` (horizontal axis), rise `T` (vertical axis), semi-axes `a = S/2`, `b = T/2`. Measure `z` from the ellipse centre, so depth `y = z + b` with `z` from `-b` to `b`:
```
A(z) = (2a/b) * [ (z/2)*sqrt(b^2 - z^2) + (b^2/2)*asin(z/b) + pi*b^2/4 ]
```
Check at `z = b`: `(2a/b) * (pi*b^2/4 + pi*b^2/4) = pi*a*b = pi*S*T/4`. That is the spec's Risk-1 cross-check, satisfied analytically.

Wetted perimeter has **no** closed form (elliptic integral of the second kind), so integrate numerically:
```
P(z) = 2 * integral over [-b, z] of sqrt(1 + (dx/dz)^2) dz,  x(z) = a*sqrt(1 - (z/b)^2)
```
The integrand diverges at `z = ±b` (vertical tangent), so integrate in the `theta` parameterization instead, where it is smooth:
```
x = a*sin(theta), z = -b*cos(theta),  theta in [0, pi]
ds/dtheta = sqrt(a^2*cos^2(theta) + b^2*sin^2(theta))
P(theta_1) = 2 * integral over [0, theta_1] of ds/dtheta  dtheta
```
Full perimeter at `theta_1 = pi` matches Ramanujan's approximation to ~1e-5, which is Task 1's validation hook.

---

## Task 1: Closed-form partial-flow math module

**Files:**
- Create: `docs/template-analysis/partial_flow_tables.py`
- Test: `docs/template-analysis/test_partial_flow_tables.py`

This task produces **no xlsx output** and imports no openpyxl. Keeping the math separate means it can be tested against analytic identities rather than against a spreadsheet.

- [ ] **Step 1: Write the failing test**

Create `docs/template-analysis/test_partial_flow_tables.py`:

```python
import math

import pytest

from partial_flow_tables import (
    ASCE_ELLIPTICAL_SIZES,
    RECT_ASPECTS,
    elliptical_area,
    elliptical_perimeter,
    elliptical_table,
    rectangular_table,
)


def test_elliptical_full_area_is_pi_s_t_over_4():
    # Spec 7b Risk 1 cross-check, stated analytically.
    for span, rise in ASCE_ELLIPTICAL_SIZES:
        got = elliptical_area(span, rise, rise)  # depth == rise == full
        assert got == pytest.approx(math.pi * span * rise / 4, rel=1e-9)


def test_elliptical_half_area_is_half_full_by_symmetry():
    # An ellipse is symmetric about its horizontal axis, so depth = rise/2
    # must wet exactly half the area. This is exact, not approximate.
    for span, rise in ASCE_ELLIPTICAL_SIZES:
        full = math.pi * span * rise / 4
        assert elliptical_area(span, rise, rise / 2) == pytest.approx(full / 2, rel=1e-9)


def test_elliptical_full_perimeter_matches_ramanujan():
    # Independent check on the numerical quadrature: Ramanujan's second
    # approximation is accurate to ~1e-5 relative for these aspect ratios.
    for span, rise in ASCE_ELLIPTICAL_SIZES:
        a, b = span / 2, rise / 2
        h = ((a - b) ** 2) / ((a + b) ** 2)
        ramanujan = math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))
        assert elliptical_perimeter(span, rise, rise) == pytest.approx(ramanujan, rel=1e-4)


def test_elliptical_circle_degenerates_to_known_circular_values():
    # A 24x24 "ellipse" is a circle. At half depth a circle wets A = pi*r^2/2
    # and P = pi*r, so R = r/2. This pins the whole pipeline against the one
    # shape with textbook values.
    d = 24.0
    r = d / 2
    assert elliptical_area(d, d, d / 2) == pytest.approx(math.pi * r * r / 2, rel=1e-9)
    assert elliptical_perimeter(d, d, d / 2) == pytest.approx(math.pi * r, rel=1e-6)


def test_elliptical_table_is_monotonic_and_normalized():
    rows = elliptical_table()
    assert len(rows) == len(ASCE_ELLIPTICAL_SIZES) * 100
    by_size = {}
    for size, y_over_rise, a_ratio, r_ratio in rows:
        by_size.setdefault(size, []).append((y_over_rise, a_ratio, r_ratio))
    for size, series in by_size.items():
        assert len(series) == 100
        # y/rise runs 0.01..1.00; area ratio must rise monotonically to 1.0.
        assert series[0][0] == pytest.approx(0.01)
        assert series[-1][0] == pytest.approx(1.00)
        assert series[-1][1] == pytest.approx(1.0, rel=1e-9)
        areas = [a for _, a, _ in series]
        assert all(x < y for x, y in zip(areas, areas[1:])), f"{size} area not monotonic"


def test_rectangular_table_matches_closed_form():
    rows = rectangular_table()
    assert len(rows) == len(RECT_ASPECTS) * 100
    for aspect, y_over_h, a_over_bh, r_over_h in rows:
        assert a_over_bh == pytest.approx(y_over_h, rel=1e-12)
        expected_r = (aspect * y_over_h) / (aspect + 2 * y_over_h)
        assert r_over_h == pytest.approx(expected_r, rel=1e-12)
```

- [ ] **Step 2: Run it to confirm it fails**

```bash
cd docs/template-analysis && python -m pytest test_partial_flow_tables.py -q
```
Expected: collection error, `ModuleNotFoundError: No module named 'partial_flow_tables'`.

- [ ] **Step 3: Write the implementation**

Create `docs/template-analysis/partial_flow_tables.py`:

```python
# Closed-form partial-flow hydraulics for elliptical and rectangular conduits.
#
# Spec 7b originally called for digitizing HDS-5 Chart 24 and Chart 10. The
# repo's only candidate source, docs/hif24006.pdf, is HEC-22 4th edition and
# contains neither chart (0 hits for "chart 24" / "hydraulic elements" across
# all 313 pages). Computing the values closed-form is both available and more
# accurate than reading a nomograph, so that is what this module does. The
# generated CSVs keep the filenames the spec's deliverable list specifies.
#
# Standard ASCE horizontal elliptical concrete pipe sizes (span x rise, inches)
# per the list enumerated in the Spec 7b design doc.
import csv
import math
import os

# (span, rise, equivalent circular diameter) per MDSHA Table 4-6.
#
# Taken from TABLE46 in drainage-calculator/lib/calc-engine.js, which is what
# the app actually resolves an elliptical pipe against. Do NOT use the size
# list in the Spec 7b design doc: its rises step uniformly by 4 inches
# (14, 18, 22, 26, 30, ...), which is not a real ASCE size series. Table 4-6's
# rises are 14, 19, 22, 24, 27, 29, ... and a DATA3 block keyed on the design
# doc's sizes would never match a pipe a user can actually enter.
ASCE_ELLIPTICAL_SIZES = tuple(
    (span, rise) for span, rise, _deq in (
        (23, 14, 18), (30, 19, 24), (34, 22, 27), (38, 24, 30),
        (42, 27, 33), (45, 29, 36), (53, 34, 42), (60, 38, 48),
        (68, 43, 54), (76, 48, 60), (83, 53, 66), (91, 58, 72),
        (98, 63, 78), (106, 68, 84), (113, 72, 90), (121, 77, 96),
    )
)

# Same series, retaining the equivalent diameter, for the Task 8 comparison.
TABLE46_WITH_EQUIV_D = (
    (23, 14, 18), (30, 19, 24), (34, 22, 27), (38, 24, 30),
    (42, 27, 33), (45, 29, 36), (53, 34, 42), (60, 38, 48),
    (68, 43, 54), (76, 48, 60), (83, 53, 66), (91, 58, 72),
    (98, 63, 78), (106, 68, 84), (113, 72, 90), (121, 77, 96),
)

# Width:height ratios for box/rectangular conduit.
RECT_ASPECTS = (1.0, 2.0, 3.0, 4.0)

# Depth steps: y/rise from 0.01 to 1.00 inclusive, 100 rows per shape.
_STEPS = tuple(i / 100 for i in range(1, 101))

# Quadrature intervals for the perimeter integral. 4096 Simpson panels puts
# the full-perimeter check within ~1e-9 of Ramanujan, far tighter than the
# 1e-4 the test demands, and costs microseconds.
_PANELS = 4096


def elliptical_area(span, rise, depth):
    """Wetted area of a horizontal ellipse at `depth` measured from the invert."""
    a, b = span / 2.0, rise / 2.0
    z = _clamp(depth - b, -b, b)
    return (2 * a / b) * (
        (z / 2.0) * math.sqrt(max(0.0, b * b - z * z))
        + (b * b / 2.0) * math.asin(_clamp(z / b, -1.0, 1.0))
        + math.pi * b * b / 4.0
    )


def elliptical_perimeter(span, rise, depth):
    """Wetted perimeter of a horizontal ellipse at `depth` from the invert.

    Integrated in the theta parameterization (x = a sin t, z = -b cos t). The
    cartesian integrand has a vertical tangent at the springline and at the
    crown, where it diverges; in theta it is smooth everywhere, so plain
    Simpson converges instead of crawling.
    """
    a, b = span / 2.0, rise / 2.0
    z = _clamp(depth - b, -b, b)
    theta_1 = math.acos(_clamp(-z / b, -1.0, 1.0))
    integrand = lambda t: math.sqrt(
        (a * math.cos(t)) ** 2 + (b * math.sin(t)) ** 2
    )
    return 2.0 * _simpson(integrand, 0.0, theta_1, _PANELS)


def elliptical_table():
    """Rows of (size_label, y/rise, A/A_full, R/R_full) for every ASCE size."""
    rows = []
    for span, rise in ASCE_ELLIPTICAL_SIZES:
        label = f"{span}x{rise}"
        a_full = math.pi * span * rise / 4.0
        p_full = elliptical_perimeter(span, rise, rise)
        r_full = a_full / p_full
        for frac in _STEPS:
            depth = frac * rise
            area = elliptical_area(span, rise, depth)
            # At full depth the conduit is closed, so the wetted perimeter is
            # the whole ellipse — the same value as p_full. Below full it is
            # the arc up to the water surface only (free surface adds nothing).
            perim = elliptical_perimeter(span, rise, depth)
            r_hyd = area / perim if perim > 0 else 0.0
            rows.append((label, frac, area / a_full, r_hyd / r_full))
    return rows


def rectangular_table():
    """Rows of (aspect, y/H, A/(B*H), R/H) for every standard aspect ratio."""
    rows = []
    for k in RECT_ASPECTS:
        # Normalize on H = 1, so B = k. Ratios are scale-free.
        b, h = k, 1.0
        for frac in _STEPS:
            y = frac * h
            area = b * y
            perim = b + 2 * y
            rows.append((k, frac, area / (b * h), (area / perim) / h))
    return rows


def _clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def _simpson(f, lo, hi, panels):
    if hi <= lo:
        return 0.0
    if panels % 2:
        panels += 1
    step = (hi - lo) / panels
    total = f(lo) + f(hi)
    for i in range(1, panels):
        total += f(lo + i * step) * (4 if i % 2 else 2)
    return total * step / 3.0


def write_csvs(out_dir=None):
    out_dir = out_dir or os.path.dirname(os.path.abspath(__file__))
    ell = os.path.join(out_dir, "hds5_chart24_elliptical.csv")
    rect = os.path.join(out_dir, "rectangular_partial_flow.csv")
    with open(ell, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["size", "y_over_rise", "a_over_afull", "r_over_rfull"])
        for size, frac, a, r in elliptical_table():
            w.writerow([size, f"{frac:.2f}", f"{a:.6f}", f"{r:.6f}"])
    with open(rect, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["aspect", "y_over_h", "a_over_bh", "r_over_h"])
        for k, frac, a, r in rectangular_table():
            w.writerow([f"{k:g}", f"{frac:.2f}", f"{a:.6f}", f"{r:.6f}"])
    return ell, rect


if __name__ == "__main__":
    for path in write_csvs():
        print("wrote", path)
```

- [ ] **Step 4: Run the test to confirm it passes**

```bash
cd docs/template-analysis && python -m pytest test_partial_flow_tables.py -q
```
Expected: `7 passed`.

If `test_elliptical_full_perimeter_matches_ramanujan` fails, the quadrature is wrong — **do not loosen the tolerance**. Check that you integrated in `theta`, not in `z`.

- [ ] **Step 5: Generate the CSVs and eyeball the degenerate case**

```bash
cd docs/template-analysis && python partial_flow_tables.py
head -3 rectangular_partial_flow.csv
```
Expected: header plus `1,0.01,0.010000,0.009804`. Verify by hand: `R/H = (1*0.01)/(1 + 0.02) = 0.009804`. If that number differs, the rectangular formula is wrong and every downstream lookup inherits it.

- [ ] **Step 6: Commit**

```bash
git add docs/template-analysis/partial_flow_tables.py \
        docs/template-analysis/test_partial_flow_tables.py \
        docs/template-analysis/hds5_chart24_elliptical.csv \
        docs/template-analysis/rectangular_partial_flow.csv
git commit -m "feat(7b): closed-form partial-flow tables for elliptical and rectangular"
```

---

## Remaining tasks

**Detail status, read this before picking one up.** Only Tasks 1 and 8 are
specified at executable granularity. Tasks 2–7 are **briefs, not plans** — they
name the right files and carry the binding decisions, but nobody has written
their step-by-step detail yet. Writing that detail is itself the next unit of
work for those five tasks. Do not hand a brief to an implementer as though it
were a plan.

| Task | Detail | Where |
|---|---|---|
| 1 | **Executable** | this file, above |
| 2–3 | brief only — needs writing | bullets below |
| 4–5 | brief only — needs writing | bullets below |
| 6–7 | brief only — needs writing | bullets below |
| 8 | **Executable** | `2026-11-28-spec7b-task8-detail.md` |

Task 8 is independent of Tasks 2–7 and needs only Task 1, so it can be executed
at any point after Task 1 lands.

Execute in order otherwise; each task ends green and committed.

- **Task 2** — `add_data3_sheet(wb)` in `build_golden.py` + `test_data3_sheet.py`.
- **Task 3** — `partialFlowMethod` toggle: append to `CONFIG_ROWS` with default **`per-shape-lookup`** and options `("per-shape-lookup", "equivalent-d")`, extend the hidden-column tuple to include `H`, derive the row number rather than hardcoding it. Note `add_config_sheet` now derives the dropdown range from `len(options)` (changed in `a23d515`), so a 2-option list needs nothing special. `Config!C6` must say `equivalent-d` exists only to reproduce a prior submittal.
- **Task 4** — Branch SDC `BC`/`BE` on `partialFlowMethod`, with a size-to-DATA3-block helper column. `equivalent-d` + `rectangular` is an invalid combination — do not compute it (spec correction 5).
- **Task 5** — Comparison block at `Config!J3:O20` (**not** `E8:J20` — that collides with the hidden helpers).
- **Task 6** — Rectangular branch in `pipeGeometry` **in `calc-engine.js`**, not the dev HTML. It must carry true `A` and `P` so `R = A/P`; `manningFullFlow` hardcodes `R = (equivDiamIn/12)/4`, which is a circle-only identity and cannot be reused (spec correction 5).
- **Task 7** — Per-barrel division in `calcPipeRow`; cross-check a 2-barrel case against xlsx column T.
- **Task 8** — `partialflow_comparison_report.md`, reporting **area/velocity delta and depth delta as separate line items** (see spec correction 4), and rectangular separately from elliptical (correction 5). The default is already settled — `per-shape-lookup` for every shape — so this report documents the size of the error rather than deciding anything. Do not average the categories into one gate.

**Task 1 is fully specified and independently committable — start there.** Task 8's
detail lives in `2026-11-28-spec7b-task8-detail.md`.

---

## Writing the missing detail for Tasks 2–7

If you are picking this up cold, this is the highest-value next action, and it is
a **plan-writing** job rather than an implementation one. Use
`superpowers:writing-plans`. Task 1 above is the granularity and style target:
numbered 2-to-5-minute checkbox steps, failing test first with its exact expected
error message, then complete implementation code, then the passing run with its
exact expected count, then an exact commit command. No placeholders, no "similar
to Task N", no step that describes code without showing it.

Three slices, each independently writable, and each needs specific questions
answered against the **live code** rather than from this plan's prose:

**Slice A — Tasks 2 and 3 (DATA3 sheet + Config toggle).** Read `build_golden.py`'s
`add_config_sheet` and `CONFIG_ROWS`, and the existing `DATA2` sheet writer. Open
questions a plan must settle explicitly: the DATA3 sheet layout (blocks stacked
vertically or side by side; exact first/last cell of at least two blocks worked
out concretely, since Task 4 formulas must address them); and **what the lookup
key column is**, given that DATA2's existing key is non-monotonic above the
discharge hump at `y/D ≈ 0.94` while `VLOOKUP` approximate-match requires
ascending sort. State the choice and the reason; do not leave it to be
re-derived. Also specify the additions to the existing Config citation-text
assertions and to `test_config_offers_no_legacy_hgl_method` so the suite stays
green with a 4th toggle present.

**Slice B — Tasks 4 and 5 (SDC formula branch + comparison block).** Depends on
Slice A's layout decision — write the layout contract down explicitly and
reconcile before executing. Find where each of `BC`/`BE`/`BI`/`BJ`/`BK` is
emitted in `build_golden.py` and cite real line numbers. **Verify the highest
occupied SDC helper column before claiming a free one** — helpers already run up
into the `BK` range. For the invalid `equivalent-d` + `rectangular` combination,
find how this workbook already surfaces bad input in a cell and follow that
precedent rather than inventing a convention. Note openpyxl does not evaluate
formulas, so tests must assert formula *content*; be explicit about that limit.

**Slice C — Tasks 6 and 7 (rectangular `pipeGeometry` + per-barrel division).**
In `calc-engine.js`, not the dev HTML. **Grep for every consumer of
`pipeGeometry`'s return value and list them** — a missing field that one consumer
reads is a `TypeError`. Decide what happens to `manningFullFlow`, whose
`R = (equivDiamIn/12)/4` is a circle-only identity: optional `R` parameter,
sibling function, or bypass. State the tradeoff. Remember the closed-conduit
full-flow wetted perimeter is `2B + 2H`, not the open-channel `B + 2y`. Any new
export needs its name in **two** places — the engine's export object and the dev
HTML destructure block. And state explicitly whether the change can move a value
pinned in `tests/baseline/engine-baseline.json`; if it can, that is an isolated,
separately-committed, justified step. **Never re-record the baseline to clear a
failure.**

A prior attempt to generate these three slices via parallel subagents on
2026-11-29 produced nothing — all three terminated without writing output. If you
retry that route, verify a file actually appeared on disk before reporting
progress.
