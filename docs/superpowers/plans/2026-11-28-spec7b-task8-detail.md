# Spec 7b — Task 8 step detail: the method-comparison report

> **For agentic workers:** This is the step-level detail for Task 8 of
> `docs/superpowers/plans/2026-11-28-spec7b-per-shape-partial-flow.md`. Read that
> plan's "five spec corrections" section before starting. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** Produce `docs/template-analysis/partialflow_comparison_report.md`,
which quantifies how far the equivalent-diameter approximation departs from true
per-shape hydraulics, so a reviewer can see the size of the error without
re-deriving it.

**Depends on:** Task 1 only (`docs/template-analysis/partial_flow_tables.py`).
This task does **not** need DATA3, the Config toggle, or any app change, so it
can be executed any time after Task 1 and does not block Tasks 2–7.

---

## Read this first: what this task does and does not decide

**It decides nothing.** The default partial-flow method was settled before this
plan was written, in spec corrections 4 and 5: `per-shape-lookup` is the default
for every shape, and `equivalent-d` is retained solely so a user can reproduce a
previously-submitted spreadsheet. This report **documents the magnitude of the
error that drove that decision.** It is evidence, not a gate.

Two instructions follow from that, and both are mandatory:

1. **Report area/velocity delta and depth delta as separate line items.** Do not
   average them into a single number. The spec's original criterion — "keep
   `equivalent-d` if the mean delta is ≤ 2%" — is unusable precisely because
   area agrees to about 1% while depth is wrong by a quarter, so a blended mean
   passes the gate while the output is badly wrong. If you emit one combined
   figure you have reproduced the original mistake.
2. **Report rectangular separately from elliptical, and qualitatively.** The two
   shapes fail for different reasons, not merely by different amounts. A
   rectangle's flow area grows **linearly** with depth; a circle's does not. So
   no single tolerance characterizes the rectangular disagreement, and quoting
   one would imply a precision that does not exist.

Expected magnitudes, measured closed-form ahead of the plan. Your script should
reproduce these; treat a large departure as a bug in your script, not a new
finding:

| Quantity | mean abs. delta | worst case |
|---|---|---|
| Flow area / velocity, Q = 50% full | 1.4% | 4.0% |
| Flow area / velocity, Q = 75% full | 1.2% | 2.9% |
| **Reported flow depth (y, and hence d/D)** | **+22% to +31%** | **+30.7%** |

| Box | `D_eq` | equivalent-circle area | true area | error |
|---|---|---|---|---|
| 36x24 | 28.80 in | 651 in^2 | 864 in^2 | **-24.6%** |
| 48x36 | 41.14 in | 1330 in^2 | 1728 in^2 | **-23.1%** |
| 60x48 | 53.33 in | 2234 in^2 | 2880 in^2 | **-22.4%** |

**The mechanism, so the report explains rather than just tabulates.** Column `BK`
of the `STORM DRAIN COMPS` sheet encodes **two incompatible equivalence
criteria**, and they are cross-wired against the columns that consume them:

```
BK10 = IF(N10="rectangular", 2*O10*P10/(O10+P10),
       IF(N10="elliptical",  SQRT(O10*P10),
                             O10))
```

- `SQRT(span*rise)` is the **area**-equivalent diameter. A circle of area
  `pi*D^2/4` equals an ellipse of area `pi*S*T/4` exactly when `D = sqrt(S*T)`.
  This reproduces MDSHA Table 4-6's published equivalent-diameter column to
  within 0.7 in across the series — Table 4-6's value *is* the area-equivalent
  diameter. So it conserves area by construction and makes **no claim about
  depth**. And because `D_eq` exceeds the pipe's own rise (18 in against a 14 in
  rise for a 23x14), depth has nowhere correct to land.
- `2*B*H/(B+H)` is the **hydraulic-radius**-equivalent diameter. A rectangle's
  `R_full = B*H/(2*(B+H))`, a circle's is `D/4`; equating them gives exactly
  that expression. Matching `R` does not match area.

