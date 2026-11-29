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
