// Spec: docs/superpowers/specs/2026-11-30-visualizer-examples-view-design.md
// Pure data. No DOM, no engine calls. Every example carries the exact
// inputs the renderer needs to feed into window.__calcEngine.
//
// Shared parameters so comparison is meaningful across the six
// shape×barrel cases:
//   n = 0.013, S = 0.012 ft/ft, L = 100 ft, Q = 4.82 cfs
// The Q value is the circular-24"-half-full reference from Spec 7c.
(function(){
  "use strict";

  const SHARED = { n: 0.013, S: 0.012, L: 100, Q: 4.82 };

  const EXAMPLES = [
    { id: "circ-24-1", kind: "pipe", label: "Circular 24″, 1 barrel",
      shape: "circular", size: "24", barrels: 1,
      n: SHARED.n, S: SHARED.S, L: SHARED.L, Q: SHARED.Q },
    { id: "circ-24-2", kind: "pipe", label: "Circular 24″, 2 barrels",
      shape: "circular", size: "24", barrels: 2,
      n: SHARED.n, S: SHARED.S, L: SHARED.L, Q: SHARED.Q },
    { id: "ell-23x14-1", kind: "pipe", label: "Elliptical 23×14, 1 barrel",
      shape: "elliptical", size: "23x14", barrels: 1,
      n: SHARED.n, S: SHARED.S, L: SHARED.L, Q: SHARED.Q },
    { id: "ell-23x14-2", kind: "pipe", label: "Elliptical 23×14, 2 barrels",
      shape: "elliptical", size: "23x14", barrels: 2,
      n: SHARED.n, S: SHARED.S, L: SHARED.L, Q: SHARED.Q },
    { id: "rect-24x24-1", kind: "pipe", label: "Rectangular 24×24, 1 barrel",
      shape: "rectangular", size: "24x24", barrels: 1,
      n: SHARED.n, S: SHARED.S, L: SHARED.L, Q: SHARED.Q },
    { id: "rect-36x24-2", kind: "pipe", label: "Rectangular 36×24, 2 barrels",
      shape: "rectangular", size: "36x24", barrels: 2,
      n: SHARED.n, S: SHARED.S, L: SHARED.L, Q: SHARED.Q },
    { id: "junction-2in", kind: "junction",
      label: "Junction — 2 inflows, controlling-angle Hb",
      // Outgoing pipe geometry matches the circ-24 single-barrel case
      // so Vout is a familiar number.
      outgoing: { shape: "circular", size: "24", n: 0.013, S: 0.012 },
      // Two inflow pipes at 30° and 90° deflection. Smaller-Lv
      // (Lv = 1 - K_ah) means the smaller K_ah wins, i.e. the smaller
      // deflection governs - the MDSHA default rule.
      inflows: [
        { id: "A", angleDeg: 30, Q: 1.60 },
        { id: "B", angleDeg: 90, Q: 3.22 },
      ],
      totalQ: 4.82,
    },
  ];

  if (typeof window !== "undefined") {
    window.__examplesData = { EXAMPLES, SHARED };
  }
})();