The cross-wiring: full-flow capacity in column `W` uses `BI` (true per-shape
area) together with `BJ = BK/48` (equivalent-circle hydraulic radius), while the
partial-flow chain rebuilds area from the equivalent circle via
`BF = BE*(AZ/12)^2`. Net effect — **rectangular gets the right `R` in `W` and
the wrong area in `BF`; elliptical gets the right area in `BF` and an `R` about
4% high in `W`** (`R_true` = 4.288 in vs 4.486 in for a 23x14). Each shape's
`D_eq` suits one column and is then used in both.

So the elliptical depth error is an approximation being asked a question it was
never built to answer, whereas the rectangular area error is a genuine defect.
The report must draw that distinction explicitly. **Do not propose rescaling
`D_eq` as a fix** — there is no single scalar that satisfies both criteria.

Background for anyone unfamiliar with the DATA2 lookup these columns implement:
`docs/understanding-data2-and-data3.md`.

---

## Task 8: generate the comparison report

**Files:**
- Create: `docs/template-analysis/partialflow_comparison.py` (the generator)
- Create: `docs/template-analysis/test_partialflow_comparison.py` (its test)
- Create (generated): `docs/template-analysis/partialflow_comparison_report.md`

The report is **generated, not hand-written.** A hand-written table of 16 sizes
is a table nobody will ever recompute when the size list changes. Committing the
generator alongside its output means a reviewer can re-run it.

- [ ] **Step 1: Write the failing test**

Create `docs/template-analysis/test_partialflow_comparison.py`:

```python
import math

import pytest

from partial_flow_tables import TABLE46_WITH_EQUIV_D, elliptical_area
from partialflow_comparison import (
    depth_for_area_fraction,
    elliptical_depth_comparison,
    rectangular_area_comparison,
    render_report,
)


def test_depth_for_area_fraction_is_exact_at_half_for_an_ellipse():
    # An ellipse is symmetric about its horizontal axis, so the depth that wets
    # half the area is exactly half the rise. This pins the solver against a
    # case with an analytic answer.
    for span, rise, _deq in TABLE46_WITH_EQUIV_D:
        got = depth_for_area_fraction(span, rise, 0.5)
        assert got == pytest.approx(rise / 2.0, rel=1e-6)


def test_depth_for_area_fraction_inverts_elliptical_area():
    # Round-trip: the depth returned for a target area fraction must wet that
    # fraction. Checks the solver, not the area formula.
    span, rise, _deq = TABLE46_WITH_EQUIV_D[0]
    a_full = math.pi * span * rise / 4.0
    for frac in (0.1, 0.25, 0.5, 0.75, 0.9):
        depth = depth_for_area_fraction(span, rise, frac)
        assert elliptical_area(span, rise, depth) / a_full == pytest.approx(frac, rel=1e-6)


def test_elliptical_depth_error_is_large_and_positive():
    # Spec correction 4. The equivalent-D path reports depth HIGH, by 22-31%
    # on the mean. If this test ever goes quiet, the comparison has stopped
    # comparing anything.
    rows = elliptical_depth_comparison()
    assert len(rows) == len(TABLE46_WITH_EQUIV_D) * 2  # two flow fractions

    pct = [r["depth_pct_error"] for r in rows]
    assert all(p > 0 for p in pct), "equivalent-D must overstate depth, never understate"
    mean_abs = sum(abs(p) for p in pct) / len(pct)
    assert 20.0 < mean_abs < 35.0, f"expected a 22-31% mean depth error, got {mean_abs:.1f}%"


def test_elliptical_area_error_is_small_enough_to_be_misleading():
    # The flip side of correction 4, and the reason the spec's single 2% gate
    # was unusable: area agrees to about 1%, so averaging area with depth hides
    # a depth error of a quarter behind a passing number.
    rows = elliptical_depth_comparison()
    area_pct = [abs(r["area_pct_error"]) for r in rows]
    mean_abs = sum(area_pct) / len(area_pct)
    assert mean_abs < 2.0, f"expected area to agree within 2%, got {mean_abs:.1f}%"
    assert max(area_pct) < 5.0


def test_rectangular_area_error_matches_the_published_figures():
    # Spec correction 5. 2BH/(B+H) is the hydraulic-radius-equivalent diameter,
    # so rebuilding area from that circle understates it by about a quarter.
    rows = {(r["width"], r["height"]): r for r in rectangular_area_comparison()}
    for (w, h), expected_pct in (((36, 24), -24.6), ((48, 36), -23.1), ((60, 48), -22.4)):
        got = rows[(w, h)]["area_pct_error"]
        assert got == pytest.approx(expected_pct, abs=0.15), f"{w}x{h}: got {got:.1f}%"


def test_report_separates_the_two_error_categories():
    # The report must never present a single blended delta. Averaging area
    # against depth is exactly the mistake the spec's original 2% gate made.
    text = render_report()
    assert "## Elliptical — flow area and velocity" in text
    assert "## Elliptical — reported flow depth" in text
    assert "## Rectangular" in text
    assert "per-shape-lookup" in text
    # The settled decision must be stated, not re-opened.
    assert "settled" in text.lower()
    # And the mechanism must be named, so a reader does not try to rescale D_eq.
    assert "area-equivalent" in text
    assert "hydraulic-radius-equivalent" in text
```

