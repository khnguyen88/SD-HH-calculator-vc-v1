/* Partial-flow calculator — size series and materials (data only).
 * Circular: nominal diameters, inches.
 * Elliptical: horizontal elliptical span x rise, inches — MDSHA Table 4-6
 *   (same list as docs/template-analysis/partial_flow_tables.py).
 * Rectangular: ASTM C1433 precast box span x rise, feet (every span 3-12 ft,
 *   rise 2 ft..span). Haunches neglected.
 * Materials: MDSHA Table 4-13 "Manning's n Values for Pipes" (p 4-45),
 *   design values. `shapes` limits where each appears in the dropdown.
 */
(function (root, factory) {
  const data = factory();
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PF_DATA = data;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const circular = [12, 15, 18, 21, 24, 27, 30, 33, 36, 42, 48, 54, 60, 66, 72,
    78, 84, 90, 96, 102, 108, 114, 120, 132, 144];
  const elliptical = [[23, 14], [30, 19], [34, 22], [38, 24], [42, 27], [45, 29],
    [53, 34], [60, 38], [68, 43], [76, 48], [83, 53], [91, 58], [98, 63],
    [106, 68], [113, 72], [121, 77]].map(([span, rise]) => ({ span, rise }));
  const rectangular = [];
  for (let span = 3; span <= 12; span++)
    for (let rise = 2; rise <= span; rise++) rectangular.push({ span, rise });

  const C = ["circular"], CE = ["circular", "elliptical"], R = ["rectangular"];
  const materials = [
    { id: "concrete-pipe", label: "Concrete pipe (RCP)", n: 0.013, shapes: CE },
    { id: "concrete-box", label: "Concrete box", n: 0.013, shapes: R },
    { id: "spiral-rib", label: "Spiral rib metal", n: 0.013, shapes: C },
    { id: "cmp", label: "Corrugated metal (2⅔×½, 3×1, 5×1, 6×1)", n: 0.024, shapes: C },
    { id: "structural-plate", label: "Structural plate (6×2, 9×2½)", n: 0.035, shapes: C },
    { id: "hdpe-smooth", label: "HDPE smooth (Type S)", n: 0.013, shapes: C },
    { id: "hdpe-corr", label: "HDPE corrugated (Type C)", n: 0.024, shapes: C },
    { id: "pvc", label: "PVC smooth", n: 0.013, shapes: C },
    { id: "pp", label: "Polypropylene smooth", n: 0.013, shapes: C },
  ];
  const source = "MDSHA Highway Drainage Manual, Table 4-13 (p 4-45), design n";
  return { circular, elliptical, rectangular, materials, source };
});
