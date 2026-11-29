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