- [ ] **Step 2: Run it to confirm it fails**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest test_partialflow_comparison.py -q
```

Expected: collection error,
`ModuleNotFoundError: No module named 'partialflow_comparison'`.

If instead you get `ImportError: cannot import name 'TABLE46_WITH_EQUIV_D'`,
Task 1 has not been completed — go do Task 1 first.

- [ ] **Step 3: Write the generator**

Create `docs/template-analysis/partialflow_comparison.py`:

```python
# Spec 7b Task 8 — quantify the equivalent-diameter approximation's error.
#
# This script DECIDES NOTHING. The default partial-flow method was settled in
# the plan's spec corrections 4 and 5: per-shape-lookup for every shape. This
# measures the size of the error that drove that decision, so a reviewer can
# see it without re-deriving it.
#
# Deliberately reports area/velocity error and depth error as SEPARATE line
# items. Averaging them together is what made the spec's original "mean delta
# <= 2%" gate unusable: area agrees to ~1%, so a blend passes while depth is
# wrong by a quarter.
import math
import os

from partial_flow_tables import (
    TABLE46_WITH_EQUIV_D,
    elliptical_area,
)

# Flow fractions at which to compare. Partial-flow behavior is depth-dependent,
# so a single operating point would not be representative.
_FLOW_FRACTIONS = (0.50, 0.75)

# Standard box sizes (width x height, inches) for the rectangular comparison.
_RECT_SIZES = ((36, 24), (48, 36), (60, 48))

# Bisection tolerance in inches. The depths involved are O(10 in), so 1e-9 in
# is far below any physically meaningful precision and converges in ~45 steps.
_TOL = 1e-9


def depth_for_area_fraction(span, rise, fraction):
    """Depth (in) at which a horizontal ellipse wets `fraction` of its area.

    Area is strictly increasing in depth, so plain bisection is reliable and
    needs no derivative. There is no closed-form inverse.
    """
    a_full = math.pi * span * rise / 4.0
    target = fraction * a_full
    lo, hi = 0.0, float(rise)
    while hi - lo > _TOL:
        mid = (lo + hi) / 2.0
        if elliptical_area(span, rise, mid) < target:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2.0


def _circular_depth_for_area_fraction(diameter, fraction):
    """Depth (in) at which a circle wets `fraction` of its area."""
    r = diameter / 2.0
    a_full = math.pi * r * r
    target = fraction * a_full
    lo, hi = 0.0, float(diameter)
    while hi - lo > _TOL:
        mid = (lo + hi) / 2.0
        if _circular_area(diameter, mid) < target:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2.0


