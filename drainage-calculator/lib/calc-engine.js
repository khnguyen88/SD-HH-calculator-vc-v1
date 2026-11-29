/* =======================================================================
   calc-engine.js — shared storm drain calculation engine (Spec 8a)

   Plain script, attaches one global. Inlined at build time by
   drainage-calculator/build.js and visualizer/build-visualizer.js, the same
   way lib/xlsx-shape-reader.js is.

   No DOM. No SheetJS. No I/O. Computation only.

   STATE MODEL (Spec 8a option A): the engine reads one module-scoped mutable
   `state`. Consumers assign it once with setState(model) and the engine then
   sees every later mutation, because it holds a reference rather than a copy.
   The calculator calls setState(state) once and keeps mutating that same
   object exactly as it always has. A headless consumer (the Spec 8b QA/QC
   checker) builds a model from an imported workbook and calls setState before
   computing.

   Option B — threading state through every signature — was considered and
   rejected: ~40 call-site signatures and hundreds of internal callers for no
   gain the current consumers can use. Revisit only if something needs two
   models resident at once.
   ======================================================================= */
(function () {
  "use strict";

  // Default to an empty-but-shaped model so a call that lands before
  // setState() degrades to "nothing to compute" instead of throwing on
  // state.pipes.filter. Every consumer is expected to call setState first;
  // this is a guardrail for load-order accidents, not a supported mode.
  let state = {
    structures: [], pipes: [], drainage: [],
    outletStructures: [], outletDevices: [],
    pipeMaterials: [], kb: [],
    rainfall: {}, hydraulics: {}, hydrology: {},
  };

  function setState(model) {
    if (!model || typeof model !== "object") {
      throw new TypeError("calc-engine setState: expected a model object");
    }
    state = model;
  }

  function getState() { return state; }

  /* ---- MOVED ENGINE CODE GOES HERE (Tasks 3-5) ---- */

  window.__calcEngine = {
    setState, getState,
  };
})();
