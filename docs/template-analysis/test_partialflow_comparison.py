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