def _circular_area(diameter, depth):
    """Wetted area (in^2) of a circle at `depth` from the invert."""
    r = diameter / 2.0
    d = min(max(depth, 0.0), diameter)
    # Standard circular-segment area, written from the central half-angle.
    theta = math.acos(max(-1.0, min(1.0, (r - d) / r)))
    return r * r * (theta - math.sin(theta) * math.cos(theta))


def elliptical_depth_comparison():
    """Per-size, per-flow-fraction comparison for elliptical pipe.

    The equivalent-D path resolves the pipe to a circle of diameter D_eq and
    reads depth off that circle. The per-shape path solves the ellipse. Both
    are evaluated at the SAME wetted-area fraction, which is the quantity the
    equivalent diameter was built to conserve -- so this isolates the depth
    error from any area error.
    """
    rows = []
    for span, rise, d_eq in TABLE46_WITH_EQUIV_D:
        true_full = math.pi * span * rise / 4.0
        eq_full = math.pi * d_eq * d_eq / 4.0
        for frac in _FLOW_FRACTIONS:
            true_depth = depth_for_area_fraction(span, rise, frac)
            eq_depth = _circular_depth_for_area_fraction(d_eq, frac)
            rows.append({
                "size": f"{span}x{rise}",
                "span": span,
                "rise": rise,
                "d_eq": d_eq,
                "flow_fraction": frac,
                "true_depth_in": true_depth,
                "eq_depth_in": eq_depth,
                "depth_pct_error": 100.0 * (eq_depth - true_depth) / true_depth,
                "true_area_in2": frac * true_full,
                "eq_area_in2": frac * eq_full,
                "area_pct_error": 100.0 * (eq_full - true_full) / true_full,
            })
    return rows


def rectangular_area_comparison():
    """Per-size comparison for rectangular (box) conduit.

    Reported as full-section area only, on purpose. A rectangle's flow area
    grows LINEARLY with depth where a circle's does not, so the disagreement
    differs in character at every depth and no single percentage describes the
    partial-flow case. The full-section figure is the honest scalar.
    """
    rows = []
    for width, height in _RECT_SIZES:
        d_eq = 2.0 * width * height / (width + height)
        true_area = float(width * height)
        eq_area = math.pi * d_eq * d_eq / 4.0
        rows.append({
            "width": width,
            "height": height,
            "d_eq": d_eq,
            "true_area_in2": true_area,
            "eq_area_in2": eq_area,
            "area_pct_error": 100.0 * (eq_area - true_area) / true_area,
        })
    return rows


