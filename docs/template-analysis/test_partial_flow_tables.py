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