def render_report():
    ell = elliptical_depth_comparison()
    rect = rectangular_area_comparison()

    depth_pct = [abs(r["depth_pct_error"]) for r in ell]
    area_pct = [abs(r["area_pct_error"]) for r in ell]

    out = []
    w = out.append

    w("# Partial-flow method comparison: equivalent-D vs per-shape")
    w("")
    w("> Generated by `partialflow_comparison.py`. Do not hand-edit — re-run the")
    w("> script instead: `python partialflow_comparison.py`.")
    w("")
    w("**The default-method decision is settled and this report does not reopen")
    w("it.** `per-shape-lookup` is the default for every shape; `equivalent-d` is")
    w("retained only so a user can reproduce a previously-submitted spreadsheet,")
    w("and it is invalid for rectangular conduit outright. This document records")
    w("the size of the error behind that decision.")
    w("")
    w("Error is reported in **two separate categories**, never averaged. Area and")
    w("depth disagree by wildly different amounts, so a blended figure would hide")
    w("a 25% depth error behind a 1% area error.")
    w("")

    w("## Why there are two categories at all")
    w("")
    w("`STORM DRAIN COMPS` column `BK` encodes two different equivalence criteria:")
    w("")
    w("- Elliptical `SQRT(span*rise)` is the **area-equivalent** diameter. It")
    w("  conserves wetted area by construction and makes no claim about depth.")
    w("  It reproduces MDSHA Table 4-6's published equivalent-diameter column,")
    w("  because that column *is* the area-equivalent diameter.")
    w("- Rectangular `2*B*H/(B+H)` is the **hydraulic-radius-equivalent**")
    w("  diameter, obtained by equating a rectangle's `R_full = B*H/(2*(B+H))`")
    w("  to a circle's `D/4`. Matching `R` does not match area.")
    w("")
    w("Each shape's `D_eq` suits one consuming column and is then used in both,")
    w("so elliptical carries a correct area and an `R` about 4% high, while")
    w("rectangular carries a correct `R` and an area low by about a quarter.")
    w("**No single rescaling of `D_eq` satisfies both criteria. Do not attempt")
    w("one.**")
    w("")

    w("## Elliptical — flow area and velocity")
    w("")
    w(f"Mean absolute error **{sum(area_pct)/len(area_pct):.2f}%**, "
      f"worst **{max(area_pct):.2f}%**.")
    w("")
    w("This is the approximation working as designed. Capacity and velocity are")
    w("fine under equivalent-D.")
    w("")
    w("| Size | `D_eq` | true full area (in^2) | equiv-circle full area (in^2) | error |")
    w("|---|---|---|---|---|")
    seen = set()
    for r in ell:
        if r["size"] in seen:
            continue
        seen.add(r["size"])
        true_full = math.pi * r["span"] * r["rise"] / 4.0
        eq_full = math.pi * r["d_eq"] ** 2 / 4.0
        w(f"| {r['size']} | {r['d_eq']:.2f} in | {true_full:.0f} | {eq_full:.0f} "
          f"| {r['area_pct_error']:+.2f}% |")
    w("")

    w("## Elliptical — reported flow depth")
    w("")
    w(f"Mean absolute error **{sum(depth_pct)/len(depth_pct):.1f}%**, "
      f"worst **{max(depth_pct):.1f}%**. Always an overstatement.")
    w("")
    w("This is the category that forces per-shape. The equivalent diameter")
    w("exceeds the pipe's actual rise, so depth has nowhere correct to land —")
    w("a 23x14 resolves to `D_eq` = 18 in against a 14 in rise. Everything")
    w("depth-dependent inherits this: reported `y`, `d/D`, freeboard checks, and")
    w("the HGL walk that consumes depth.")
    w("")
    w("| Size | Q as frac. of full | true depth (in) | equiv-D depth (in) | error |")
    w("|---|---|---|---|---|")
    for r in ell:
        w(f"| {r['size']} | {r['flow_fraction']:.0%} | {r['true_depth_in']:.2f} "
          f"| {r['eq_depth_in']:.2f} | {r['depth_pct_error']:+.1f}% |")
    w("")

    w("## Rectangular — reported qualitatively, on purpose")
    w("")
    w("`equivalent-d` is **not a supported option for rectangular conduit.** The")
    w("error here is not an approximation used outside its domain; it is a")
    w("defect. `BF = BE*(AZ/12)^2` rebuilds flow area from the")
    w("hydraulic-radius-equivalent circle, which understates it by about a")
    w("quarter at every depth.")
    w("")
    w("No partial-flow percentage is quoted because none would be meaningful: a")
    w("rectangle's flow area grows **linearly** with depth and a circle's does")
    w("not, so the disagreement differs in character at every depth rather than")
    w("scaling by a constant. The full-section figures below are the honest")
    w("scalar summary.")
    w("")
    w("| Box | `D_eq` | equiv-circle area (in^2) | true area (in^2) | error |")
    w("|---|---|---|---|---|")
    for r in rect:
        w(f"| {r['width']}x{r['height']} | {r['d_eq']:.2f} in "
          f"| {r['eq_area_in2']:.0f} | {r['true_area_in2']:.0f} "
          f"| {r['area_pct_error']:+.1f}% |")
    w("")

    w("## Conclusion")
    w("")
    w("`per-shape-lookup` is the default for every shape. `equivalent-d` remains")
    w("selectable for elliptical and circular only, and only to reproduce a prior")
    w("submittal; the toggle must refuse `equivalent-d` for rectangular.")
    w("")
    w("Background on the DATA2 lookup these columns implement:")
    w("`docs/understanding-data2-and-data3.md`.")
    w("")

    return "\n".join(out)


def write_report(out_dir=None):
    out_dir = out_dir or os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(out_dir, "partialflow_comparison_report.md")
    with open(path, "w", newline="\n", encoding="utf-8") as fh:
        fh.write(render_report())
    return path


if __name__ == "__main__":
    print("wrote", write_report())
```

- [ ] **Step 4: Run the test to confirm it passes**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest test_partialflow_comparison.py -q
```

Expected: `6 passed`.

If `test_rectangular_area_error_matches_the_published_figures` fails, check that
`d_eq` uses `2*W*H/(W+H)` and not `sqrt(W*H)` — using the elliptical criterion
on a box is the single most likely error here, and it yields roughly -21.5%
rather than -24.6%, which is close enough to look plausible.

If `test_elliptical_depth_error_is_large_and_positive` reports a near-zero mean,
your two depth solvers are both solving the same shape — check that
`_circular_depth_for_area_fraction` calls `_circular_area`, not
`elliptical_area`.

- [ ] **Step 5: Generate the report and read it**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python partialflow_comparison.py
```

Expected: `wrote .../partialflow_comparison_report.md`.

Now actually read the output. Spot-check the 23x14 row at 50% flow against the
figure quoted in the main plan's spec correction 4: true depth **7.00 in**,
equivalent-D depth **9.00 in**. If your table disagrees with that pair, stop —
the whole report is suspect.

- [ ] **Step 6: Confirm the full template suite is still green**

This task adds files and touches no existing one, so nothing should move.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest -q
```

Expected: the pre-existing count **plus 6**. Observe the baseline before you
start rather than trusting a number quoted here; as of 2026-11-29 it was
`88 passed / 5 skipped`, so expect `94 passed / 5 skipped`.

The run emits a `WIP SHA drift at session start` warning. **That is expected and
pre-existing** — the Spec-1 fixtures rewrite `docs/template_wip_new.xlsx` in
place, so that file is dirty in git after any test run. Do not "fix" it by
re-pinning the SHA, and do not commit it as a side effect.

- [ ] **Step 7: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/template-analysis/partialflow_comparison.py \
        docs/template-analysis/test_partialflow_comparison.py \
        docs/template-analysis/partialflow_comparison_report.md
git commit -m "docs(7b): quantify the equivalent-D error that forced per-shape lookup

Reports area/velocity error and depth error as separate line items rather than
one blended delta, because area agrees to ~1% while depth is overstated 22-31%
and averaging the two hides it. Rectangular is reported separately and
qualitatively: its area grows linearly with depth, so no single tolerance
describes the disagreement."
```

Do **not** add any `Co-Authored-By` or "Generated with" trailer — this repo
forbids LLM attribution in commit messages.

Check `git status --short` afterwards and confirm you did not stage
`docs/template_wip_new.xlsx`, `docs/template-analysis/pass_a.json` or
`docs/template_golden_temp.xlsx`. Those three have been dirty for several
sessions and are someone's in-progress work.

---

## Done when

- `cd docs/template-analysis && python -m pytest -q` reports the prior count + 6.
- `partialflow_comparison_report.md` exists, is generated, and its 23x14 / 50%
  row reads 7.00 in true against 9.00 in equivalent-D.
- The report contains three separate error sections and no single blended delta.
- The three long-dirty files are unstaged.
